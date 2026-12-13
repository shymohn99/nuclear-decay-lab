import assert from "node:assert/strict";
import test from "node:test";
import {
  DETECTOR_MODELS,
  PULSE_SOURCES,
  readSharedSettings,
  planDecayEvents,
  binPulseEvents,
  computeDetectorResponse,
  decayProbability,
  generatePulseRun,
  theoreticalPopulation,
} from "../app/lib/nuclear-models.ts";
import { createSeededRandom, experimentProvenanceRows, readExperimentQuery, toCsv, withExperimentQuery } from "../app/lib/experiment.ts";
import { normalizeNuclideSearch, searchCatalogue } from "../app/lib/nuclide-search.ts";
import { getLab } from "../app/lib/labs.ts";
import { layoutNuclei } from "../app/labs/decay/particle-field.ts";
import { MAP_RADIONUCLIDES } from "../app/radionuclides.ts";

test("decay equations preserve half-life invariants", () => {
  assert.equal(decayProbability(0), 0);
  assert.equal(decayProbability(1), 0.5);
  assert.equal(theoreticalPopulation(800, 1), 400);
  assert.equal(theoreticalPopulation(800, 2), 200);
});

test("the decay field keeps moving nuclei clear of the dial, edges and each other", () => {
  for (const [w, h, radius, count] of [[276, 352, 64, 500], [693, 625, 100, 160], [920, 570, 104, 20]]) {
    const points = layoutNuclei(w, h, radius, count, 228);
    assert.equal(points.length, count);
    assert.deepEqual(points, layoutNuclei(w, h, radius, count, 228));
    assert.notDeepEqual(points, layoutNuclei(w, h, radius, count, 229));
    for (const [i, point] of points.entries()) {
      const { x, y, size, travel } = point;
      const extent = size * 1.1 + travel;
      assert.ok(size > 0 && Math.min(x, y, w - x, h - y) > extent);
      assert.ok(Math.hypot(x - w / 2, y - h / 2) > radius + extent);
      for (let j = 0; j < i; j++) {
        const other = points[j];
        assert.ok(Math.hypot(x - other.x, y - other.y) > extent + other.size * 1.1 + other.travel);
      }
    }
  }
});

test("the seeded stream used by a Decay reset is repeatable", () => {
  const first = createSeededRandom(228);
  const second = createSeededRandom(228);
  const changed = createSeededRandom(229);
  const firstValues = Array.from({ length: 8 }, () => first());
  assert.deepEqual(firstValues, Array.from({ length: 8 }, () => second()));
  assert.notDeepEqual(firstValues, Array.from({ length: 8 }, () => changed()));
  assert.ok(firstValues.every((value) => value >= 0 && value < 1));
});

test("relative detector response decreases with distance and shielding", () => {
  const near = computeDetectorResponse({ detector: "scintillator", radiation: "gamma", sourceIntensity: 1, distanceCm: 10, shield: "none", thicknessMm: 0, measurementSeconds: 10 });
  const far = computeDetectorResponse({ detector: "scintillator", radiation: "gamma", sourceIntensity: 1, distanceCm: 50, shield: "none", thicknessMm: 0, measurementSeconds: 10 });
  const shielded = computeDetectorResponse({ detector: "scintillator", radiation: "gamma", sourceIntensity: 1, distanceCm: 10, shield: "lead", thicknessMm: 10, measurementSeconds: 10 });
  assert.ok(near.relativeSignalPerSecond > far.relativeSignalPerSecond);
  assert.ok(near.relativeSignalPerSecond > shielded.relativeSignalPerSecond);
  assert.ok(near.expectedCounts > 0);
  assert.ok(near.relativeVariationIndexPercent < 100);
  assert.ok(near.relativeVariationIndexPercent < far.relativeVariationIndexPercent);
});

test("Pulse runs and binned events are reproducible for a fixed seed", () => {
  const input = { sourceId: "cesium-137" as const, detector: "scintillator" as const, measurementSeconds: 15, backgroundRelativePerSecond: 3, resolutionScale: 1, seed: 137 };
  const first = generatePulseRun(input);
  const second = generatePulseRun(input);
  assert.deepEqual(first.events, second.events);
  assert.ok(first.events.length > 0);
  assert.ok(first.events.some((event) => event.kind === "signal"));
  assert.ok(first.events.some((event) => event.kind === "background"));
  assert.equal(binPulseEvents(first.events, first.maxEnergyKeV).reduce((sum, count) => sum + count, 0), first.events.length);
  const changed = generatePulseRun({ ...input, seed: 138 });
  assert.notDeepEqual(first.events, changed.events);
});

test("Pulse Lab keeps its representative sources and contrasting detector characteristics", () => {
  assert.deepEqual(
    PULSE_SOURCES.map((source) => source.id),
    ["cesium-137", "cobalt-60", "iodine-131"],
  );
  assert.ok(PULSE_SOURCES.find((source) => source.id === "cobalt-60")!.peaks.length >= 2);
  assert.ok(Object.keys(DETECTOR_MODELS).length >= 2);
  assert.ok(
    DETECTOR_MODELS.semiconductor.resolutionFwhmPercent <
      DETECTOR_MODELS.scintillator.resolutionFwhmPercent,
  );
  assert.ok(
    DETECTOR_MODELS.scintillator.resolutionFwhmPercent <
      DETECTOR_MODELS.gm.resolutionFwhmPercent,
  );
});

