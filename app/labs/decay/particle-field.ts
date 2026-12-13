import { createSeededRandom } from "../../lib/experiment";

export type Particle = {
  id: number;
  phase: "parent" | "daughter";
  chainStage: number;
};

export type Burst = {
  life: number;
  angle: number;
  kind: "alpha" | "beta" | "gamma";
} & ({ source: number } | { x: number; y: number });

const tau = Math.PI * 2;
export const emissionColors = { alpha: "#ffda85", beta: "#83edff", gamma: "#cfb6ff" };

// Keep the preset hue, with enough chroma and luminance for a dark instrument.
export function fieldColor(rgb: string) {
  const channels = rgb.split(",").map(Number);
  const lo = Math.min(...channels);
  const span = Math.max(...channels) - lo || 1;
  return "#" + channels.map((n) =>
    Math.round(73 + 182 * (n - lo) / span).toString(16)
  ).join("");
}

type Site = {
  x: number; y: number;
  homeX: number; homeY: number;
  phase: number; rate: number; size: number; travel: number;
};

// Seeded best-candidate sampling. The dial and the margins stay clear even at
// the extremes of the drift. This stream is independent of the decay model.
export function layoutNuclei(w: number, h: number, dial: number, count: number, seed: number) {
  const random = createSeededRandom(seed);
  const sites: Site[] = [];
  const pitch = Math.sqrt(Math.max(1, w * h * .82 - Math.PI * dial ** 2) / count);
  const radius = Math.max(1.65, Math.min(5.4, pitch * .104));
  const margin = Math.min(w * .09, h * .09, 12 + 3 * radius);
  const rx = w / 2 - margin;
  const ry = h / 2 - margin;
  const hole = dial + 1.7 * radius + 5;
  for (let i = 0; i < count; i++) {
    let dx = 0, dy = 0, best = -1;
    for (let trial = 0; trial < 24; trial++) {
      const u = 2 * random() - 1, v = 2 * random() - 1;
      const x = rx * u, y = ry * v;
      if (u ** 4 + v ** 4 > 1 || x * x + y * y < hole * hole) continue;
      let score = pitch * pitch;
      for (const site of sites) {
        const a = w / 2 + x - site.homeX;
        const b = h / 2 + y - site.homeY;
        score = Math.min(score, a * a + b * b);
        if (score <= best) break;
      }
      if (score > best) {
        best = score;
        dx = x;
        dy = y;
        if (best >= pitch * pitch) break;
      }
    }
    if (best < 0) {
      // Very narrow panels: choose a point on the longer axis outside the dial.
      const offset = (random() < .5 ? -1 : 1) * (hole + random() * (Math.max(rx, ry) - hole));
      if (rx > ry) dx = offset;
      else dy = offset;
    }
    const x = w / 2 + dx, y = h / 2 + dy;
    sites.push({
      x, y, homeX: x, homeY: y,
      phase: random() * tau, rate: .38 + random() * .38,
      size: radius * (.51 + .58 * random()),
      travel: Math.max(0, Math.min(11, pitch * .2, Math.hypot(dx, dy) - hole)),
    });
  }
  // Cap both drift and size using each point's actual closest neighbour.
  for (const site of sites) {
    let distance = pitch * pitch;
    for (const other of sites) {
      if (site !== other) {
        distance = Math.min(distance, (site.x - other.x) ** 2 + (site.y - other.y) ** 2);
      }
    }
    const gap = Math.sqrt(distance);
    site.travel = Math.min(site.travel, gap * .24);
    site.size = Math.min(site.size, gap * .205);
  }
  return sites;
}

// Cache the light falloff once per stage instead of blurring hundreds of DOM nodes.
function nucleusSprite(color: string) {
  const sprite = document.createElement("canvas");
  sprite.width = sprite.height = 128;
  const g = sprite.getContext("2d")!;
  const light = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  light.addColorStop(0, "#ffffff");
  light.addColorStop(.038, "#ffffff");
  light.addColorStop(.128, color);
  light.addColorStop(.149, color + "fb");
  light.addColorStop(.171, color + "b9");
  light.addColorStop(.24, color + "49");
  light.addColorStop(.42, color + "20");
  light.addColorStop(.67, color + "0b");
  light.addColorStop(1, color + "00");
  g.fillStyle = light;
  g.fillRect(0, 0, 128, 128);
  return sprite;
}

