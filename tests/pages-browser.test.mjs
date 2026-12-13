// npm run build:pages && npm run test:pages (requires Chrome).
// Every scenario gets its own browser context and only uses the local export.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { test, before, after } from "node:test";
import { chromium } from "playwright-core";

const root = resolve("out");
const prefix = "/nuclear-decay-lab";
const types = {
  ".js": "text/javascript", ".html": "text/html", ".txt": "text/plain", ".css": "text/css",
  ".png": "image/png", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".ico": "image/x-icon",
};
const server = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    if (!path.startsWith(prefix + "/")) throw Error();
    const file = resolve(root, path.slice(prefix.length + 1) + (path.endsWith("/") ? "index.html" : ""));
    if (!file.startsWith(root + sep)) throw Error();
    const data = await readFile(file);
    res.writeHead(200, { "Content-Type": types[extname(file)] ?? "application/octet-stream" });
    res.end(data);
  } catch {
    res.writeHead(404).end();
  }
});
let browser, site;
before(async () => {
  await new Promise((done, reject) => server.on("error", reject).listen(0, "127.0.0.1", done));
  site = "http://127.0.0.1:" + server.address().port + prefix;
  browser = await chromium.launch({ channel: "chrome" });
});
after(async () => {
  await browser?.close();
  server.close();
});