test("Pulse high-rate approximation remains reproducible and bounded", () => {
  const input = { sourceId: "cobalt-60" as const, detector: "semiconductor" as const, measurementSeconds: 60, backgroundRelativePerSecond: 12, resolutionScale: 1, seed: 137 };
  const first = generatePulseRun(input);
  const second = generatePulseRun(input);
  assert.deepEqual(first.events, second.events);
  assert.ok(first.events.length > 1450);
  assert.ok(first.events.length <= 1800);
});

test("bundled nuclide catalog has unique parents and representative Foundation records", () => {
  assert.equal(MAP_RADIONUCLIDES.length, 992);
  assert.equal(new Set(MAP_RADIONUCLIDES.map((record) => `${record[0]}-${record[1]}`)).size, MAP_RADIONUCLIDES.length);
  assert.deepEqual(
    MAP_RADIONUCLIDES.find((record) => record[0] === "Co" && record[1] === 60),
    ["Co", 60, 27, "Ni", 60, 28, false, 5.2713, "年", "beta-minus", 1],
  );
});

test("shared CSV provenance keeps a Lab's data and model boundary traceable", () => {
  const rows = experimentProvenanceRows(getLab("decay"));
  assert.deepEqual(rows.slice(0, 3), [
    ["product", "Phenomena Foundation v1"],
    ["lab_id", "decay"],
    ["lab_route", "/labs/decay"],
  ]);
  assert.match(String(rows.find((row) => row[0] === "dataset_versions")?.[1]), /radioactivedecay 0\.6\.1/);
  assert.match(String(rows.find((row) => row[0] === "model_constraints")?.[1]), /representative branches/);
  assert.match(String(rows.find((row) => row[0] === "safety_boundary")?.[1]), /not use for radiation safety/i);
});

test("shared CSV output preserves fields and neutralizes spreadsheet formulas", () => {
  const csv = toCsv([["label", "value"], ["formula", "=1+1"], ["quoted", 'a"b']]);
  assert.equal(csv, "\ufefflabel,value\r\nformula,'=1+1\r\nquoted,\"a\"\"b\"\r\n");
});

test("shareable experiment queries preserve the Pages path and existing conditions", () => {
  const url = new URL("https://example.test/nuclear-decay-lab/labs/pulse/?seed=137#run");
  assert.equal(
    withExperimentQuery(url, "source", "cobalt-60"),
    "/nuclear-decay-lab/labs/pulse/?seed=137&source=cobalt-60#run",
  );
  assert.equal(readExperimentQuery("?seed=137&source=cobalt-60", "source"), "cobalt-60");
  assert.equal(readExperimentQuery("?seed=137", "source"), null);
});

test("Atlas can find every catalogue record and distinguish element, mass and decay notation", () => {
  const find = (term: string) => searchCatalogue(MAP_RADIONUCLIDES, normalizeNuclideSearch(term));
  for (const record of MAP_RADIONUCLIDES) {
    const [symbol, mass] = record;
    assert.equal(find(symbol + "-" + mass)[0], record);
    assert.equal(find(mass + symbol)[0], record);
  }
  for (const term of ["ウラン238", "２３８Ｕ", "Uranium-238", "²³⁸U"]) {
    assert.deepEqual(find(term).map(([s, m]) => s + m), ["U238"]);
  }
  assert.deepEqual(find("C"), MAP_RADIONUCLIDES.filter(([symbol]) => symbol === "C"));
  assert.deepEqual(find("β⁻"), MAP_RADIONUCLIDES.filter(r => r[9] === "beta-minus"));
  assert.deepEqual(find("ヨウ素１３１"), find("131I"));
  assert.deepEqual(find("unknown"), []);
});

test("shared settings accept only real detectors and whole durations in range", () => {
  assert.deepEqual(readSharedSettings("?detector=gm&seconds=60"), { detector: "gm", measurementSeconds: 60 });
  for (const invalid of ["", "?detector=constructor&seconds=0", "?detector=other&seconds=61", "?seconds=2.5"]) {
    assert.deepEqual(readSharedSettings(invalid), {});
  }
});

test("CSV protects textual cells and keeps negative measurements numeric", () => {
  assert.equal(toCsv([[" =42", "\t@test", "-text", -3.25]]), "\ufeff' =42,'\t@test,'-text,-3.25\r\n");
});

test("scheduled decay is independent of playback cadence and preserves chain ordering", () => {
  const random = createSeededRandom(131);
  const events = planDecayEvents(500, [1, .125, 1e-12], random);
  assert.equal(events.length, 1500);
  const single = planDecayEvents(500, [1], createSeededRandom(131));
  assert.deepEqual(events.filter(e => e.stage === 0), single);
  const initial = new Array(500).fill(0);
  let time = 0;
  for (const e of events) {
    assert.equal(e.stage, initial[e.id]++);
    assert.ok(e.t >= time && Number.isFinite(e.t));
    time = e.t;
  }
  assert.ok(initial.every(n => n === 3));
  assert.equal(planDecayEvents(1, [1], () => 0.5)[0].t, 1);
  assert.equal(planDecayEvents(1, [1, 2], () => 0.5)[1].t, 3);
});
