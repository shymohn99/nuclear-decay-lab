"use client";

import { useEffect, useRef, useState } from "react";
import { translate } from "../lib/experiment";
import type { Language } from "../lib/labs";
import { useReducedMotion } from "./PhenomenaShell";

const figures = ["Atom", "Shell", "Wave"];
const { sin, cos, PI } = Math;
const tau = 2 * PI;
const tones = ["#1444df", "#3069fd", "#438bff", "#72acff", "#acd9ff", "#efffff"];
const daylight = ["#8eaafa", "#7093ff", "#4678ed", "#2959e4", "#193ac6", "#0d2479"];

// Decorative, dimensionless geometry. It never consumes the experiments' random streams.
function composition(figure: number) {
  let seed = 503 + figure;
  const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const spread = () => rand() + rand() + rand() - 1.5;
  const paths: Float32Array[] = [];
  const dots = new Float32Array(21500 * 5);

  function point(t: number, loop: number, offset: number, twist: number) {
    const a = loop * PI / 3 - .24;
    const u = cos(t) * (.91 + offset);
    const v = sin(t) * (.334 + offset) + twist;
    if (figure === 0) {
      return [u*cos(a) - v*sin(a), v*cos(a) + u*sin(a), sin(t)*.82 + twist];
    }
    if (figure === 1) {
      const r = .68 + .18*cos(5*t + 2*a) + offset;
      return [r*cos(t), r*sin(t), .44*sin(5*t + 2*a) + twist];
    }
    return [.88*cos(t) + offset, .48*sin(2*t + a*.45) + twist, .56*sin(3*t + a)];
  }

  for (let j = 0; j < 63; j++) {
    const strand = new Float32Array(241 * 3);
    const phase = tau * j / 21;
    const width = j < 6 ? .083 : .018 + rand() * .039;
    for (let k = 0; k <= 240; k++) {
      const t = tau * k / 240;
      const angle = 3*t + phase;
      strand.set(point(t, j % 3, width*cos(angle), width*sin(angle)), 3*k);
    }
    paths.push(strand);
  }
  for (let k = 0; k < dots.length; k += 5) {
    const t = rand()*tau;
    const haze = rand() < .34;
    if (!figure && k < 5*4200) {
      const z = 2*rand() - 1;
      const r = .177 + spread() * (haze ? .16 : .042);
      const ring = r * Math.sqrt(1 - z*z);
      dots.set([ring*cos(t), ring*sin(t), r*z], k);
    } else {
      const width = haze ? .156 : .044;
      const pos = point(t, k % 3, spread()*width, spread()*width);
      dots.set([pos[0] + spread()*width*.45, pos[1] + spread()*width*.45, pos[2] + spread()*width], k);
    }
    dots[k+3] = .7 + rand()**4 * 1.25 + (rand() > .997 ? 1.7 : 0);
    dots[k+4] = (haze ? .38 : .92) * (.32 + .68 * rand());
  }
  return { dots, paths, point };
}

function paintField(canvas: HTMLCanvasElement, figure: number) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const { dots, paths, point } = composition(figure);
  const bloom = document.createElement("canvas");
  bloom.width = bloom.height = 160;
  const light = bloom.getContext("2d");
  return (time: number) => {
    const dark = document.documentElement.dataset.theme !== "light";
    const colors = dark ? tones : daylight;
    const size = canvas.width;
    const unit = size / 820;
    const angle = .13 * sin(time*.34);
    const tilt = .19 * sin(time*.26);
    const turn = .15 * sin(time*.41);
    const ca = cos(angle), sa = sin(angle), cb = cos(tilt), sb = sin(tilt), cc = cos(turn), sc = sin(turn);
    const xx = cc*cb, xy = cc*sb*sa - sc*ca, xz = cc*sb*ca + sc*sa;
    const yx = sc*cb, yy = sc*sb*sa + cc*ca, yz = sc*sb*ca - cc*sa;
    const zx = -sb, zy = cb*sa, zz = cb*ca;
    const scale = .432 * size;
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.translate(size/2, size/2);
    ctx.globalCompositeOperation = dark ? "lighter" : "source-over";
    ctx.lineWidth = .92 * unit;
    for (const [i, line] of paths.entries()) {
      ctx.strokeStyle = colors[i < 6 ? 3 : 1];
      ctx.globalAlpha = i < 6 ? .43 : .28;
      ctx.beginPath();
      for (let j = 0; j < line.length; j += 3) {
        const x = line[j], y = line[j+1], z = line[j+2];
        const f = scale * (1 + .065 * (zx*x + zy*y + zz*z));
        ctx.lineTo(f*(xx*x + xy*y + xz*z), f*(yx*x + yy*y + yz*z));
      }
      ctx.stroke();
    }
    for (let j = 0; j < dots.length; j += 5) {
      const x = dots[j], y = dots[j+1], z = dots[j+2];
      const depth = zx*x + zy*y + zz*z;
      const f = scale * (1 + .065 * depth);
      const r = unit * dots[j+3] * (1.23 + depth*.36);
      ctx.globalAlpha = Math.min(1, dots[j+4] * (1.04 + depth*.65));
      ctx.fillStyle = colors[Math.max(0, Math.min(5, Math.floor(2.15 + depth*2.4 + .68*dots[j+3])))];
      ctx.fillRect(f*(xx*x + xy*y + xz*z), f*(yx*x + yy*y + yz*z), r, r);
    }
    // A moving highlight follows each orbit, with the same projection as the filaments.
    ctx.globalAlpha = 1;
    for (let i = 0; i < 3; i++) {
      const [x,y,z] = point(time * (.54 + .06*i) + 2.15*i + .4, i, 0, 0);
      const f = scale * (1 + .065 * (zx*x + zy*y + zz*z));
      const u = f*(xx*x + xy*y + xz*z);
      const v = f*(yx*x + yy*y + yz*z);
      const halo = ctx.createRadialGradient(u, v, 0, u, v, unit*25);
      halo.addColorStop(0, colors[5]);
      halo.addColorStop(.11, colors[4]);
      halo.addColorStop(.24, colors[2]+"aa");
      halo.addColorStop(1, colors[1]+"00");
      ctx.fillStyle = halo;
      ctx.fillRect(u-25*unit, v-25*unit, 50*unit, 50*unit);
    }
    if (dark && light) {
      light.clearRect(0, 0, 160, 160);
      light.drawImage(canvas, 0, 0, 160, 160);
      ctx.globalAlpha = .58;
      ctx.drawImage(bloom, -size/2, -size/2, size, size);
    }
    ctx.restore();
  };
}