function drawPulse(ctx: CanvasRenderingContext2D, burst: Burst, x: number, y: number, scale: number, still: boolean) {
  const color = emissionColors[burst.kind];
  const t = 1 - burst.life;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.globalAlpha = Math.sqrt(burst.life);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, still ? 11 : 5 + t * (burst.kind === "gamma" ? 76 : 27), 0, tau);
  ctx.stroke();
  if (!still && burst.kind === "gamma") {
    ctx.globalAlpha *= .5;
    ctx.beginPath();
    ctx.arc(0, 0, 3 + t * 53, 0, tau);
    ctx.stroke();
  } else if (!still) {
    ctx.rotate(burst.angle);
    const end = 8 + t * (burst.kind === "alpha" ? 93 : 125);
    const tail = Math.max(0, end - 50);
    const trail = ctx.createLinearGradient(tail, 0, end, 0);
    trail.addColorStop(0, color + "00");
    trail.addColorStop(.85, color);
    trail.addColorStop(1, "#fffde9");
    ctx.fillStyle = trail;
    ctx.fillRect(tail, -.8, end - tail, 1.6);
    ctx.shadowColor = color;
    ctx.shadowBlur = 6;
    ctx.beginPath();
    ctx.arc(end, 0, 2, 0, tau);
    ctx.fill();
  }
  ctx.restore();
}

export function createParticleField(canvas: HTMLCanvasElement, dial: HTMLElement, colors: string[]) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const sprites = colors.map(nucleusSprite);
  let w = 0, h = 0, radius = 0, lastSeed = -1;
  let points: Site[] = [];
  let dirty = true;
  let visible = true;
  const resize = new ResizeObserver(() => { dirty = true; });
  resize.observe(canvas);
  resize.observe(dial);
  const viewport = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) dirty = true;
  });
  viewport.observe(canvas);
  let hadTap = false;

  function draw(particles: Particle[], bursts: Burst[], seed: number, time: number, still: boolean, paused: boolean) {
    if (!ctx || !visible) return;
    if (dirty) {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      radius = dial.offsetWidth / 2;
      if (!w || !h) return;
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.globalCompositeOperation = "lighter";
    }
    const hasTap = bursts.some((burst) => !("source" in burst));
    if (dirty || points.length !== particles.length || seed !== lastSeed) {
      points = layoutNuclei(w, h, radius, particles.length, seed);
      dirty = false;
      lastSeed = seed;
    } else if (paused && !hadTap && !hasTap) return;
    hadTap = hasTap;
    ctx.clearRect(0, 0, w, h);
    for (const p of particles) {
      const site = points[p.id];
      const a = site.phase + time * site.rate;
      site.x = site.homeX + site.travel * Math.cos(a);
      site.y = site.homeY + site.travel * Math.sin(a) * .84;
      const r = site.size * (6 + .35 * Math.cos(2 * a));
      ctx.globalAlpha = .90 + .1 * Math.sin(a);
      const sprite = sprites[p.chainStage || Number(p.phase === "daughter")] ?? sprites[0];
      ctx.drawImage(sprite, site.x - r, site.y - r, 2 * r, 2 * r);
    }
    ctx.globalAlpha = 1;
    const scale = Math.max(.6, Math.min(1, Math.min(w, h) / 520));
    for (const burst of bursts) {
      const point = "source" in burst ? points[burst.source] : { x: burst.x * w, y: burst.y * h };
      if (!point) continue;
      if (Math.hypot(w / 2 - point.x, h / 2 - point.y) < radius * .82) {
        // A click on the opaque dial (also the keyboard target) lights its rim.
        ctx.strokeStyle = emissionColors.gamma;
        ctx.globalAlpha = burst.life;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, radius + (still ? 3 : (1 - burst.life) * 45), 0, tau);
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else {
        drawPulse(ctx, burst, point.x, point.y, scale, still);
      }
    }
  }
  return {
    draw,
    disconnect() {
      resize.disconnect();
      viewport.disconnect();
    },
  };
}