async function open(page, path) {
  const response = await page.goto(site + path, { waitUntil: "networkidle" });
  assert.ok(response.ok(), path);
}
function scenario(title, path, exercise, options = {}) {
  test(title, async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 880 }, locale: "ja-JP", ...options });
    page.setDefaultTimeout(5500);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      return url.origin === new URL(site).origin ? route.continue() : route.abort();
    });
    try {
      await open(page, path);
      await exercise(page, (s, i = 0) => page.locator(s).nth(i));
      assert.deepEqual(errors, []);
    } catch (error) {
      console.error(page.url(), errors);
      throw error;
    } finally {
      await page.close();
    }
  });
}
async function pressEach(page, selector, expected) {
  const controls = await page.locator(selector).all();
  assert.equal(controls.length, expected, selector);
  for (const button of controls) {
    await button.click();
    assert.equal(await button.getAttribute("aria-pressed"), "true", selector);
  }
}
async function saveAndRestore(page, change) {
  const bar = page.locator(".lab-state-tools");
  const button = i => bar.locator("button").nth(i);
  await button(0).click();
  await bar.locator("time").waitFor();
  await change();
  await button(1).click();
  await bar.getByText(/復元しました|Settings restored/).waitFor();
}
async function clearSaved(page) {
  const bar = page.locator(".lab-state-tools");
  const button = i => bar.locator("button").nth(i);
  await button(2).click();
  await bar.locator(".confirm-clear button").first().click();
  assert.ok(await button(1).isEnabled());
  await button(2).click();
  await bar.locator(".confirm-clear button").last().click();
  assert.ok(await button(1).isDisabled());
  assert.equal(await bar.locator("time").count(), 0);
}
async function csv(page) {
  const [download] = await Promise.all([
    page.waitForEvent("download"), page.locator(".export-button").click(),
  ]);
  assert.match(download.suggestedFilename(), /\.csv$/);
  const contents = await readFile(await download.path(), "utf8");
  assert.match(contents, /^\ufeffproduct,/);
  assert.match(contents, /\r\nlab_route,\/labs\//);
  return contents;
}
async function enter(input, value) {
  await input.fill(value);
  await input.press("Enter");
}
async function disclosure(page) {
  const details = page.locator("details.model-disclosure").first();
  const original = await details.evaluate(el => el.open);
  await details.locator("summary").click();
  assert.equal(await details.evaluate(el => el.open), !original);
  await details.locator("summary").click();
}

scenario("Home preferences, animation controls and four previews", "/", async (p, el) => {
  await el(".locale button", 1).click();
  await p.locator('html[lang="en"]').waitFor({ state: "attached" });
  await el(".appearance").click();
  const theme = await el("html").getAttribute("data-theme");
  await p.reload({ waitUntil: "networkidle" });
  assert.equal(await el("html").getAttribute("data-theme"), theme);
  assert.equal(await el("html").getAttribute("lang"), "en");
  await el(".appearance").click();
  await el(".locale button").click();
  await el(".art-pause").click();
  const initial = await el(".art-controls output").textContent();
  await el(".art-step", 1).click();
  assert.notEqual(await el(".art-controls output").textContent(), initial);
  await el(".art-step", 1).press("ArrowLeft");
  assert.equal(await el(".art-controls output").textContent(), initial);
  await el(".art-pause").click();
  await el(".labs-scroll").click();
  assert.equal(await p.locator(".home-lab-card__preview .lab-preview svg").count(), 4);
  assert.equal(await p.locator(".lab-preview--decay .ion").count(), 92);
  assert.equal(await el(".lab-preview--atlas text").textContent(), "Co-60");
  assert.ok(await p.locator(".lab-preview--detector .signal-ray").count() > 0);
  assert.ok(await p.locator('.lab-preview--pulse .bin:not([height="0"])').count() > 12);
  assert.equal(await el('.phenomena-footer a[href*="portfolio"]').getAttribute("href"), "https://shymohn99.github.io/portfolio/#works");
  await pressEach(p, ".home-lab-card__preview-trigger", 4);
  await p.keyboard.press("Escape");
  assert.equal(await p.locator('.home-lab-card__preview-trigger[aria-pressed="true"]').count(), 0);
  assert.equal(await p.locator(".home-lab-card__action").count(), 4);
  assert.equal(await el('.site-nav a[href*="portfolio"]').getAttribute("href"), "https://shymohn99.github.io/portfolio/");
  await el(".home-lab-card__action").click();
  await p.locator("#particle-view").waitFor();
});

scenario("Mobile menu, model index, lab links and catalogue return", "/", async (p, el) => {
  const menu = el(".nav-toggle");
  await menu.click();
  await p.keyboard.press("Escape");
  assert.equal(await menu.getAttribute("aria-expanded"), "false");
  await menu.click();
  await el(".site-nav a[href*='about']").click();
  await p.locator("#about-index").waitFor();
  for (const slug of ["decay", "atlas", "detector", "pulse"]) {
    await el('.about-index a[href="#' + slug + '"]').click();
    await p.waitForURL(url => url.hash === "#" + slug);
    const link = el("#" + slug + " .about-lab__header a");
    assert.ok((await link.getAttribute("href")).includes("/labs/" + slug));
    await el("#" + slug + " .about-anchor-link").click();
  }
  await el("#atlas .about-lab__header a").click();
  await el("#atlas-nuclide-search").waitFor();
  await disclosure(p);
  await el(".phenomena-footer a").click();
  await p.waitForURL(url => url.hash === "#labs");
}, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

scenario("Atlas notation, pagination, map zoom, family navigation and transfer to Decay", "/labs/atlas/", async (p, el) => {
  const q = el("#atlas-nuclide-search");
  const selected = () => el(".atlas-selection b").textContent();
  await q.fill("no-such-nuclide");
  assert.ok(await el(".atlas-search button").isDisabled());
  await q.fill("C");
  assert.equal(await p.locator(".atlas-search-results button").count(), 3);
  await q.fill("β⁻");
  await el(".atlas-pages button", 1).click();
  assert.match(await el("#atlas-search-status").textContent(), /13〜24/);
  await q.press("ArrowDown");
  await p.keyboard.press("ArrowDown");
  await p.keyboard.press("Enter");
  assert.equal(await selected(), await el(".atlas-search-results strong", 1).textContent());
  await el(".atlas-pages button").click();
  await q.press("Escape");
  assert.equal(await q.inputValue(), "");
  await enter(q, "１３１Ｉ");
  assert.equal(await selected(), "I-131");
  await enter(q, "ウラン238");
  assert.equal(await selected(), "U-238");
  await el(".atlas-selection").click();
  await el(".family-step").click();
  assert.equal(await selected(), "Th-234");
  await p.locator(".atlas-parents button").filter({ hasText: "U-238" }).click();
  assert.equal(await selected(), "U-238");
  assert.equal(await p.locator(".atlas-map [data-isotope]").count(), 992);
  await el('.atlas-map [data-isotope="Co-60"]').click({ force: true });
  assert.equal(await selected(), "Co-60");
  for (let i = 0; i < 3; i++) await el(".plot-toolbar button", 2).click();
  assert.equal(await el(".plot-toolbar button", 1).textContent(), "8×");
  await el(".plot-toolbar button").click();
  await el(".plot-toolbar button", 1).click();
  await el(".atlas-view-toggle button", 1).click();
  await saveAndRestore(p, () => el(".atlas-view-toggle button").click());
  assert.equal(await el(".atlas-view-toggle button", 1).getAttribute("aria-pressed"), "true");
  await clearSaved(p);
  await enter(q, "Cs-137");
  assert.equal(await selected(), "Cs-137");
  assert.equal(await p.locator(".family-step").count(), 0);
  for (const href of ["decay", "detector", "pulse"]) {
    const url = await el('.related-lab-links a[href*="/labs/' + href + '"]').getAttribute("href");
    assert.ok(url.includes(href === "decay" ? "nuclide=Cs-137" : "source=cesium-137"));
  }
  await el(".related-lab-links a").click();
  await p.locator('.inline-atlas[href*="Cs-137"]').waitFor();
  assert.match(await el(".change-nuclide").innerText(), /137/);
});

scenario("I-131 field, transport, numeric bounds, replay, chart, copy, CSV and saved settings", "/labs/decay/?nuclide=I-131", async (p, el) => {
  await el('.inline-atlas[href*="I-131"]').waitFor();
  await el('.decay-index a[href="#particle-view"]').click();
  await el(".field-trigger").click();
  await p.waitForFunction(() => document.querySelector(".field-stage canvas").width > 0 &&
    parseFloat(document.querySelector(".field-caption b").textContent) > 0);
  const toggle = el(".control-actions button");
  await toggle.click();
  assert.match(await toggle.textContent(), /再開/);
  await toggle.click();
  await el(".control-actions button", 1).click();
  const atoms = el("#atom-count-input");
  const slider = el(".particle-count-field [type=range]");
  await enter(atoms, "600");
  assert.equal(await slider.inputValue(), "500");
  await slider.press("Home");
  assert.equal(await atoms.inputValue(), "20");
  await enter(atoms, "197");
  const seed = el(".reset-seed input");
  await enter(seed, "654");
  await enter(seed, "");
  assert.equal(await seed.inputValue(), "654");
  await el(".speed-control input").press("Home");
  await el(".field-replay button", 1).click();
  assert.equal(Number(await el(".speed-control input").inputValue()), 0);
  await el(".field-replay button").click();
  assert.equal(await seed.inputValue(), "654");
  await toggle.click();
  await pressEach(p, ".chart-scale-toggle button", 2);
  await el(".equation-heading-actions button").click();
  await p.locator(".manual-copy input").or(p.locator(".equation-heading-actions button").filter({ hasText: "コピーしました" })).waitFor();
  const data = await csv(p);
  for (const field of ["parent_nuclide,I-131", "atom_count,197", "reset_seed,654", "chart_scale,log"]) {
    assert.ok(data.includes(field), field);
  }
  await saveAndRestore(p, () => enter(atoms, "45"));
  assert.equal(await atoms.inputValue(), "197");
  await open(p, "/labs/decay/");
  assert.equal(await atoms.inputValue(), "197");
  await p.reload({ waitUntil: "networkidle" });
  assert.equal(await atoms.inputValue(), "197");
  await open(p, "/labs/decay/?nuclide=U-238");
  await el('.inline-atlas[href*="U-238"]').waitFor();
  assert.equal(await atoms.inputValue(), "160");
  await el(".lab-state-tools button", 1).click();
  assert.equal(await atoms.inputValue(), "197");
  assert.equal(new URL(p.url()).searchParams.get("nuclide"), "I-131");
  await clearSaved(p);
  await disclosure(p);
});

scenario("Decay map, keyboard selection, all chains, related nuclides and response controls", "/labs/decay/?nuclide=U-238", async (p, el) => {
  const choose = () => el(".change-nuclide").click();
  const apply = async () => {
    await el(".picker-apply").click();
    await p.locator(".nuclide-picker").waitFor({ state: "detached" });
  };
  await choose();
  await el(".catalog-view-toggle button", 1).click();
  const map = el("svg.nuclide-map");
  const initial = await map.getAttribute("viewBox");
  await el(".nuclide-map-controls button").click();
  assert.notEqual(await map.getAttribute("viewBox"), initial);
  await map.press("0");
  assert.equal(await map.getAttribute("viewBox"), initial);
  await el('.nuclide-map-node[tabindex="0"]').press("ArrowRight");
  assert.notEqual(await el(".picker-actions b").textContent(), "U-238");
  assert.equal(new URL(p.url()).searchParams.get("nuclide"), "U-238");
  await apply();
  assert.notEqual(new URL(p.url()).searchParams.get("nuclide"), "U-238");
  await choose();
  await el(".series-tabs button").click();
  await apply();
  const chain = el(".simulation-mode-toggle button", 1);
  assert.ok(await chain.isDisabled());
  for (const [i, first] of ["U-238", "Th-232", "U-235"].entries()) {
    await choose();
    await el(".series-tabs button", i + 1).click();
    await el(".nuclide-table button", 1).click();
    await apply();
    await chain.click();
    assert.equal(new URL(p.url()).searchParams.get("nuclide"), first);
    await pressEach(p, ".chain-rate-selector button", 2);
    await el(".chain-track").press("End");
    await el(".chain-track").press("Home");
    await el(".simulation-mode-toggle button").click();
  }
  await choose();
  await el(".series-tabs button", 1).click();
  await apply();
  await el("#genealogy button.genealogy-node:not(.is-root)").click();
  assert.notEqual(new URL(p.url()).searchParams.get("nuclide"), "U-238");
  await pressEach(p, "#detector-lab .detector-options button", 3);
  await pressEach(p, "#detector-lab .shield-options button", 4);
  const sliders = await p.locator('#detector-lab input[type="range"]').all();
  assert.equal(sliders.length, 3);
  for (const slider of sliders) await slider.press("End");
  await el(".inline-atlas").click();
  await el("#atlas-nuclide-search").waitFor();
  await p.waitForFunction(() => document.querySelector(".atlas-selection b").textContent ===
    new URLSearchParams(location.search).get("nuclide"));
});

scenario("Detector comparisons, settings, CSV and round trip to Pulse", "/labs/detector/", async (p, el) => {
  await pressEach(p, ".source-options button", 3);
  await pressEach(p, ".detector-options button", 3);
  const distance = el(".detector-range input");
  const thickness = el(".detector-range input", 1);
  const duration = el(".detector-range input", 2);
  await el(".shield-options button").click();
  assert.ok(await thickness.isDisabled());
  await pressEach(p, ".shield-options button", 4);
  const initialSignal = await el(".detector-readouts strong").textContent();
  await distance.press("End");
  await thickness.press("End");
  await duration.press("End");
  assert.notEqual(await el(".detector-readouts strong").textContent(), initialSignal);
  await pressEach(p, ".comparison-scope button", 3);
  await saveAndRestore(p, () => el(".set-defaults").click());
  assert.equal(await distance.inputValue(), "100");
  assert.equal(await thickness.inputValue(), "20");
  assert.equal(await duration.inputValue(), "60");
  await clearSaved(p);
  await disclosure(p);
  const data = await csv(p);
  for (const pair of ["source,iodine-131", "detector,semiconductor", "measurement_seconds,60", "thickness_mm,20", "distance_cm,100"]) {
    assert.ok(data.includes(pair), pair);
  }
  await el(".lab-handoff a").click();
  await p.locator('.pulse-range input[value="60"]').waitFor();
  assert.equal(await el(".pulse-detector-options button", 2).getAttribute("aria-pressed"), "true");
  assert.equal(await el(".source-options button", 2).getAttribute("aria-pressed"), "true");
  await el(".pulse-detector-options button").click();
  await el(".pulse-range input").press("Home");
  await el(".lab-handoff a").click();
  await p.locator('.detector-range input[value="1"]').waitFor();
  assert.equal(await el(".detector-options button").getAttribute("aria-pressed"), "true");
});

scenario("Pulse seed, speed, partial and full CSV, playback, spectrum and reset", "/labs/pulse/", async (p, el) => {
  await pressEach(p, ".source-options button", 3);
  await pressEach(p, ".pulse-detector-options button", 3);
  for (const range of await p.locator(".pulse-range input").all()) await range.press("End");
  await el(".seed-input button").click();
  const seed = el("#pulse-seed");
  await enter(seed, "777");
  await enter(seed, "");
  assert.equal(await seed.inputValue(), "777");
  await saveAndRestore(p, () => el(".set-defaults").click());
  assert.equal(await seed.inputValue(), "777");
  await clearSaved(p);
  const action = i => el(".pulse-actions button", i);
  const shown = () => el("progress").evaluate(node => node.value);
  assert.ok(await el(".export-button").isDisabled());
  await action(1).click();
  assert.equal(await shown(), 1);
  await pressEach(p, ".pulse-speed-options button", 3);
  assert.equal(await shown(), 1);
  const partial = await csv(p);
  assert.match(partial, /\r\nvisible_events,1\r\n/);
  assert.match(partial, /\r\nseed,777\r\n/);
  await action(0).click();
  await p.waitForFunction(() => document.querySelector("progress").value > 12);
  await action(0).click();
  const paused = await shown();
  await el(".pulse-speed-options button").click();
  assert.equal(await shown(), paused);
  await action(0).click();
  await p.waitForFunction(n => document.querySelector("progress").value > n, paused);
  await action(2).click();
  const total = await shown();
  assert.equal(total, Number(await el("progress").getAttribute("max")));
  await el(".pulse-spectrum svg").click();
  const bin = el(".bin-scrubber input");
  await bin.press("End");
  assert.equal(await bin.inputValue(), await bin.getAttribute("max"));
  await el(".bin-scrubber button").click();
  const all = await csv(p);
  assert.equal(all.split("event,energy_kev,kind\r\n")[1].trim().split("\r\n").length, total);
  assert.ok(all.endsWith(partial.trim().split("\r\n").at(-1) + "\r\n") ||
    all.includes("\r\n" + partial.trim().split("\r\n").at(-1) + "\r\n"));
  await action(0).click();
  await action(3).click();
  assert.equal(await shown(), 0);
  await disclosure(p);
});

scenario("Legacy Decay link keeps parameters and mobile field actions work", "/decay/?nuclide=I-131#particle-view", async (p, el) => {
  await p.waitForURL(url => url.pathname.includes("/labs/decay") && url.hash === "#particle-view");
  await el('.inline-atlas[href*="I-131"]').waitFor();
  const pause = el(".field-mobile-actions button");
  await pause.tap();
  assert.match(await pause.textContent(), /再開/);
  await el(".field-mobile-actions button", 1).tap();
  assert.match(await pause.textContent(), /一時停止/);
  await el(".field-mobile-actions a").tap();
  await p.waitForURL(url => url.hash === "#experiment-settings");
}, { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

scenario("Japanese and English page widths and reduced-motion controls", "/", async (p, el) => {
  const problems = [];
  for (const path of ["/", "/about/", "/labs/atlas/", "/labs/detector/", "/labs/pulse/", "/labs/decay/?nuclide=I-131"]) {
    if (path !== "/") await open(p, path);
    for (const lang of ["ja", "en"]) {
      await el(".locale button", lang === "en" ? 1 : 0).click();
      await p.locator('html[lang="' + lang + '"]').waitFor({ state: "attached" });
      for (const width of [320, 390, 768, 1280]) {
        await p.setViewportSize({ width, height: 820 });
        const extra = await p.evaluate(async () => {
          await document.fonts.ready;
          await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
          const root = document.documentElement;
          if (root.scrollWidth <= root.clientWidth + 1) return null;
          return [root.scrollWidth, ...Array.from(document.querySelectorAll("body *"))
            .filter(el => el.getBoundingClientRect().right > root.clientWidth + 1 &&
              !el.closest(".genealogy-track, .chain-track, .nuclide-table-wrap"))
            .sort((a,b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right)
            .slice(0, 5).map(el => el.tagName + "." + el.getAttribute("class") + " in " +
              el.parentElement.className + " (" + Math.round(el.getBoundingClientRect().right) + ")")];
        });
        if (extra) problems.push([path, lang, width, extra]);
      }
    }
    if (path.includes("/pulse/")) {
      const progress = el("progress");
      assert.equal(await progress.evaluate(e => e.value), Number(await progress.getAttribute("max")));
    }
  }
  assert.deepEqual(problems, []);
}, { reducedMotion: "reduce" });

scenario("Fixed observation times reproduce the same I-131 history after speed changes and rewinds", "/labs/decay/?nuclide=I-131", async (p, el) => {
  const seek = async (n) => {
    const at = el(".observe-at [role=group] button", n);
    await at.click();
    await p.waitForFunction(index => document.querySelectorAll(".observe-at [role=group] button")[index].getAttribute("aria-pressed") === "true", n);
  };
  await enter(el(".reset-seed input"), "2026");
  await seek(1);
  const initial = await csv(p);
  const rows = data => data.split("残存率\r\n").at(-1).trim().split("\r\n").map(row => row.split(","));
  const atOne = rows(initial);
  assert.equal(atOne.at(-1)[0], "1");
  assert.ok(Number(atOne.at(-1)[3]) > 0 && Number(atOne.at(-1)[3]) < 160);
  for (let i = 1; i < atOne.length - 1; i++) {
    assert.equal(Number(atOne[i][3]), 160 - i);
    assert.ok(Number(atOne[i][0]) >= Number(atOne[i-1][0]));
  }
  await seek(3);
  assert.ok(rows(await csv(p)).length >= atOne.length);
  await seek(0);
  assert.equal(await el(".visual-status b").textContent(), "160");
  await el(".speed-control input").press("End");
  await seek(2);
  await seek(1);
  assert.deepEqual(rows(await csv(p)), atOne);
  await el(".observe-play").click();
  await p.waitForFunction(() => document.querySelector(".visual-status b").textContent === "0");
  await el(".observe-play").click();
  const full = rows(await csv(p));
  await el(".chart-window-note").waitFor();
  assert.equal(full.length, 162);
  assert.equal(full.at(-1)[3], "0");
});

scenario("Blocked browser storage reports the failure without breaking the experiment", "/labs/detector/", async (p, el) => {
  await p.addInitScript(() => {
    Object.defineProperty(window, "localStorage", { get() { throw new DOMException("Storage disabled", "SecurityError"); } });
  });
  await open(p, "/labs/pulse/?source=iodine-131&detector=other&seconds=500");
  assert.equal(await el(".pulse-range input").inputValue(), "15");
  assert.equal(await el(".source-options button", 2).getAttribute("aria-pressed"), "true");
  await el(".locale button", 1).click();
  await el(".appearance").click();
  await el(".lab-state-tools button").click();
  assert.match(await el(".lab-state-tools [role=status]").textContent(), /Storage unavailable/);
  assert.ok(await el(".lab-state-tools button", 1).isDisabled());
  await el(".pulse-actions button", 1).click();
  assert.equal(await el("progress").evaluate(node => node.value), 1);
});

scenario("Mobile observation, guide, preview, cancellation, confirmation and section links", "/labs/decay/?nuclide=I-131", async (p, el) => {
  await el('.inline-atlas[href*="I-131"]').waitFor();
  const field = await el(".field-stage canvas").boundingBox();
  const controls = await el(".field-mobile-actions button").boundingBox();
  console.log("Mobile field", field, "pause", controls);
  assert.ok(field.y > 0 && field.y + field.height <= 844);
  assert.ok(controls.y + controls.height <= 844);
  await el(".open-guide").click();
  await el(".quick-guide[open]").waitFor();
  assert.equal(await p.locator(".quick-guide ol li").count(), 3);
  await p.keyboard.press("Escape");
  await el(".change-nuclide").click();
  const before = await el(".field-caption b").textContent();
  const search = el("#picker-query");
  const origin = (await search.boundingBox()).y;
  await search.fill("ウラン238");
  await el(".picker-matches button small").waitFor();
  assert.ok(Math.abs((await search.boundingBox()).y - origin) < 2);
  await el(".picker-matches button").click();
  assert.equal(await el(".picker-actions b").textContent(), "U-238");
  assert.equal(await el(".field-caption b").textContent(), before);
  await p.keyboard.press("Escape");
  await p.locator(".nuclide-picker").waitFor({ state: "detached" });
  assert.equal(new URL(p.url()).searchParams.get("nuclide"), "I-131");
  await el(".change-nuclide").click();
  await el("#picker-query").fill("137Cs");
  await el("#picker-query").press("Enter");
  await el(".picker-apply").click();
  await el('.inline-atlas[href*="Cs-137"]').waitFor();
  await pressEach(p, ".speed-presets button", 4);
  await el('.decay-index a[href="#observation"]').click();
  await el('.decay-index a[href="#observation"][aria-current="location"]').waitFor();
  await p.waitForFunction(() => {
    const box = document.querySelector("#observation .decay-chart").getBoundingClientRect();
    return box.top >= 0 && box.bottom <= innerHeight;
  });
  const plot = await el("#observation .decay-chart").boundingBox();
  console.log("Mobile plot", plot);
  assert.ok(plot.height >= 200);
}, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

scenario("Mobile Detector and Pulse retain input when toggling between results and settings", "/labs/detector/", async (p, el) => {
  for (const lab of ["detector", "pulse"]) {
    if (lab === "pulse") await open(p, "/labs/pulse/");
    const toggle = el(".settings-toggle");
    const form = el(".settings-pane");
    assert.equal(await toggle.getAttribute("aria-expanded"), "false");
    assert.ok(!await form.isVisible());
    const graphic = await el(lab === "pulse" ? ".pulse-spectrum svg" : ".apparatus-view svg").boundingBox();
    console.log("First view", lab, graphic);
    assert.ok(graphic.y < 844);
    if (lab === "detector") {
      await el(".comparison-scope button", 1).tap();
      const widths = await p.locator(".detector-workbench .detector-readouts strong")
        .evaluateAll(items => items.map(node => node.scrollWidth - node.clientWidth));
      assert.equal(widths.length, 4);
      assert.ok(widths.every(overflow => overflow <= 1));
    }
    await toggle.tap();
    assert.ok(await form.isVisible());
    const choice = el(".source-options button", 1);
    await choice.tap();
    assert.equal(new URL(p.url()).searchParams.get("source"), "cobalt-60");
    await el(".settings-done").tap();
    assert.ok(!await form.isVisible());
    await toggle.tap();
    assert.equal(await choice.getAttribute("aria-pressed"), "true");
    await p.keyboard.press("Escape");
    assert.ok(!await form.isVisible());
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 390);
  }
  await el(".pulse-actions button", 1).tap();
  assert.equal(await el("progress").evaluate(e => e.value), 1);
}, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