export default function OrbitalGallery({ language }: { language: Language }) {
  const [figure, setFigure] = useState(0);
  const [pause, setPause] = useState<boolean | null>(null);
  const reduced = useReducedMotion();
  const paused = pause ?? reduced;
  const ref = useRef<HTMLCanvasElement>(null);
  const clock = useRef(0);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const paint = paintField(canvas, figure);
    if (!paint) return;
    let frame = 0;
    let visible = true;
    let last = 0;
    function tick(now: number) {
      if (now - last >= 1000/30 - 1) {
        if (last) clock.current += Math.min(.08, (now - last)/1000);
        last = now;
        paint?.(clock.current);
      }
      frame = requestAnimationFrame(tick);
    }
    function sync() {
      cancelAnimationFrame(frame);
      last = 0;
      if (visible && !paused && !document.hidden) frame = requestAnimationFrame(tick);
    }
    const size = new ResizeObserver(() => {
      const side = Math.min(1440, Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 2)));
      if (!side) return;
      canvas.width = canvas.height = side;
      paint(clock.current);
      canvas.dataset.ready = "true";
    });
    size.observe(canvas);
    const theme = new MutationObserver(() => paint(clock.current));
    theme.observe(document.documentElement, {attributes: true, attributeFilter: ["data-theme"]});
    const view = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    view.observe(canvas);
    document.addEventListener("visibilitychange", sync);
    return () => {
      size.disconnect();
      theme.disconnect();
      view.disconnect();
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [figure, paused]);

  const move = (step: number) => {
    clock.current = 0;
    setFigure(index => (index + step + figures.length) % figures.length);
  };
  return (
    <>
      <div className="orbital" aria-hidden="true">
        <canvas ref={ref} width="840" height="840" />
        <svg viewBox="-100 -100 200 200" stroke="currentColor" fill="none">
          {[0, 60, 120].map(angle => <ellipse key={angle} rx="79" ry="29" transform={`rotate(${angle - 14})`} />)}
          <circle r="15" />
        </svg>
      </div>
      <div className="art-controls" onKeyDown={event => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        move(event.key === "ArrowLeft" ? -1 : 1);
      }} role="group" aria-label={translate(language, "粒子アニメーション", "Particle animation")}>
        <output aria-live="polite">0{figure + 1} <span>/</span> {figures[figure]}</output>
        {[-1, 1].map(step => (
          <button type="button" key={step} className="art-step" onClick={() => move(step)}
            aria-label={step < 0 ? translate(language, "前の図形", "Previous shape") : translate(language, "次の図形", "Next shape")}>
            <svg viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5" fill="none" aria-hidden="true">
              <path d={step < 0 ? "M21 12H3m7-7-7 7 7 7" : "M3 12h18m-7-7 7 7-7 7"} />
            </svg>
          </button>
        ))}
        <button type="button" onClick={() => setPause(!paused)} className="art-pause"
          aria-label={paused ? translate(language, "再生", "Play") : translate(language, "一時停止", "Pause")}>
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d={paused ? "M6 3v18l14-9Z" : "M6 4h4v16H6zM14 4h4v16h-4z"} />
          </svg>
        </button>
      </div>
    </>
  );
}
