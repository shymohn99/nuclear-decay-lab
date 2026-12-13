import type { LabManifest, Language } from "./labs";

const STATE_VERSION = 1;
const STATE_PREFIX = "phenomena:experiment:";

export const experimentStorageKey = (labKey: string) => STATE_PREFIX + labKey;

export type SavedExperiment<T> = Readonly<{
  version: number;
  savedAt: string;
  state: T;
}>;

export function translate(language: Language, japanese: string, english: string): string {
  return language === "ja" ? japanese : english;
}

export function withExperimentQuery(url: URL, key: string, value: string): string {
  const next = new URL(url.href);
  next.searchParams.set(key, value);
  return `${next.pathname}${next.search}${next.hash}`;
}

export function readExperimentQuery(search: string, key: string): string | null {
  return new URLSearchParams(search).get(key);
}

export function replaceExperimentQuery(key: string, value: string, extras: Record<string, string> = {}): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  for (const [name, setting] of Object.entries(extras)) url.searchParams.set(name, setting);
  const next = withExperimentQuery(url, key, value);
  if (next !== window.location.pathname + window.location.search + window.location.hash) {
    window.history.replaceState(window.history.state, "", next);
  }
}

export function createSeededRandom(seed: number): () => number {
  let state = Math.trunc(seed) >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function saveExperimentState<T>(labKey: string, state: T): SavedExperiment<T> | null {
  const envelope: SavedExperiment<T> = {
    version: STATE_VERSION,
    savedAt: new Date().toISOString(),
    state,
  };
  try {
    window.localStorage.setItem(experimentStorageKey(labKey), JSON.stringify(envelope));
    return envelope;
  } catch {
    return null;
  }
}

export function loadExperimentState<T>(labKey: string): SavedExperiment<T> | null {
  try {
    const raw = window.localStorage.getItem(experimentStorageKey(labKey));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      !parsed ||
      typeof parsed !== "object" ||
      (parsed as { version?: unknown }).version !== STATE_VERSION ||
      typeof (parsed as { savedAt?: unknown }).savedAt !== "string" ||
      !Number.isFinite(Date.parse((parsed as { savedAt: string }).savedAt)) ||
      !("state" in parsed) || !parsed.state || typeof parsed.state !== "object" || Array.isArray(parsed.state)
    ) {
      return null;
    }
    return parsed as SavedExperiment<T>;
  } catch {
    return null;
  }
}

export function clearExperimentState(labKey: string): boolean {
  try {
    window.localStorage.removeItem(experimentStorageKey(labKey));
    return true;
  } catch {
    return false;
  }
}

export type CsvCell = string | number | boolean | null | undefined;
export type CsvRow = readonly CsvCell[];

export function experimentProvenanceRows(lab: Pick<LabManifest, "id" | "slug" | "datasets" | "assumptions" | "constraints" | "citations" | "licenses" | "safety">): readonly CsvRow[] {
  return [
    ["product", "Phenomena Foundation v1"],
    ["lab_id", lab.id],
    ["lab_route", `/labs/${lab.slug}`],
    ["dataset_versions", lab.datasets.map((dataset) => `${dataset.id}@${dataset.version}`).join(" | ")],
    ["dataset_sources", lab.datasets.map((dataset) => dataset.source).join(" | ")],
    ["dataset_licenses", lab.datasets.map((dataset) => dataset.license).join(" | ")],
    ["citations", lab.citations.join(" | ")],
    ["model_assumptions", lab.assumptions.map((item) => item.en).join(" | ")],
    ["model_constraints", lab.constraints.map((item) => item.en).join(" | ")],
    ["safety_boundary", lab.safety.map((item) => item.en).join(" | ")],
  ];
}

function csvField(value: CsvCell): string {
  let text = value == null ? "" : String(value);
  // Preserve textual metadata when a spreadsheet would otherwise interpret it as a formula.
  if (typeof value === "string" && /^[\s\u0000]*[=+\-@]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(rows: readonly CsvRow[]): string {
  return `\ufeff${rows.map((row) => row.map(csvField).join(",")).join("\r\n")}\r\n`;
}

export function downloadCsv(
  filename: string,
  rows: readonly CsvRow[],
): void {
  const blob = new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" });
  const href = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.download = filename;
  anchor.style.display = "none";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(href), 1000);
}
