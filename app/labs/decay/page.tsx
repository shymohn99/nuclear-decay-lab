"use client";

import Link from "next/link";
import { Icon } from "../../components/LabTools";
import { normalizeNuclideSearch, searchCatalogue } from "../../lib/nuclide-search";
import SectionNav from "./SectionNav";
import { LabTitle, PhenomenaHeader, LabStateTools, ModelDisclosure, SafetyNote, usePhenomenaLanguage, useReducedMotion } from "../../components/PhenomenaShell";
import { createSeededRandom, downloadCsv, experimentProvenanceRows, readExperimentQuery, replaceExperimentQuery } from "../../lib/experiment";
import { planDecayEvents, theoreticalPopulation, type DecayEvent } from "../../lib/nuclear-models";
import { createParticleField, fieldColor, emissionColors, type Burst, type Particle } from "./particle-field";
import { getLab, type Language } from "../../lib/labs";
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  MAP_RADIONUCLIDES,
  type MapDecayCode,
} from "../../radionuclides";

type DecayMode = "alpha" | "beta" | "gamma";
type DecaySeries = "independent" | "uranium-238" | "thorium-232" | "uranium-235";
type SimulationMode = "single" | "chain";
type ChainRateMode = "physical" | "observation";
type CatalogView = "table" | "map";
type DetectorKey = "gm" | "scintillator" | "semiconductor";
type ShieldKey = "none" | "paper" | "aluminum" | "lead";

type Nuclide = {
  massNumber: number;
  protonNumber: number;
  element: string;
};

type IsotopePreset = {
  key: string;
  series: DecaySeries;
  parent: string;
  daughter: string;
  parentNuclide: Nuclide;
  daughterNuclide: Nuclide;
  equation: string;
  emissionSymbol: string;
  halfLife: number;
  unit: string;
  mode: DecayMode;
  modeLabel: string;
  emission: string;
  parentRgb: string;
  daughterRgb: string;
};

type HistoryPoint = {
  t: number;
  remaining: number;
};

type ChartScale = "linear" | "log";

type DecaySavedState = Readonly<{
  presetKey: string;
  seriesKey: DecaySeries;
  simulationMode: SimulationMode;
  chainRateMode: ChainRateMode;
  atomCount: number;
  speed: number;
  chartScale: ChartScale;
  detectorKey: DetectorKey;
  shieldKey: ShieldKey;
  detectorDistance: number;
  shieldThickness: number;
  measurementSeconds: number;
  resetSeed: number;
}>;

type ChainStage = {
  key: string;
  name: string;
  nuclide: Nuclide;
  halfLifeLabel: string;
  halfLifeSeconds?: number;
  mode?: DecayMode;
  truncated?: boolean;
};

type MapViewport = {
  x: number;
  y: number;
  width: number;
  height: number;
};

const DECAY_LAB_STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "Phenomena Decay Lab",
  url: "https://shymohn99.github.io/nuclear-decay-lab/labs/decay/",
  description:
    "Explore radioactive decay, major decay chains, nuclide relationships, and detector response in an interactive Monte Carlo laboratory.",
  applicationCategory: "EducationalApplication",
  operatingSystem: "Any",
  isAccessibleForFree: true,
  image: "https://shymohn99.github.io/nuclear-decay-lab/og-phenomena.png",
  inLanguage: ["ja", "en"],
  creator: {
    "@type": "Person",
    name: "Shymohn",
    url: "https://shymohn99.github.io/portfolio/",
    sameAs: [
      "https://github.com/shymohn99",
      "https://x.com/Shymohn",
    ],
  },
};

const decayLab = getLab("decay");

const SUPERSCRIPT_DIGITS = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const SUBSCRIPT_DIGITS = "₀₁₂₃₄₅₆₇₈₉";

function scriptNumber(value: number, digits: string) {
  return String(value)
    .split("")
    .map((digit) => digits[Number(digit)])
    .join("");
}

function formatNuclideText(nuclide: Nuclide) {
  return `${scriptNumber(nuclide.massNumber, SUPERSCRIPT_DIGITS)}${scriptNumber(
    nuclide.protonNumber,
    SUBSCRIPT_DIGITS,
  )}${nuclide.element}`;
}

function createPreset(
  preset: Omit<IsotopePreset, "equation" | "emissionSymbol" | "modeLabel" | "emission"> & {
    modeLabel?: string;
    emission?: string;
    emissionSymbol?: string;
  },
): IsotopePreset {
  const defaults =
    preset.mode === "alpha"
      ? {
          modeLabel: "α壊変",
          emission: "ヘリウム原子核",
          emissionSymbol: "⁴₂He",
        }
      : preset.mode === "beta"
        ? {
            modeLabel: "β⁻壊変",
            emission: "電子・反電子ニュートリノ",
            emissionSymbol: "e⁻ + ν̄ₑ",
          }
        : {
            modeLabel: "γ放出",
            emission: "γ線",
            emissionSymbol: "γ",
          };
  const emissionSymbol = preset.emissionSymbol ?? defaults.emissionSymbol;

  return {
    ...preset,
    modeLabel: preset.modeLabel ?? defaults.modeLabel,
    emission: preset.emission ?? defaults.emission,
    emissionSymbol,
    equation: `${formatNuclideText(preset.parentNuclide)} → ${formatNuclideText(
      preset.daughterNuclide,
    )} + ${emissionSymbol}`,
  };
}

const SERIES_OPTIONS: Array<{
  key: DecaySeries;
  label: string;
  labelEn: string;
  caption: string;
  captionEn: string;
}> = [
  {
    key: "independent",
    label: "単独核種",
    labelEn: "Independent",
    caption: "代表的な人工・天然核種",
    captionEn: "Featured nuclides",
  },
  {
    key: "uranium-238",
    label: "U-238系列",
    labelEn: "U-238 series",
    caption: "ウラン系列",
    captionEn: "Uranium series",
  },
  {
    key: "thorium-232",
    label: "Th-232系列",
    labelEn: "Th-232 series",
    caption: "トリウム系列",
    captionEn: "Thorium series",
  },
  {
    key: "uranium-235",
    label: "U-235系列",
    labelEn: "U-235 series",
    caption: "アクチニウム系列",
    captionEn: "Actinium series",
  },
];

const CHAIN_STAGE_COLORS = [
  "#629dff",
  "#ff9c49",
  "#edda76",
  "#a0d970",
  "#4ed0a6",
  "#4ed1f1",
  "#bc95ff",
  "#fa84bc",
];

const DETECTORS: Record<
  DetectorKey,
  {
    name: string;
    nameEn: string;
    shortName: string;
    description: string;
    descriptionEn: string;
    background: number;
    efficiency: Record<DecayMode, number>;
  }
> = {
  gm: {
    name: "GM計数管",
    nameEn: "Geiger-Müller counter",
    shortName: "GM",
    description: "壊変の回数を軽快なパルスとして数えます。",
    descriptionEn: "Counts radiation events as distinct electrical pulses.",
    background: 0.35,
    efficiency: { alpha: 0.32, beta: 0.72, gamma: 0.11 },
  },
  scintillator: {
    name: "シンチレーション検出器",
    nameEn: "Scintillation detector",
    shortName: "SCINT",
    description: "放射線を微かな光へ変換し、高感度で観測します。",
    descriptionEn: "Converts radiation into faint light for sensitive detection.",
    background: 0.18,
    efficiency: { alpha: 0.58, beta: 0.84, gamma: 0.76 },
  },
  semiconductor: {
    name: "半導体検出器",
    nameEn: "Semiconductor detector",
    shortName: "HPGe",
    description: "高い分解能で放射線の信号を読み分けます。",
    descriptionEn: "Separates radiation signals with high energy resolution.",
    background: 0.08,
    efficiency: { alpha: 0.9, beta: 0.88, gamma: 0.93 },
  },
};

const SHIELDS: Record<
  ShieldKey,
  {
    name: string;
    nameEn: string;
    symbol: string;
    coefficient: Record<DecayMode, number>;
  }
> = {
  none: {
    name: "遮蔽なし",
    nameEn: "No shielding",
    symbol: "—",
    coefficient: { alpha: 0, beta: 0, gamma: 0 },
  },
  paper: {
    name: "紙",
    nameEn: "Paper",
    symbol: "P",
    coefficient: { alpha: 3.2, beta: 0.07, gamma: 0.002 },
  },
  aluminum: {
    name: "アルミニウム",
    nameEn: "Aluminum",
    symbol: "Al",
    coefficient: { alpha: 5.8, beta: 0.24, gamma: 0.018 },
  },
  lead: {
    name: "鉛",
    nameEn: "Lead",
    symbol: "Pb",
    coefficient: { alpha: 8.5, beta: 0.48, gamma: 0.18 },
  },
};


const ELEMENT_NAMES_EN: Record<string, string> = {
  Ac: "Actinium",
  C: "Carbon",
  Co: "Cobalt",
  I: "Iodine",
  N: "Nitrogen",
  Ni: "Nickel",
  Pa: "Protactinium",
  Pb: "Lead",
  Po: "Polonium",
  Ra: "Radium",
  Rn: "Radon",
  Th: "Thorium",
  U: "Uranium",
  Xe: "Xenon",
};

const UNIT_LABELS_EN: Record<string, string> = {
  秒: "s",
  分: "min",
  時間: "h",
  日: "d",
  年: "y",
};

const EMISSION_LABELS_EN: Record<string, string> = {
  "ヘリウム原子核": "helium nucleus",
  "電子・反電子ニュートリノ": "electron + electron antineutrino",
  "電子・反電子ニュートリノ・γ線": "electron + electron antineutrino + γ ray",
  "陽電子・ニュートリノ、または特性X線": "positron + neutrino, or characteristic X-ray",
  "ニュートリノ・特性X線": "neutrino + characteristic X-ray",
  "γ線": "γ ray",
};

function localize(language: Language, japanese: string, english: string) {
  return language === "ja" ? japanese : english;
}

function localizeUnit(unit: string, language: Language) {
  return language === "ja" ? unit : (UNIT_LABELS_EN[unit] ?? unit);
}

function localizeNuclideName(
  japaneseName: string,
  nuclide: Nuclide,
  language: Language,
) {
  if (language === "ja") return japaneseName;
  const symbol = nuclide.element.replace("ᵐ", "");
  const elementName = ELEMENT_NAMES_EN[symbol] ?? symbol;
  const metastable = nuclide.element.includes("ᵐ") ? "m" : "";
  return `${elementName}-${nuclide.massNumber}${metastable}`;
}

function localizeModeLabel(label: string, language: Language) {
  if (language === "ja") return label;
  return label
    .replace("β⁺壊変 / 電子捕獲", "β⁺ decay / electron capture")
    .replace("核異性体転移", "isomeric transition")
    .replace("電子捕獲", "electron capture")
    .replace("β⁻壊変", "β⁻ decay")
    .replace("α壊変", "α decay")
    .replace("γ放出", "γ emission")
    .replaceAll("（", " (")
    .replaceAll("）", ")");
}

function localizeEmission(emission: string, language: Language) {
  return language === "ja" ? emission : (EMISSION_LABELS_EN[emission] ?? emission);
}

// NNDC NuDat ground-state export (3,149 known nuclides), compressed as
// contiguous neutron-number ranges for each proton number.
const KNOWN_NUCLIDE_RANGES: Array<[number, number, number]> = [
  [1, 0, 6], [2, 1, 8], [3, 1, 8], [3, 10, 10], [4, 2, 12],
  [5, 2, 12], [5, 14, 16], [6, 2, 14], [6, 16, 16], [7, 3, 17],
  [8, 3, 18], [8, 20, 20], [9, 5, 21], [10, 5, 23], [11, 7, 24],
  [12, 6, 26], [13, 8, 28], [14, 8, 29], [15, 10, 30],
  [16, 10, 30], [17, 12, 30], [18, 12, 32], [19, 12, 12],
  [19, 16, 35], [20, 15, 36], [21, 19, 37], [22, 17, 39],
  [23, 20, 41], [24, 18, 42], [25, 19, 19], [25, 21, 45],
  [26, 19, 48], [27, 23, 50], [28, 20, 52], [29, 24, 53],
  [30, 24, 54], [31, 28, 56], [32, 27, 56], [33, 30, 55],
  [34, 29, 57], [35, 33, 59], [36, 31, 64], [37, 35, 66],
  [38, 35, 68], [39, 37, 70], [40, 39, 72], [41, 40, 74],
  [42, 41, 76], [43, 42, 78], [44, 44, 80], [45, 44, 82],
  [46, 45, 83], [47, 46, 85], [48, 47, 86], [49, 48, 88],
  [50, 49, 89], [51, 53, 91], [52, 52, 92], [53, 55, 93],
  [54, 54, 94], [55, 57, 96], [56, 58, 98], [57, 60, 60],
  [57, 63, 99], [58, 63, 63], [58, 65, 100], [59, 62, 62],
  [59, 65, 101], [60, 65, 65], [60, 67, 67], [60, 69, 102],
  [61, 67, 104], [62, 67, 67], [62, 69, 106], [63, 67, 68],
  [63, 71, 107], [64, 71, 71], [64, 73, 108], [65, 70, 70],
  [65, 74, 107], [66, 73, 73], [66, 75, 107], [67, 73, 75],
  [67, 77, 108], [68, 77, 107], [69, 75, 108], [70, 79, 79],
  [70, 81, 110], [71, 79, 113], [72, 81, 114], [73, 82, 115],
  [73, 117, 117], [73, 119, 119], [74, 83, 116], [75, 84, 117],
  [75, 119, 121], [76, 85, 124], [77, 88, 125], [78, 87, 126],
  [79, 91, 127], [80, 90, 131], [81, 95, 135], [82, 96, 136],
  [83, 101, 137], [84, 102, 135], [84, 137, 138], [85, 106, 139],
  [86, 107, 143], [87, 110, 146], [88, 113, 146], [89, 116, 147],
  [90, 118, 148], [91, 120, 148], [92, 123, 127], [92, 129, 148],
  [92, 150, 150], [93, 126, 127], [93, 129, 151], [94, 134, 153],
  [95, 128, 128], [95, 134, 135], [95, 137, 152], [96, 137, 140],
  [96, 142, 155], [97, 136, 137], [97, 139, 139], [97, 141, 141],
  [97, 143, 156], [98, 139, 158], [99, 141, 158], [100, 141, 159],
  [101, 143, 159], [102, 147, 158], [102, 160, 160],
  [103, 148, 159], [103, 161, 161], [103, 163, 163],
  [104, 149, 159], [104, 161, 161], [104, 163, 163],
  [105, 150, 158], [105, 161, 163], [105, 165, 165],
  [106, 152, 161], [106, 163, 163], [106, 165, 165],
  [107, 153, 155], [107, 157, 160], [107, 163, 165],
  [107, 167, 167], [107, 171, 171], [108, 155, 162],
  [108, 165, 165], [108, 167, 167], [108, 169, 169],
  [109, 157, 157], [109, 159, 159], [109, 161, 161],
  [109, 165, 169], [110, 157, 157], [110, 159, 161],
  [110, 163, 163], [110, 167, 167], [110, 169, 172],
  [111, 161, 161], [111, 163, 163], [111, 167, 171],
  [112, 165, 165], [112, 169, 174], [113, 165, 165],
  [113, 169, 173], [113, 177, 177], [114, 170, 176],
  [115, 172, 175], [116, 174, 177], [117, 176, 177], [118, 176, 176],
];

const KNOWN_NUCLIDES = KNOWN_NUCLIDE_RANGES.flatMap(
  ([protons, neutronStart, neutronEnd]) =>
    Array.from({ length: neutronEnd - neutronStart + 1 }, (_, offset) => ({
      protons,
      neutrons: neutronStart + offset,
    })),
);
const NUCLIDE_MAP_CELL = 8;
const NUCLIDE_MAP_PADDING = 24;
const NUCLIDE_MAP_MAX_PROTONS = 118;
const NUCLIDE_MAP_MAX_NEUTRONS = 177;
const NUCLIDE_MAP_WORLD = {
  width:
    NUCLIDE_MAP_PADDING * 2 +
    (NUCLIDE_MAP_MAX_NEUTRONS + 1) * NUCLIDE_MAP_CELL,
  height:
    NUCLIDE_MAP_PADDING * 2 +
    (NUCLIDE_MAP_MAX_PROTONS + 1) * NUCLIDE_MAP_CELL,
};
const NUCLIDE_MAP_DEFAULT_VIEW: MapViewport = {
  x: 0,
  y: 0,
  width: NUCLIDE_MAP_WORLD.width,
  height: NUCLIDE_MAP_WORLD.height,
};
const MAGIC_NUMBERS = [2, 8, 20, 28, 50, 82, 126];

function getNuclideMapPosition(neutrons: number, protons: number) {
  return {
    x: NUCLIDE_MAP_PADDING + neutrons * NUCLIDE_MAP_CELL,
    y:
      NUCLIDE_MAP_PADDING +
      (NUCLIDE_MAP_MAX_PROTONS - protons) * NUCLIDE_MAP_CELL,
  };
}

const KNOWN_NUCLIDE_PATH = KNOWN_NUCLIDES.map(({ protons, neutrons }) => {
  const { x, y } = getNuclideMapPosition(neutrons, protons);
  return `M${x} ${y}h7.25v7.25h-7.25Z`;
}).join("");

const CORE_PRESETS: IsotopePreset[] = [
  createPreset({
    key: "iodine-131",
    series: "independent",
    parent: "ヨウ素131",
    daughter: "キセノン131",
    parentNuclide: { massNumber: 131, protonNumber: 53, element: "I" },
    daughterNuclide: { massNumber: 131, protonNumber: 54, element: "Xe" },
    halfLife: 8.02,
    unit: "日",
    mode: "beta",
    parentRgb: "221, 80, 78",
    daughterRgb: "49, 163, 177",
  }),
  createPreset({
    key: "carbon-14",
    series: "independent",
    parent: "炭素14",
    daughter: "窒素14",
    parentNuclide: { massNumber: 14, protonNumber: 6, element: "C" },
    daughterNuclide: { massNumber: 14, protonNumber: 7, element: "N" },
    halfLife: 5730,
    unit: "年",
    mode: "beta",
    parentRgb: "205, 120, 38",
    daughterRgb: "39, 145, 102",
  }),
  createPreset({
    key: "cobalt-60",
    series: "independent",
    parent: "コバルト60",
    daughter: "ニッケル60",
    parentNuclide: { massNumber: 60, protonNumber: 27, element: "Co" },
    daughterNuclide: { massNumber: 60, protonNumber: 28, element: "Ni" },
    halfLife: 5.27,
    unit: "年",
    mode: "gamma",
    modeLabel: "β⁻壊変 + γ放出",
    emission: "電子・反電子ニュートリノ・γ線",
    emissionSymbol: "e⁻ + ν̄ₑ + γ",
    parentRgb: "132, 85, 183",
    daughterRgb: "43, 132, 185",
  }),
  createPreset({
    key: "uranium-238",
    series: "uranium-238",
    parent: "ウラン238",
    daughter: "トリウム234",
    parentNuclide: { massNumber: 238, protonNumber: 92, element: "U" },
    daughterNuclide: { massNumber: 234, protonNumber: 90, element: "Th" },
    halfLife: 4.468e9,
    unit: "年",
    mode: "alpha",
    parentRgb: "78, 103, 153",
    daughterRgb: "174, 108, 53",
  }),
  createPreset({
    key: "thorium-234",
    series: "uranium-238",
    parent: "トリウム234",
    daughter: "プロトアクチニウム234m",
    parentNuclide: { massNumber: 234, protonNumber: 90, element: "Th" },
    daughterNuclide: { massNumber: 234, protonNumber: 91, element: "Paᵐ" },
    halfLife: 24.1,
    unit: "日",
    mode: "beta",
    parentRgb: "78, 103, 153",
    daughterRgb: "174, 108, 53",
  }),
  createPreset({
    key: "uranium-234",
    series: "uranium-238",
    parent: "ウラン234",
    daughter: "トリウム230",
    parentNuclide: { massNumber: 234, protonNumber: 92, element: "U" },
    daughterNuclide: { massNumber: 230, protonNumber: 90, element: "Th" },
    halfLife: 245500,
    unit: "年",
    mode: "alpha",
    parentRgb: "78, 103, 153",
    daughterRgb: "174, 108, 53",
  }),
  createPreset({
    key: "radium-226",
    series: "uranium-238",
    parent: "ラジウム226",
    daughter: "ラドン222",
    parentNuclide: { massNumber: 226, protonNumber: 88, element: "Ra" },
    daughterNuclide: { massNumber: 222, protonNumber: 86, element: "Rn" },
    halfLife: 1600,
    unit: "年",
    mode: "alpha",
    parentRgb: "78, 103, 153",
    daughterRgb: "174, 108, 53",
  }),
  createPreset({
    key: "radon-222",
    series: "uranium-238",
    parent: "ラドン222",
    daughter: "ポロニウム218",
    parentNuclide: { massNumber: 222, protonNumber: 86, element: "Rn" },
    daughterNuclide: { massNumber: 218, protonNumber: 84, element: "Po" },
    halfLife: 3.8222,
    unit: "日",
    mode: "alpha",
    parentRgb: "78, 103, 153",
    daughterRgb: "174, 108, 53",
  }),
  createPreset({
    key: "polonium-210",
    series: "uranium-238",
    parent: "ポロニウム210",
    daughter: "鉛206",
    parentNuclide: { massNumber: 210, protonNumber: 84, element: "Po" },
    daughterNuclide: { massNumber: 206, protonNumber: 82, element: "Pb" },
    halfLife: 138.4,
    unit: "日",
    mode: "alpha",
    parentRgb: "194, 66, 60",
    daughterRgb: "38, 119, 173",
  }),
  createPreset({
    key: "thorium-232",
    series: "thorium-232",
    parent: "トリウム232",
    daughter: "ラジウム228",
    parentNuclide: { massNumber: 232, protonNumber: 90, element: "Th" },
    daughterNuclide: { massNumber: 228, protonNumber: 88, element: "Ra" },
    halfLife: 1.405e10,
    unit: "年",
    mode: "alpha",
    parentRgb: "94, 111, 75",
    daughterRgb: "177, 104, 72",
  }),
  createPreset({
    key: "radium-228",
    series: "thorium-232",
    parent: "ラジウム228",
    daughter: "アクチニウム228",
    parentNuclide: { massNumber: 228, protonNumber: 88, element: "Ra" },
    daughterNuclide: { massNumber: 228, protonNumber: 89, element: "Ac" },
    halfLife: 5.75,
    unit: "年",
    mode: "beta",
    parentRgb: "94, 111, 75",
    daughterRgb: "177, 104, 72",
  }),
  createPreset({
    key: "actinium-228",
    series: "thorium-232",
    parent: "アクチニウム228",
    daughter: "トリウム228",
    parentNuclide: { massNumber: 228, protonNumber: 89, element: "Ac" },
    daughterNuclide: { massNumber: 228, protonNumber: 90, element: "Th" },
    halfLife: 6.15,
    unit: "時間",
    mode: "beta",
    parentRgb: "94, 111, 75",
    daughterRgb: "177, 104, 72",
  }),
  createPreset({
    key: "thorium-228",
    series: "thorium-232",
    parent: "トリウム228",
    daughter: "ラジウム224",
    parentNuclide: { massNumber: 228, protonNumber: 90, element: "Th" },
    daughterNuclide: { massNumber: 224, protonNumber: 88, element: "Ra" },
    halfLife: 1.9125,
    unit: "年",
    mode: "alpha",
    parentRgb: "94, 111, 75",
    daughterRgb: "177, 104, 72",
  }),
  createPreset({
    key: "radium-224",
    series: "thorium-232",
    parent: "ラジウム224",
    daughter: "ラドン220",
    parentNuclide: { massNumber: 224, protonNumber: 88, element: "Ra" },
    daughterNuclide: { massNumber: 220, protonNumber: 86, element: "Rn" },
    halfLife: 3.66,
    unit: "日",
    mode: "alpha",
    parentRgb: "94, 111, 75",
    daughterRgb: "177, 104, 72",
  }),
  createPreset({
    key: "radon-220",
    series: "thorium-232",
    parent: "ラドン220",
    daughter: "ポロニウム216",
    parentNuclide: { massNumber: 220, protonNumber: 86, element: "Rn" },
    daughterNuclide: { massNumber: 216, protonNumber: 84, element: "Po" },
    halfLife: 55.6,
    unit: "秒",
    mode: "alpha",
    parentRgb: "94, 111, 75",
    daughterRgb: "177, 104, 72",
  }),
  createPreset({
    key: "uranium-235",
    series: "uranium-235",
    parent: "ウラン235",
    daughter: "トリウム231",
    parentNuclide: { massNumber: 235, protonNumber: 92, element: "U" },
    daughterNuclide: { massNumber: 231, protonNumber: 90, element: "Th" },
    halfLife: 7.038e8,
    unit: "年",
    mode: "alpha",
    parentRgb: "117, 82, 135",
    daughterRgb: "184, 112, 49",
  }),
  createPreset({
    key: "thorium-231",
    series: "uranium-235",
    parent: "トリウム231",
    daughter: "プロトアクチニウム231",
    parentNuclide: { massNumber: 231, protonNumber: 90, element: "Th" },
    daughterNuclide: { massNumber: 231, protonNumber: 91, element: "Pa" },
    halfLife: 25.52,
    unit: "時間",
    mode: "beta",
    parentRgb: "117, 82, 135",
    daughterRgb: "184, 112, 49",
  }),
  createPreset({
    key: "protactinium-231",
    series: "uranium-235",
    parent: "プロトアクチニウム231",
    daughter: "アクチニウム227",
    parentNuclide: { massNumber: 231, protonNumber: 91, element: "Pa" },
    daughterNuclide: { massNumber: 227, protonNumber: 89, element: "Ac" },
    halfLife: 32760,
    unit: "年",
    mode: "alpha",
    parentRgb: "117, 82, 135",
    daughterRgb: "184, 112, 49",
  }),
  createPreset({
    key: "actinium-227",
    series: "uranium-235",
    parent: "アクチニウム227",
    daughter: "トリウム227",
    parentNuclide: { massNumber: 227, protonNumber: 89, element: "Ac" },
    daughterNuclide: { massNumber: 227, protonNumber: 90, element: "Th" },
    halfLife: 21.772,
    unit: "年",
    mode: "beta",
    modeLabel: "β⁻壊変（98.62%）",
    parentRgb: "117, 82, 135",
    daughterRgb: "184, 112, 49",
  }),
  createPreset({
    key: "thorium-227",
    series: "uranium-235",
    parent: "トリウム227",
    daughter: "ラジウム223",
    parentNuclide: { massNumber: 227, protonNumber: 90, element: "Th" },
    daughterNuclide: { massNumber: 223, protonNumber: 88, element: "Ra" },
    halfLife: 18.68,
    unit: "日",
    mode: "alpha",
    parentRgb: "117, 82, 135",
    daughterRgb: "184, 112, 49",
  }),
  createPreset({
    key: "radium-223",
    series: "uranium-235",
    parent: "ラジウム223",
    daughter: "ラドン219",
    parentNuclide: { massNumber: 223, protonNumber: 88, element: "Ra" },
    daughterNuclide: { massNumber: 219, protonNumber: 86, element: "Rn" },
    halfLife: 11.4366,
    unit: "日",
    mode: "alpha",
    parentRgb: "117, 82, 135",
    daughterRgb: "184, 112, 49",
  }),
  createPreset({
    key: "radon-219",
    series: "uranium-235",
    parent: "ラドン219",
    daughter: "ポロニウム215",
    parentNuclide: { massNumber: 219, protonNumber: 86, element: "Rn" },
    daughterNuclide: { massNumber: 215, protonNumber: 84, element: "Po" },
    halfLife: 3.96,
    unit: "秒",
    mode: "alpha",
    parentRgb: "117, 82, 135",
    daughterRgb: "184, 112, 49",
  }),
];

const FEATURED_INDEPENDENT_KEYS = new Set([
  "iodine-131",
  "carbon-14",
  "cobalt-60",
]);

const MAP_DECAY_CONFIG: Record<
  MapDecayCode,
  {
    mode: DecayMode;
    label: string;
    emission: string;
    emissionSymbol: string;
    parentRgb: string;
    daughterRgb: string;
  }
> = {
  alpha: {
    mode: "alpha",
    label: "α壊変",
    emission: "ヘリウム原子核",
    emissionSymbol: "⁴₂He",
    parentRgb: "194, 66, 60",
    daughterRgb: "38, 119, 173",
  },
  "beta-minus": {
    mode: "beta",
    label: "β⁻壊変",
    emission: "電子・反電子ニュートリノ",
    emissionSymbol: "e⁻ + ν̄ₑ",
    parentRgb: "49, 151, 170",
    daughterRgb: "56, 137, 92",
  },
  "beta-plus-ec": {
    mode: "beta",
    label: "β⁺壊変 / 電子捕獲",
    emission: "陽電子・ニュートリノ、または特性X線",
    emissionSymbol: "e⁺ + νₑ / EC",
    parentRgb: "196, 111, 47",
    daughterRgb: "74, 133, 157",
  },
  "electron-capture": {
    mode: "beta",
    label: "電子捕獲",
    emission: "ニュートリノ・特性X線",
    emissionSymbol: "νₑ + X",
    parentRgb: "177, 126, 48",
    daughterRgb: "72, 135, 143",
  },
  "isomeric-transition": {
    mode: "gamma",
    label: "核異性体転移",
    emission: "γ線",
    emissionSymbol: "γ",
    parentRgb: "132, 85, 183",
    daughterRgb: "67, 125, 174",
  },
};

const CORE_MAP_POSITIONS = new Set(
  CORE_PRESETS.map(
    (item) =>
      `${item.parentNuclide.protonNumber}:${item.parentNuclide.massNumber}`,
  ),
);

const MAP_ONLY_PRESETS: IsotopePreset[] = MAP_RADIONUCLIDES.filter(
  ([, massNumber, protonNumber]) =>
    !CORE_MAP_POSITIONS.has(`${protonNumber}:${massNumber}`),
).map(
  ([
    parentSymbol,
    parentMass,
    parentProtons,
    daughterSymbol,
    daughterMass,
    daughterProtons,
    daughterMetastable,
    halfLife,
    unit,
    decayCode,
    branchingFraction,
  ]) => {
    const config = MAP_DECAY_CONFIG[decayCode];
    const branchLabel =
      branchingFraction < 0.9995
        ? `（${formatNumber(branchingFraction * 100)}%）`
        : "";
    const daughterSuffix = daughterMetastable ? "m" : "";

    return createPreset({
      key: `map-${parentSymbol.toLowerCase()}-${parentMass}`,
      series: "independent",
      parent: `${parentSymbol}-${parentMass}`,
      daughter: `${daughterSymbol}-${daughterMass}${daughterSuffix}`,
      parentNuclide: {
        massNumber: parentMass,
        protonNumber: parentProtons,
        element: parentSymbol,
      },
      daughterNuclide: {
        massNumber: daughterMass,
        protonNumber: daughterProtons,
        element: `${daughterSymbol}${daughterMetastable ? "ᵐ" : ""}`,
      },
      halfLife,
      unit,
      mode: config.mode,
      modeLabel: `${config.label}${branchLabel}`,
      emission: config.emission,
      emissionSymbol: config.emissionSymbol,
      parentRgb: config.parentRgb,
      daughterRgb: config.daughterRgb,
    });
  },
);

const PRESETS: IsotopePreset[] = [
  ...CORE_PRESETS,
  ...MAP_ONLY_PRESETS,
];

function nuclideIdentity(nuclide: Nuclide) {
  return `${nuclide.element}-${nuclide.massNumber}-${nuclide.protonNumber}`;
}

const PRESET_BY_PARENT = new Map(
  PRESETS.map((item) => [nuclideIdentity(item.parentNuclide), item]),
);

const PRESETS_BY_DAUGHTER = new Map<string, IsotopePreset[]>();
for (const item of PRESETS) {
  const key = nuclideIdentity(item.daughterNuclide);
  const parents = PRESETS_BY_DAUGHTER.get(key) ?? [];
  parents.push(item);
  PRESETS_BY_DAUGHTER.set(key, parents);
}

const SECONDS_PER_UNIT: Record<string, number> = {
  秒: 1,
  分: 60,
  時間: 60 * 60,
  日: 24 * 60 * 60,
  年: 365.25 * 24 * 60 * 60,
};

function getChainStages(series: DecaySeries, language: Language): ChainStage[] {
  if (series === "independent") return [];

  const presets = PRESETS.filter((item) => item.series === series);
  const stages: ChainStage[] = presets.map((item) => ({
    key: item.key,
    name: localizeNuclideName(item.parent, item.parentNuclide, language),
    nuclide: item.parentNuclide,
    halfLifeLabel: `${formatNumber(item.halfLife, language)} ${localizeUnit(item.unit, language)}`,
    halfLifeSeconds:
      item.halfLife * (SECONDS_PER_UNIT[item.unit] ?? 1),
    mode: item.mode,
  }));
  const terminal = presets.at(-1);

  if (terminal) {
    stages.push({
      key: `${terminal.key}-display-limit`,
      name: localizeNuclideName(
        terminal.daughter,
        terminal.daughterNuclide,
        language,
      ),
      nuclide: terminal.daughterNuclide,
      halfLifeLabel: localize(language, "表示上の終点（壊変は続く）", "Display limit — decay continues"),
      truncated: true,
    });
  }

  return stages;
}

function getChainStageColor(index: number, total: number) {
  if (index === total - 1) return "#d8d4c9";
  return CHAIN_STAGE_COLORS[index % CHAIN_STAGE_COLORS.length];
}

function handleChainTrackKeyDown(
  event: ReactKeyboardEvent<HTMLDivElement>,
) {
  const track = event.currentTarget;
  const step = Math.max(120, Math.round(track.clientWidth * 0.72));

  if (event.key === "ArrowLeft") {
    event.preventDefault();
    track.scrollBy({ left: -step, behavior: "auto" });
  } else if (event.key === "ArrowRight") {
    event.preventDefault();
    track.scrollBy({ left: step, behavior: "auto" });
  } else if (event.key === "Home") {
    event.preventDefault();
    track.scrollTo({ left: 0, behavior: "auto" });
  } else if (event.key === "End") {
    event.preventDefault();
    track.scrollTo({ left: track.scrollWidth, behavior: "auto" });
  }
}

const SIMULATED_HALF_LIVES_PER_SECOND = 0.18;
const VISUAL_UPDATE_INTERVAL_MS = 140;
const MIN_ATOM_COUNT = 20;
const MAX_ATOM_COUNT = 500;
const MAX_RESET_SEED = 2_147_483_647;

const DEFAULT_DECAY_STATE: DecaySavedState = {
  presetKey: PRESETS[0].key,
  seriesKey: "independent",
  simulationMode: "single",
  chainRateMode: "physical",
  atomCount: 160,
  speed: 1,
  chartScale: "linear",
  detectorKey: "scintillator",
  shieldKey: "none",
  detectorDistance: 25,
  shieldThickness: 2,
  measurementSeconds: 10,
  resetSeed: 131,
};
const ATOM_COUNT_STEP = 1;

function makeParticles(count: number): Particle[] {
  return Array.from({ length: count }, (_, id) => ({ id, phase: "parent", chainStage: 0 }));
}

function formatNumber(value: number, language: Language = "ja") {
  if (value > 0 && value < .01) return value.toExponential(2);
  return new Intl.NumberFormat(language === "ja" ? "ja-JP" : "en-US", {
    maximumFractionDigits: value < 10 ? 2 : 1,
  }).format(value);
}

function formatSpeedMultiplier(value: number) {
  if (value >= 0.01 && value < 10000) {
    return `${formatNumber(value)}×`;
  }

  const exponent = Math.floor(Math.log10(value));
  const coefficient = value / 10 ** exponent;
  const exponentLabel = `${exponent < 0 ? "⁻" : ""}${scriptNumber(
    Math.abs(exponent),
    SUPERSCRIPT_DIGITS,
  )}`;
  return `${formatNumber(coefficient)}×10${exponentLabel}`;
}

function formatElapsed(
  halfLives: number,
  preset: IsotopePreset,
  language: Language = "ja",
) {
  const value = halfLives * preset.halfLife;
  const unit = localizeUnit(preset.unit, language);
  if (value === 0) return `0 ${unit}`;
  if (value < 0.01) return `${value.toExponential(2)} ${unit}`;
  return `${formatNumber(value, language)} ${unit}`;
}

function formatSimulationRate(
  preset: IsotopePreset,
  speed: number,
  language: Language = "ja",
) {
  const simulatedSeconds =
    preset.halfLife *
    (SECONDS_PER_UNIT[preset.unit] ?? 1) *
    SIMULATED_HALF_LIVES_PER_SECOND *
    speed;
  const simulatedYears = simulatedSeconds / SECONDS_PER_UNIT.年;

  if (language === "en") {
    if (simulatedSeconds < 60) return `${formatNumber(simulatedSeconds, language)} s`;
    if (simulatedSeconds < SECONDS_PER_UNIT.時間) {
      return `${formatNumber(simulatedSeconds / SECONDS_PER_UNIT.分, language)} min`;
    }
    if (simulatedSeconds < SECONDS_PER_UNIT.日) {
      return `${formatNumber(simulatedSeconds / SECONDS_PER_UNIT.時間, language)} h`;
    }
    if (simulatedSeconds < SECONDS_PER_UNIT.年) {
      return `${formatNumber(simulatedSeconds / SECONDS_PER_UNIT.日, language)} d`;
    }
    if (simulatedYears < 1000) return `${formatNumber(simulatedYears, language)} y`;
    if (simulatedYears < 1e6) {
      return `${formatNumber(simulatedYears / 1e3, language)} kyr`;
    }
    if (simulatedYears < 1e9) {
      return `${formatNumber(simulatedYears / 1e6, language)} Myr`;
    }
    return `${formatNumber(simulatedYears / 1e9, language)} Gyr`;
  }

  if (simulatedSeconds < 60) return `${formatNumber(simulatedSeconds)}秒`;
  if (simulatedSeconds < SECONDS_PER_UNIT.時間) {
    return `${formatNumber(simulatedSeconds / SECONDS_PER_UNIT.分)}分`;
  }
  if (simulatedSeconds < SECONDS_PER_UNIT.日) {
    return `${formatNumber(simulatedSeconds / SECONDS_PER_UNIT.時間)}時間`;
  }
  if (simulatedSeconds < SECONDS_PER_UNIT.年) {
    return `${formatNumber(simulatedSeconds / SECONDS_PER_UNIT.日)}日`;
  }
  if (simulatedYears < 10000) return `${formatNumber(simulatedYears)}年`;
  if (simulatedYears < 1e8) {
    return `${formatNumber(simulatedYears / 10000)}万年`;
  }
  return `${formatNumber(simulatedYears / 1e8)}億年`;
}

function formatHalfLives(value: number) {
  return value > 0 && value < .01 ? value.toExponential(2) : value.toFixed(2);
}

function NuclideSymbol({
  nuclide,
  className = "",
  language = "ja",
}: {
  nuclide: Nuclide;
  className?: string;
  language?: Language;
}) {
  return (
    <span
      className={`nuclide-symbol ${className}`.trim()}
      aria-label={localize(
        language,
        `${nuclide.element}、質量数${nuclide.massNumber}、陽子数${nuclide.protonNumber}`,
        `${nuclide.element}, mass number ${nuclide.massNumber}, proton number ${nuclide.protonNumber}`,
      )}
    >
      <span className="nuclide-indexes" aria-hidden="true">
        <sup>{nuclide.massNumber}</sup>
        <sub>{nuclide.protonNumber}</sub>
      </span>
      <span className="nuclide-element" aria-hidden="true">{nuclide.element}</span>
    </span>
  );
}

const NuclideMapExplorer = memo(function NuclideMapExplorer({
  preset,
  presetKey,
  onSelectPreset,
  language,
}: {
  preset: IsotopePreset;
  presetKey: string;
  onSelectPreset: (preset: IsotopePreset) => void;
  language: Language;
}) {
  const t = (japanese: string, english: string) =>
    localize(language, japanese, english);
  const locale = language === "ja" ? "ja-JP" : "en-US";
  const svgRef = useRef<SVGSVGElement | null>(null);
  const zoomOutputRef = useRef<HTMLOutputElement | null>(null);
  const viewportRef = useRef<MapViewport>({ ...NUCLIDE_MAP_DEFAULT_VIEW });
  const dragRef = useRef<{
    pointerId: number;
    clientX: number;
    clientY: number;
    viewport: MapViewport;
  } | null>(null);

  const applyViewport = useCallback((next: MapViewport) => {
    const width = Math.max(260, Math.min(NUCLIDE_MAP_WORLD.width, next.width));
    const height =
      width * (NUCLIDE_MAP_WORLD.height / NUCLIDE_MAP_WORLD.width);
    const x = Math.max(
      0,
      Math.min(NUCLIDE_MAP_WORLD.width - width, next.x),
    );
    const y = Math.max(
      0,
      Math.min(NUCLIDE_MAP_WORLD.height - height, next.y),
    );
    const viewport = { x, y, width, height };
    viewportRef.current = viewport;
    svgRef.current?.setAttribute(
      "viewBox",
      `${viewport.x} ${viewport.y} ${viewport.width} ${viewport.height}`,
    );
    if (zoomOutputRef.current) {
      zoomOutputRef.current.textContent = `${Math.round(
        (NUCLIDE_MAP_WORLD.width / viewport.width) * 100,
      )}%`;
    }
  }, []);

  const zoomMap = useCallback(
    (factor: number, focusX = 0.5, focusY = 0.5) => {
      const viewport = viewportRef.current;
    const nextWidth = Math.max(260, Math.min(NUCLIDE_MAP_WORLD.width, viewport.width * factor));
      const nextHeight =
        nextWidth * (NUCLIDE_MAP_WORLD.height / NUCLIDE_MAP_WORLD.width);
      const worldFocusX = viewport.x + viewport.width * focusX;
      const worldFocusY = viewport.y + viewport.height * focusY;
      applyViewport({
        x: worldFocusX - nextWidth * focusX,
        y: worldFocusY - nextHeight * focusY,
        width: nextWidth,
        height: nextHeight,
      });
    },
    [applyViewport],
  );

  const resetMap = useCallback(() => {
    applyViewport({ ...NUCLIDE_MAP_DEFAULT_VIEW });
  }, [applyViewport]);

  useEffect(() => {
    const map = svgRef.current;
    if (!map) return;

    const handleWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      event.stopPropagation();
      const matrix = map.getScreenCTM();
      if (!matrix) return;
      const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
      const view = viewportRef.current;
      zoomMap(event.deltaY > 0 ? 1.16 : 1 / 1.16, (point.x - view.x) / view.width, (point.y - view.y) / view.height);
    };

    map.addEventListener("wheel", handleWheel, { passive: false });
    return () => map.removeEventListener("wheel", handleWheel);
  }, [zoomMap]);

  const handleMapPointerDown = (
    event: ReactPointerEvent<SVGSVGElement>,
  ) => {
    if (
      event.target instanceof Element &&
      event.target.closest(".nuclide-map-node")
    ) {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.classList.add("is-dragging");
    dragRef.current = {
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY,
      viewport: { ...viewportRef.current },
    };
  };

  const handleMapPointerMove = (
    event: ReactPointerEvent<SVGSVGElement>,
  ) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const rect = event.currentTarget.getBoundingClientRect();
    applyViewport({
      ...drag.viewport,
      x:
        drag.viewport.x -
        ((event.clientX - drag.clientX) / rect.width) * drag.viewport.width,
      y:
        drag.viewport.y -
        ((event.clientY - drag.clientY) / rect.height) * drag.viewport.height,
    });
  };

  const finishMapDrag = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    event.currentTarget.classList.remove("is-dragging");
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const handleMapKeyDown = (
    event: ReactKeyboardEvent<SVGSVGElement>,
  ) => {
    const viewport = viewportRef.current;
    const horizontalStep = viewport.width * 0.09;
    const verticalStep = viewport.height * 0.09;
    const next = { ...viewport };

    if (event.key === "ArrowLeft") next.x -= horizontalStep;
    else if (event.key === "ArrowRight") next.x += horizontalStep;
    else if (event.key === "ArrowUp") next.y -= verticalStep;
    else if (event.key === "ArrowDown") next.y += verticalStep;
    else if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      zoomMap(1 / 1.28);
      return;
    } else if (event.key === "-") {
      event.preventDefault();
      zoomMap(1.28);
      return;
    } else if (event.key === "0") {
      event.preventDefault();
      resetMap();
      return;
    } else {
      return;
    }

    event.preventDefault();
    applyViewport(next);
  };

  const moveSelection = (event: ReactKeyboardEvent<SVGGElement>, item: IsotopePreset) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelectPreset(item);
      return;
    }
    const sign = event.key === "ArrowLeft" || event.key === "ArrowDown" ? -1
      : event.key === "ArrowRight" || event.key === "ArrowUp" ? 1 : 0;
    if (!sign) return;
    event.preventDefault();
    event.stopPropagation();
    const next = PRESETS[PRESETS.indexOf(item) + sign];
    if (!next) return;
    onSelectPreset(next);
    const view = viewportRef.current;
    const { massNumber, protonNumber } = next.parentNuclide;
    const { x, y } = getNuclideMapPosition(massNumber - protonNumber, protonNumber);
    applyViewport({ ...view, x: x - view.width / 2, y: y - view.height / 2 });
    const sibling = sign > 0 ? event.currentTarget.nextElementSibling : event.currentTarget.previousElementSibling;
    if (sibling instanceof SVGGElement) sibling.focus({ preventScroll: true });
  };

  return (
    <div className="nuclide-map-wrap">
      <div className="nuclide-map-stage">
        <div className="nuclide-map-toolbar">
          <div className="nuclide-map-legend" aria-label={t("核種マップの凡例", "Nuclide map legend")}>
            <span><i className="known-swatch" />{t("既知核種", "Known nuclides")} {KNOWN_NUCLIDES.length.toLocaleString(locale)}</span>
            <span>
              <i className="implemented-swatch" />
              {t("選択可能", "Selectable")} {PRESETS.length.toLocaleString(locale)}
            </span>
          </div>
          <div className="nuclide-map-controls" role="group" aria-label={t("核種マップの表示操作", "Nuclide map controls")}>
            <button type="button" onClick={() => zoomMap(1 / 1.35)} aria-label={t("拡大", "Zoom in")}>＋</button>
            <output ref={zoomOutputRef} aria-live="polite">100%</output>
            <button type="button" onClick={() => zoomMap(1.35)} aria-label={t("縮小", "Zoom out")}>−</button>
            <button type="button" onClick={resetMap}>{t("全体", "Reset")}</button>
          </div>
        </div>
        <svg
          ref={svgRef}
          className="nuclide-map"
          viewBox={`0 0 ${NUCLIDE_MAP_WORLD.width} ${NUCLIDE_MAP_WORLD.height}`}
          tabIndex={0}
            role="group"
          aria-labelledby="nuclide-map-title nuclide-map-description"
          onPointerDown={handleMapPointerDown}
          onPointerMove={handleMapPointerMove}
          onPointerUp={finishMapDrag}
          onPointerCancel={finishMapDrag}
          onKeyDown={handleMapKeyDown}
        >
          <title id="nuclide-map-title">
            {t("既知核種と実装済み核種のマップ", "Map of known and selectable nuclides")}
          </title>
          <desc id="nuclide-map-description">
            {t(
              "横軸が中性子数、縦軸が陽子数です。ドラッグで移動、Ctrl＋ホイールで拡大縮小できます。色付きの核種はシミュレーター実装済みです。",
              "Neutron number is on the horizontal axis and proton number on the vertical axis. Drag to pan and use Ctrl + wheel to zoom. Colored nuclides are available in the simulator.",
            )}
          </desc>
          <rect
            className="nuclide-map-background"
            width={NUCLIDE_MAP_WORLD.width}
            height={NUCLIDE_MAP_WORLD.height}
          />
          <g className="nuclide-map-magic-lines" aria-hidden="true">
            {MAGIC_NUMBERS.map((value) => {
              const x = getNuclideMapPosition(value, 0).x;
              return value <= NUCLIDE_MAP_MAX_NEUTRONS ? (
                <line
                  key={`magic-n-${value}`}
                  x1={x}
                  x2={x}
                  y1={0}
                  y2={NUCLIDE_MAP_WORLD.height}
                />
              ) : null;
            })}
            {MAGIC_NUMBERS.map((value) => {
              const y = getNuclideMapPosition(0, value).y;
              return value <= NUCLIDE_MAP_MAX_PROTONS ? (
                <line
                  key={`magic-z-${value}`}
                  x1={0}
                  x2={NUCLIDE_MAP_WORLD.width}
                  y1={y}
                  y2={y}
                />
              ) : null;
            })}
          </g>
          <path
            className="nuclide-map-known-field"
            d={KNOWN_NUCLIDE_PATH}
            aria-hidden="true"
          />
          {PRESETS.map((item) => {
            const neutronNumber =
              item.parentNuclide.massNumber -
              item.parentNuclide.protonNumber;
            const { x, y } = getNuclideMapPosition(
              neutronNumber,
              item.parentNuclide.protonNumber,
            );
            return (
              <g
                className={`nuclide-map-node ${
                  presetKey === item.key ? "is-active" : ""
                }`}
                role="button"
                tabIndex={presetKey === item.key ? 0 : -1}
                aria-label={t(
                  `${item.parent}、中性子数${neutronNumber}、${item.modeLabel}、半減期${item.halfLife}${item.unit}`,
                  `${localizeNuclideName(item.parent, item.parentNuclide, language)}, neutron number ${neutronNumber}, ${localizeModeLabel(item.modeLabel, language)}, half-life ${item.halfLife} ${localizeUnit(item.unit, language)}`,
                )}
                onClick={() => onSelectPreset(item)}
                aria-pressed={presetKey === item.key}
                onKeyDown={event => moveSelection(event, item)}
                key={item.key}
              >
                <rect
                  x={x}
                  y={y}
                  width="7.25"
                  height="7.25"
                  fill={`rgb(${item.parentRgb})`}
                />
                <text className="nuclide-map-mass" x={x + 0.55} y={y + 2.5}>
                  {item.parentNuclide.massNumber}
                </text>
                <text
                  className="nuclide-map-element"
                  x={x + 3.65}
                  y={y + 5.7}
                >
                  {item.parentNuclide.element}
                </text>
              </g>
            );
          })}
        </svg>
        <span className="nuclide-map-axis nuclide-map-axis-n" aria-hidden="true">
          {t("中性子数 N →", "Neutrons N →")}
        </span>
        <span className="nuclide-map-axis nuclide-map-axis-z" aria-hidden="true">
          {t("陽子数 Z ↑", "Protons Z ↑")}
        </span>
        <p className="nuclide-map-help">
          {t(
            "ドラッグで移動 ・ Ctrl＋ホイールで拡大縮小",
            "Drag to pan · Ctrl + wheel to zoom",
          )}
        </p>
      </div>
      <div className="nuclide-map-selection" aria-live="polite">
        <span className="selection-label">
          {t("SELECTED / シミュレーション可能", "SELECTED / SIMULATION READY")}
        </span>
        <NuclideSymbol
          nuclide={preset.parentNuclide}
          className="nuclide-symbol-table"
          language={language}
        />
        <strong>{localizeNuclideName(preset.parent, preset.parentNuclide, language)}</strong>
        <span>→ {localizeNuclideName(preset.daughter, preset.daughterNuclide, language)}</span>
        <small>
          {localizeModeLabel(preset.modeLabel, language)} / {t("半減期", "half-life")} {formatNumber(preset.halfLife, language)} {localizeUnit(preset.unit, language)}
        </small>
        <a
          href="https://www.nndc.bnl.gov/nudat3/"
          target="_blank"
          rel="noreferrer"
        >
          {t("既知核種マップ: NNDC NuDat ↗", "Known nuclides: NNDC NuDat ↗")}
          <span className="visually-hidden">{t("（新しいタブで開きます）", " (opens in a new tab)")}</span>
        </a>
        <a
          href="https://radioactivedecay.github.io/overview.html"
          target="_blank"
          rel="noreferrer"
        >
          {t("壊変データ: ICRP-107 / AME2020 ↗", "Decay data: ICRP-107 / AME2020 ↗")}
          <span className="visually-hidden">{t("（新しいタブで開きます）", " (opens in a new tab)")}</span>
        </a>
      </div>
    </div>
  );
});

const NuclideGenealogy = memo(function NuclideGenealogy({
  preset,
  onSelectPreset,
  language,
}: {
  preset: IsotopePreset;
  onSelectPreset: (preset: IsotopePreset) => void;
  language: Language;
}) {
  const t = (japanese: string, english: string) =>
    localize(language, japanese, english);
  const rootKey = nuclideIdentity(preset.parentNuclide);
  const allAncestors = PRESETS_BY_DAUGHTER.get(rootKey) ?? [];
  const ancestors = allAncestors.slice(0, 4);
  const lineage: IsotopePreset[] = [];
  const visited = new Set<string>();
  let cursor: IsotopePreset | undefined = preset;

  while (cursor && lineage.length < 6 && !visited.has(cursor.key)) {
    lineage.push(cursor);
    visited.add(cursor.key);
    cursor = PRESET_BY_PARENT.get(nuclideIdentity(cursor.daughterNuclide));
  }

  const finalStep = lineage.at(-1) ?? preset;
  const continuation = PRESET_BY_PARENT.get(
    nuclideIdentity(finalStep.daughterNuclide),
  );

  const renderSelectableNode = (
    item: IsotopePreset,
    relationship: string,
    isRoot = false,
  ) => (
    <button
      type="button"
      className={`genealogy-node ${isRoot ? "is-root" : ""}`}
      onClick={() => onSelectPreset(item)}
      aria-label={t(
        `${relationship}、${item.parent}、半減期${item.halfLife}${item.unit}`,
        `${relationship}, ${localizeNuclideName(item.parent, item.parentNuclide, language)}, half-life ${item.halfLife} ${localizeUnit(item.unit, language)}`,
      )}
    >
      <span>{relationship}</span>
      <NuclideSymbol
        nuclide={item.parentNuclide}
        className="nuclide-symbol-genealogy"
        language={language}
      />
      <strong>{localizeNuclideName(item.parent, item.parentNuclide, language)}</strong>
      <small>{formatNumber(item.halfLife, language)} {localizeUnit(item.unit, language)}</small>
    </button>
  );

  return (
    <section id="genealogy" className="genealogy-panel" aria-labelledby="genealogy-title">
      <div className="genealogy-heading">
        <div>
          <span>03 / NUCLIDE GENEALOGY</span>
          <strong id="genealogy-title">{t("核種の系譜図", "Nuclide genealogy")}</strong>
        </div>
        <p>
          {t(
            "選択中の核種へ至る親核種と、その先の娘核種をたどれます。色付きの核種を選ぶと実験条件も切り替わります。",
            "Trace the parents leading to the selected nuclide and the daughters that follow. Select a colored nuclide to load it into the experiment.",
          )}
        </p>
      </div>

      <div className="genealogy-ancestors">
        <span className="genealogy-rail-label">
          {t("PARENTS / この核種へ至る経路", "PARENTS / PATH TO THIS NUCLIDE")}
        </span>
        <div>
          {ancestors.length > 0 ? (
            ancestors.map((item) => (
              <div className="genealogy-parent-link" key={item.key}>
                {renderSelectableNode(item, t("親核種", "Parent"))}
                <span aria-hidden="true">{localizeModeLabel(item.modeLabel, language)} ↓</span>
              </div>
            ))
          ) : (
            <p>{t("収録データ内に直接の親核種はありません。", "No direct parent is available in the dataset.")}</p>
          )}
          {allAncestors.length > ancestors.length && (
            <small>
              {t(
                `ほか ${allAncestors.length - ancestors.length} 経路`,
                `${allAncestors.length - ancestors.length} more paths`,
              )}
            </small>
          )}
        </div>
      </div>

      <div className="genealogy-lineage">
        <span className="genealogy-rail-label">
          {t("DESCENDANTS / 娘核種への流れ", "DESCENDANTS / DECAY PATH")}
        </span>
        <div className="genealogy-track">
          {lineage.map((item, index) => (
            <div className="genealogy-step" key={item.key}>
              {renderSelectableNode(
                item,
                index === 0
                  ? t("現在", "Current")
                  : t(`${index}世代後`, `Generation +${index}`),
                index === 0,
              )}
              <span className={`genealogy-arrow mode-${item.mode}`} aria-hidden="true">
                <small>{localizeModeLabel(item.modeLabel, language)}</small>
                <b>→</b>
              </span>
            </div>
          ))}
          {continuation ? (
            <div className="genealogy-tail">
              {renderSelectableNode(
                continuation,
                lineage.length >= 6
                  ? t("さらに続く", "Continues")
                  : t(`${lineage.length}世代後`, `Generation +${lineage.length}`),
              )}
            </div>
          ) : (
            <article className="genealogy-node is-terminal">
              <span>{t("到達核種", "Terminal nuclide")}</span>
              <NuclideSymbol
                nuclide={finalStep.daughterNuclide}
                className="nuclide-symbol-genealogy"
                language={language}
              />
              <strong>{localizeNuclideName(finalStep.daughter, finalStep.daughterNuclide, language)}</strong>
              <small>{t("この表の収録範囲はここまで", "End of catalogue coverage")}</small>
            </article>
          )}
        </div>
      </div>
    </section>
  );
});

function DetectorLab({
  preset,
  remaining,
  atomCount,
  detectorKey,
  onDetectorChange,
  shieldKey,
  onShieldChange,
  distance,
  onDistanceChange,
  thickness,
  onThicknessChange,
  measurementSeconds,
  onMeasurementSecondsChange,
  language,
}: {
  preset: IsotopePreset;
  remaining: number;
  atomCount: number;
  detectorKey: DetectorKey;
  onDetectorChange: (detector: DetectorKey) => void;
  shieldKey: ShieldKey;
  onShieldChange: (shield: ShieldKey) => void;
  distance: number;
  onDistanceChange: (distance: number) => void;
  thickness: number;
  onThicknessChange: (thickness: number) => void;
  measurementSeconds: number;
  onMeasurementSecondsChange: (seconds: number) => void;
  language: Language;
}) {
  const t = (japanese: string, english: string) =>
    localize(language, japanese, english);
  const detector = DETECTORS[detectorKey];
  const shield = SHIELDS[shieldKey];
  const detectorName = language === "ja" ? detector.name : detector.nameEn;
  const shieldName = language === "ja" ? shield.name : shield.nameEn;
  const presetName = localizeNuclideName(
    preset.parent,
    preset.parentNuclide,
    language,
  );
  const observedMode: DecayMode = preset.modeLabel.includes("γ")
    ? "gamma"
    : preset.mode;
  const activityRatio = Math.max(0, remaining / Math.max(1, atomCount));
  const distanceFactor = Math.min(1, Math.pow(10 / distance, 2));
  const transmission =
    shieldKey === "none"
      ? 1
      : Math.exp(-shield.coefficient[observedMode] * thickness);
  const relativeSignal =
    180 *
    activityRatio *
    distanceFactor *
    detector.efficiency[observedMode] *
    transmission;
  const relativeRate = relativeSignal + detector.background;
  const relativeEvents = Math.round(relativeRate * measurementSeconds);
  const uncertainty =
    relativeEvents > 0 ? Math.min(100, 100 / Math.sqrt(relativeEvents)) : 100;
  const signalToNoise = relativeSignal / detector.background;
  const response =
    !remaining
      ? t("背景のみ", "Background only")
      : transmission < 0.02
      ? t("ほぼ遮蔽", "Almost blocked")
      : transmission < 0.25
        ? t("大きく減衰", "Strongly attenuated")
        : transmission < 0.7
          ? t("一部を透過", "Partially transmitted")
          : t("明瞭に検出", "Clearly detected");
  const bars = Array.from({ length: 42 }, (_, index) => {
    const seed =
      ((index + 1) * 37 +
        preset.parentNuclide.massNumber * 11 +
        distance * 3 +
        thickness * 7 +
        detectorKey.length * 13) %
      101;
    const normalized = seed / 100;
    const hit = normalized < Math.min(0.92, 0.08 + relativeRate / 72);
    return {
      hit,
      height: hit ? 22 + ((seed * 17) % 72) : 5 + (seed % 9),
    };
  });
  const sourceCode = `${preset.parentNuclide.element}-${preset.parentNuclide.massNumber}`;
  const nextSource = sourceCode === "Co-60" ? "cobalt-60" : sourceCode === "I-131" ? "iodine-131" : sourceCode === "Cs-137" ? "cesium-137" : null;
  return (
    <section className="detector-section" id="detector-lab" aria-labelledby="detector-title">
      <div className="section-heading detector-section-heading">
        <div>
          <p className="section-number">04 / RELATIVE DETECTOR MODEL</p>
          <h2 id="detector-title">{t("検出応答を比べる", "Compare detector response")}</h2>
        </div>
        <p>
          {t(
            "検出器、距離、遮蔽物を変え、同じ核種の相対的な応答がどう変わるかを比べます。表示は校正済みの計数率ではありません。",
            "Change detector, distance, and shielding to compare relative response for the same nuclide. The display is not a calibrated count rate.",
          )}
        </p>
      </div>

      <div className="detector-lab-grid">
        <div className="detector-controls">
          <p className="detector-model-note">
            {t(
                "ここでは親核種の残数に応じた相対応答を表示します。Detector Labでは代表線源の固定条件で比較できます。",
                "This response follows the remaining parent population. Detector Lab compares fixed representative sources.",
              )}{" "}
              <Link href={nextSource ? `/labs/detector?source=${nextSource}&detector=${detectorKey}&seconds=${measurementSeconds}` : "/labs/detector"}>
                {nextSource ? t(`${sourceCode}をDetector Labで開く`, `Open ${sourceCode} in Detector Lab`)
                  : t("Detector Labで代表核種を選ぶ", "Choose a representative source in Detector Lab")}
            </Link>
          </p>
          <fieldset>
            <legend>{t("検出器を選択", "Select detector")}</legend>
            <div className="detector-options">
              {(Object.entries(DETECTORS) as Array<[DetectorKey, (typeof DETECTORS)[DetectorKey]]>).map(
                ([key, item]) => (
                  <button
                    type="button"
                    aria-pressed={detectorKey === key}
                    onClick={() => onDetectorChange(key)}
                    key={key}
                  >
                    <span>{item.shortName}</span>
                    <strong>{language === "ja" ? item.name : item.nameEn}</strong>
                    <small>{language === "ja" ? item.description : item.descriptionEn}</small>
                  </button>
                ),
              )}
            </div>
          </fieldset>

          <label className="detector-range">
            <span>
              {t("線源からの距離", "Distance from source")}
              <output>{distance} cm</output>
            </span>
            <input
              aria-label={t("線源からの距離", "Distance from source")}
              type="range"
              min="5"
              max="100"
              step="5"
              value={distance}
              onChange={(event) => onDistanceChange(Number(event.target.value))}
            />
          </label>

          <fieldset>
            <legend>{t("遮蔽物", "Shielding")}</legend>
            <div className="shield-options">
              {(Object.entries(SHIELDS) as Array<[ShieldKey, (typeof SHIELDS)[ShieldKey]]>).map(
                ([key, item]) => (
                  <button
                    type="button"
                    aria-pressed={shieldKey === key}
                    onClick={() => onShieldChange(key)}
                    key={key}
                  >
                    <b>{item.symbol}</b>
                    <span>{language === "ja" ? item.name : item.nameEn}</span>
                  </button>
                ),
              )}
            </div>
          </fieldset>

          <label className="detector-range">
            <span>
              {t("遮蔽厚", "Shield thickness")}
              <output>{shieldKey === "none" ? "—" : `${thickness} mm`}</output>
            </span>
            <input
              aria-label={t("遮蔽厚", "Shield thickness")}
              type="range"
              min="0"
              max="20"
              step="1"
              value={thickness}
              disabled={shieldKey === "none"}
              onChange={(event) => onThicknessChange(Number(event.target.value))}
            />
          </label>

          <label className="detector-range">
            <span>
              {t("測定時間", "Measurement time")}
              <output>{measurementSeconds} {t("秒", "s")}</output>
            </span>
            <input
              aria-label={t("測定時間", "Measurement time")}
              type="range"
              min="1"
              max="60"
              step="1"
              value={measurementSeconds}
              onChange={(event) =>
                onMeasurementSecondsChange(Number(event.target.value))
              }
            />
          </label>
        </div>

        <div className="detector-console">
          <div
            className="detector-apparatus"
            aria-label={t(`${preset.parent}の検出実験配置`, `${presetName} detector experiment layout`)}
          >
            <div className="detector-source">
              <span>SOURCE</span>
              <NuclideSymbol
                nuclide={preset.parentNuclide}
                className="nuclide-symbol-detector"
                language={language}
              />
              <strong>{presetName}</strong>
            </div>
            <div className="detector-flight">
              <span style={{ width: `${transmission * 100}%` }} />
              <small>{distance} cm</small>
            </div>
            <div
              className={`detector-shield shield-${shieldKey}`}
              style={{ "--shield-thickness": `${6 + thickness * 1.4}px` } as React.CSSProperties}
            >
              <b>{shield.symbol}</b>
              <small>{shieldName}</small>
            </div>
            <div className="detector-device">
              <span>{detector.shortName}</span>
              <i />
              <strong>{detectorName}</strong>
            </div>
          </div>

          <div className="detector-scope">
            <div className="scope-heading">
              <span>RELATIVE RESPONSE / {observedMode.toUpperCase()}</span>
              <strong>{response}</strong>
            </div>
            <div className="scope-bars" aria-hidden="true">
              {bars.map((bar, index) => (
                <i
                  className={bar.hit ? "is-hit" : ""}
                  style={{ height: `${bar.height}%` }}
                  key={index}
                />
              ))}
            </div>
          </div>

          <div className="detector-readouts">
            <article>
              <span>{t("相対信号 / 秒", "Relative signal / s")}</span>
                <strong>{formatNumber(relativeSignal, language)} <small>r.u.</small></strong>
                <small>{t("背景を除く", "Excludes background")}</small>
            </article>
            <article>
                <span>{t(`${measurementSeconds}秒の相対イベント（背景含む）`, `Relative events in ${measurementSeconds} s incl. background`)}</span>
              <strong>{relativeEvents.toLocaleString(language === "ja" ? "ja-JP" : "en-US")}</strong>
              <small>{t("モデル上のばらつき", "model variation")} ±{uncertainty.toFixed(1)}%</small>
            </article>
            <article>
              <span>{t("透過率", "Transmission")}</span>
                <strong>{formatNumber(transmission * 100, language)}<small>%</small></strong>
                <small>{shieldName} / {shieldKey === "none" ? "—" : `${thickness} mm`}</small>
            </article>
            <article>
              <span>{t("信号 / 背景", "Signal / background")}</span>
              <strong>{formatNumber(signalToNoise, language)}</strong>
              <small>
                {signalToNoise >= 5
                  ? t("識別しやすい", "Easy to distinguish")
                  : t("背景に埋もれやすい", "Likely lost in background")}
              </small>
            </article>
          </div>
        </div>
      </div>
    </section>
  );
}

function NuclidePicker({ initial, language, apply, dismiss }: {
  initial: IsotopePreset;
  language: Language;
  apply: (next: IsotopePreset) => void;
  dismiss: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [preset, selectPreset] = useState(initial);
  const [query, setQuery] = useState("");
  const body = useRef<HTMLDivElement>(null);
  const [catalogView, setCatalogView] = useState<CatalogView>("table");
  const t = (ja: string, en: string) => localize(language, ja, en);
  const locale = language === "ja" ? "ja-JP" : "en-US";
  const presetKey = preset.key;
  const seriesKey = preset.series;
  const series = SERIES_OPTIONS.find(item => item.key === seriesKey)!;
  const seriesLabel = language === "ja" ? series.label : series.labelEn;
  const seriesPresets = CORE_PRESETS.filter(item => item.series === seriesKey &&
    (seriesKey !== "independent" || FEATURED_INDEPENDENT_KEYS.has(item.key)));
  if (!seriesPresets.includes(preset)) seriesPresets.unshift(preset);
  const searchKey = normalizeNuclideSearch(query);
  const matches = useMemo(() => searchCatalogue(MAP_RADIONUCLIDES, searchKey)
    .map(([symbol, mass, z]) => PRESET_BY_PARENT.get(`${symbol}-${mass}-${z}`))
    .filter((value): value is IsotopePreset => Boolean(value)), [searchKey]);
  const selectSeries = (key: DecaySeries) => {
    const next = CORE_PRESETS.find(item => item.series === key);
    if (next) selectPreset(next);
  };
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);
  const close = () => dialog.current?.close();
  const choose = (next: IsotopePreset) => {
    selectPreset(next);
    setQuery("");
    body.current?.scrollTo({ top: 0 });
  };
  return (
    <dialog ref={dialog} className="lab-dialog nuclide-picker" aria-labelledby="picker-title"
      onClose={dismiss} onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <div className="picker-sheet">
        <header>
          <h2 id="picker-title">{t("核種を変更", "Change nuclide")}</h2>
          <button type="button" className="dialog-close" aria-label={t("キャンセル", "Cancel")} onClick={close}><Icon name="close"/></button>
        </header>
        <div className="picker-body" ref={body}>
          <label className="picker-search">
            <Icon name="search"/>
            <input type="search" value={query} id="picker-query" autoComplete="off"
              placeholder={t("核種を検索　例　ウラン238、¹³¹I", "Search, e.g. Uranium-238 or ¹³¹I")}
              aria-label={t("すべての核種から検索", "Search all nuclides")}
              onChange={event => setQuery(event.target.value)}
              onKeyDown={event => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === "Enter" && matches[0]) { event.preventDefault(); choose(matches[0]); }
                if (event.key === "Escape" && query) { event.preventDefault(); setQuery(""); }
              }} />
          </label>
          {searchKey ? <div className="picker-matches">
            <p role="status">{matches.length ? t(`${matches.length}件　候補を選んでください`, `${matches.length} matches · Select a nuclide`) : t("該当なし。「ウラン」「131I」「β⁻」などで検索できます。", "No match. Try uranium, 131I or β⁻.")}</p>
            {matches.map(item =>
              <button key={item.key} type="button" onClick={() => choose(item)}>
                <strong>{item.parentNuclide.element}-{item.parentNuclide.massNumber}</strong>
                <span>{localizeModeLabel(item.modeLabel, language)}</span>
                    <small>T½ {formatNumber(item.halfLife, language)} {localizeUnit(item.unit, language)}</small>
                    <Icon name="next"/>
              </button>
            )}
          </div> : <div className="nuclide-catalog">
          <div className="series-tabs" role="group" aria-label={t("放射系列を選択", "Select decay series")}>
            {SERIES_OPTIONS.map((series) => (
              <button
                type="button"
                aria-pressed={seriesKey === series.key}
                className={seriesKey === series.key ? "is-active" : ""}
                onClick={() => selectSeries(series.key)}
                key={series.key}
              >
                <strong>{language === "ja" ? series.label : series.labelEn}</strong>
                <small>{language === "ja" ? series.caption : series.captionEn}</small>
              </button>
            ))}
          </div>

          <div className="nuclide-table-meta">
            <span>{catalogView === "table" ? seriesLabel : t("収録核種マップ", "Nuclide map")}</span>
            <div className="catalog-view-toggle" role="group" aria-label={t("核種の表示形式", "Nuclide view")}>
              <button
                type="button"
                aria-pressed={catalogView === "table"}
                onClick={() => setCatalogView("table")}
              >
                {t("リスト", "List")}
              </button>
              <button
                type="button"
                aria-pressed={catalogView === "map"}
                onClick={() => setCatalogView("map")}
              >
                {t("核種マップ", "Map")}
              </button>
            </div>
            <strong>
              {catalogView === "table"
                ? t(`${seriesPresets.length} 核種`, `${seriesPresets.length} nuclides`)
                : t(
                    `${KNOWN_NUCLIDES.length.toLocaleString(locale)} 核種 / 選択可能 ${PRESETS.length.toLocaleString(locale)}`,
                    `${KNOWN_NUCLIDES.length.toLocaleString(locale)} nuclides / ${PRESETS.length.toLocaleString(locale)} selectable`,
                  )}
            </strong>
          </div>
          {catalogView === "table" ? (
            <div className="nuclide-table-wrap">
              <table className="nuclide-table">
                <thead>
                  <tr>
                    <th scope="col">{t("親核種", "Parent")}</th>
                    <th scope="col">{t("壊変", "Decay")}</th>
                    <th scope="col">{t("娘核種", "Daughter")}</th>
                    <th scope="col">{t("半減期", "Half-life")}</th>
                  </tr>
                </thead>
                <tbody>
                  {seriesPresets.map((item) => (
                    <tr
                      className={presetKey === item.key ? "is-active" : ""}
                      key={item.key}
                    >
                      <td>
                        <button
                          type="button"
                          className="nuclide-select"
                          aria-pressed={presetKey === item.key}
                          onClick={() => selectPreset(item)}
                        >
                          <NuclideSymbol
                            nuclide={item.parentNuclide}
                            className="nuclide-symbol-table"
                            language={language}
                          />
                          <span>{localizeNuclideName(item.parent, item.parentNuclide, language)}</span>
                        </button>
                      </td>
                      <td>
                        <span className={`decay-mode mode-${item.mode}`}>
                          {localizeModeLabel(item.modeLabel, language)}
                        </span>
                      </td>
                      <td>
                        <div className="daughter-cell">
                          <NuclideSymbol
                            nuclide={item.daughterNuclide}
                            className="nuclide-symbol-table"
                            language={language}
                          />
                          <span>{localizeNuclideName(item.daughter, item.daughterNuclide, language)}</span>
                        </div>
                      </td>
                      <td>
                        <strong className="half-life-value">
                          {formatNumber(item.halfLife, language)}
                        </strong>
                        <span className="half-life-unit">{localizeUnit(item.unit, language)}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <NuclideMapExplorer
              preset={preset}
              presetKey={presetKey}
              onSelectPreset={selectPreset}
              language={language}
            />
          )}
          </div>}
        </div>
        <div className="picker-actions">
          <span><b>{preset.parentNuclide.element}-{preset.parentNuclide.massNumber}</b>
            <small>T½ {formatNumber(preset.halfLife, language)} {localizeUnit(preset.unit, language)}</small>
          </span>
          <button type="button" className="picker-apply" disabled={Boolean(searchKey)}
            onClick={() => { apply(preset); close(); }}>
            {t("この核種で観察", "Observe nuclide")} <Icon name="next"/>
          </button>
        </div>
      </div>
    </dialog>
  );
}

export default function Home() {
  const [language, setLanguage] = usePhenomenaLanguage();
  const reducedMotion = useReducedMotion();
  const [routeNuclide] = useState(() => typeof window === "undefined" ? null : readExperimentQuery(window.location.search, "nuclide")?.trim().toLowerCase() ?? null);
  const requestedRoutePreset = routeNuclide
    ? PRESETS.find(
        (item) =>
          `${item.parentNuclide.element}-${item.parentNuclide.massNumber}`.toLowerCase() ===
          routeNuclide,
      )
    : undefined;
  const particlesRef = useRef<Particle[]>([]);
  const fieldCanvasRef = useRef<HTMLCanvasElement>(null);
  const fieldDialRef = useRef<HTMLDivElement>(null);
  const fieldClockRef = useRef(0);
  const burstsRef = useRef<Burst[]>([]);
  const elapsedRef = useRef(0);
  const historyRef = useRef<HistoryPoint[]>([{ t: 0, remaining: 160 }]);
  const timeline = useRef<{ events: DecayEvent[]; cursor: number } | null>(null);
  const seekTarget = useRef<number | null>(null);
  const resetSeedRef = useRef(131);
  const decayRandomRef = useRef<() => number>(createSeededRandom(131));
  const interactionRandomRef = useRef<() => number>(createSeededRandom(131 ^ 0x5bd1e995));
  const suppressNextSimulationResetRef = useRef(false);
  const hasInitializedSimulationRef = useRef(false);

  const [presetKey, setPresetKey] = useState(PRESETS[0].key);
  const [seriesKey, setSeriesKey] = useState<DecaySeries>("independent");
  const [simulationMode, setSimulationMode] =
    useState<SimulationMode>("single");
  const [chainRateMode, setChainRateMode] =
    useState<ChainRateMode>("physical");
  const [choosing, setChoosing] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [atomCount, setAtomCount] = useState(160);
  const [atomCountInput, setAtomCountInput] = useState("160");
  const [resetSeed, setResetSeed] = useState(131);
  const [seedInput, setSeedInput] = useState("131");
  const [speed, setSpeed] = useState(1);
  const [paused, setPaused] = useState(false);
  const [remaining, setRemaining] = useState(160);
  const [elapsed, setElapsed] = useState(0);
  const [particles, setParticles] = useState<Particle[]>(() => makeParticles(160));
  const [history, setHistory] = useState<HistoryPoint[]>([
    { t: 0, remaining: 160 },
  ]);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "manual">("idle");
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const canvas = fieldCanvasRef.current;
    if (!canvas) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting || entry.boundingClientRect.bottom < 0) {
        setInView(true);
        observer.disconnect();
      }
    }, { rootMargin: "0px 0px 45px" });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);
  const [chartScale, setChartScale] = useState<ChartScale>("linear");
  const [detectorKey, setDetectorKey] =
    useState<DetectorKey>("scintillator");
  const [shieldKey, setShieldKey] = useState<ShieldKey>("none");
  const [detectorDistance, setDetectorDistance] = useState(25);
  const [shieldThickness, setShieldThickness] = useState(2);
  const [measurementSeconds, setMeasurementSeconds] = useState(10);

  useEffect(() => {
    if (!requestedRoutePreset) return;
    const queryTimer = window.setTimeout(() => {
      setSeriesKey(requestedRoutePreset.series);
      setPresetKey(requestedRoutePreset.key);
      setSimulationMode("single");
    }, 0);
    return () => {
      window.clearTimeout(queryTimer);
    };
  }, [requestedRoutePreset]);

  const t = (japanese: string, english: string) =>
    localize(language, japanese, english);
  const locale = language === "ja" ? "ja-JP" : "en-US";

  const preset = useMemo(
    () => PRESETS.find((item) => item.key === presetKey) ?? PRESETS[0],
    [presetKey],
  );
  const chainStages = useMemo(
    () => getChainStages(seriesKey, language),
    [language, seriesKey],
  );
  const chainStageCounts = useMemo(() => {
    const counts = Array.from({ length: chainStages.length }, () => 0);
    for (const particle of particles) {
      if (counts[particle.chainStage] !== undefined) {
        counts[particle.chainStage] += 1;
      }
    }
    return counts;
  }, [chainStages.length, particles]);
  const fieldPalette = useMemo(
    () => simulationMode === "chain"
      ? chainStages.map((_, i) => getChainStageColor(i, chainStages.length))
      : [fieldColor(preset.parentRgb), fieldColor(preset.daughterRgb)],
    [chainStages, preset, simulationMode],
  );
  const seriesLabel =
    (() => {
      const series = SERIES_OPTIONS.find((item) => item.key === seriesKey);
      if (!series) return t("単独核種", "Independent");
      return language === "ja" ? series.label : series.labelEn;
    })();
  const presetParentName = localizeNuclideName(
    preset.parent,
    preset.parentNuclide,
    language,
  );
  const presetDaughterName = localizeNuclideName(
    preset.daughter,
    preset.daughterNuclide,
    language,
  );
  const presetModeLabel = localizeModeLabel(preset.modeLabel, language);
  const parentColor = `rgb(${preset.parentRgb})`;
  const daughterColor = `rgb(${preset.daughterRgb})`;
  const simulationRate = formatSimulationRate(preset, speed, language);

  const commitAtomCount = useCallback(() => {
    const parsed = atomCountInput.trim() ? Number(atomCountInput) : atomCount;
    const nextCount = Number.isFinite(parsed)
      ? Math.max(MIN_ATOM_COUNT, Math.min(MAX_ATOM_COUNT, Math.round(parsed)))
      : atomCount;
    setAtomCount(nextCount);
    setAtomCountInput(String(nextCount));
  }, [atomCount, atomCountInput]);

  const updateAtomCount = useCallback((nextCount: number) => {
    setAtomCount(nextCount);
    setAtomCountInput(String(nextCount));
  }, []);

  const selectPreset = useCallback((item: IsotopePreset) => {
    setSeriesKey(item.series);
    setPresetKey(item.key);
    setSimulationMode("single");
    replaceExperimentQuery("nuclide", `${item.parentNuclide.element}-${item.parentNuclide.massNumber}`);
  }, []);

  const startChainMode = useCallback(() => {
    if (seriesKey === "independent") return;
    const firstPreset = PRESETS.find((item) => item.series === seriesKey);
    if (firstPreset) {
      setPresetKey(firstPreset.key);
      replaceExperimentQuery("nuclide", `${firstPreset.parentNuclide.element}-${firstPreset.parentNuclide.massNumber}`);
    }
    setSimulationMode("chain");
  }, [seriesKey]);

  const initializeSimulation = useCallback((count: number, seed: number) => {
    const nextParticles = makeParticles(count);
    fieldClockRef.current = 0;
    const initialHistory = [{ t: 0, remaining: count }];
    particlesRef.current = nextParticles;
    timeline.current = null;
    seekTarget.current = null;
    decayRandomRef.current = createSeededRandom(seed);
    interactionRandomRef.current = createSeededRandom(seed ^ 0x5bd1e995);
    burstsRef.current = [];
    elapsedRef.current = 0;
    historyRef.current = initialHistory;
    setParticles(nextParticles.map((particle) => ({ ...particle })));
    setHistory(initialHistory);
    setElapsed(0);
    setRemaining(count);
    setPaused(false);
  }, []);

  const observeAt = (halfLives: number) => {
    initializeSimulation(atomCount, resetSeed);
    seekTarget.current = halfLives;
    setPaused(true);
    setInView(true);
  };

  const resetSimulation = useCallback(() => {
    const nextSeed = resetSeedRef.current >= MAX_RESET_SEED - 97
      ? DEFAULT_DECAY_STATE.resetSeed
      : resetSeedRef.current + 97;
    resetSeedRef.current = nextSeed;
    setResetSeed(nextSeed);
    setSeedInput(String(nextSeed));
    initializeSimulation(atomCount, nextSeed);
  }, [atomCount, initializeSimulation]);

  const commitResetSeed = useCallback(() => {
    const parsed = seedInput.trim() ? Number(seedInput) : resetSeed;
    const nextSeed = Number.isFinite(parsed)
      ? Math.max(1, Math.min(MAX_RESET_SEED, Math.floor(parsed)))
      : resetSeed;
    if (nextSeed === resetSeed) { setSeedInput(String(resetSeed)); return; }
    resetSeedRef.current = nextSeed;
    setResetSeed(nextSeed);
    setSeedInput(String(nextSeed));
    initializeSimulation(atomCount, nextSeed);
  }, [atomCount, initializeSimulation, resetSeed, seedInput]);

  const savedDecayState = useMemo<DecaySavedState>(() => ({
    presetKey,
    seriesKey,
    simulationMode,
    chainRateMode,
    atomCount,
    speed,
    chartScale,
    detectorKey,
    shieldKey,
    detectorDistance,
    shieldThickness,
    measurementSeconds,
    resetSeed,
  }), [
    atomCount,
    chainRateMode,
    chartScale,
    detectorDistance,
    detectorKey,
    measurementSeconds,
    presetKey,
    seriesKey,
    shieldKey,
    shieldThickness,
    simulationMode,
    speed,
    resetSeed,
  ]);

  const restoreDecayState = useCallback((next: DecaySavedState, automatic = false) => {
    if (!next || typeof next !== "object") return;
    const restoredPreset = PRESETS.find((item) => item.key === next.presetKey);
    if (!restoredPreset) return;
    if (!automatic) replaceExperimentQuery("nuclide", `${restoredPreset.parentNuclide.element}-${restoredPreset.parentNuclide.massNumber}`);
    const clamp = (value: number, min: number, max: number, fallback: number) =>
      Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
    const nextAtomCount = Math.round(clamp(next.atomCount, MIN_ATOM_COUNT, MAX_ATOM_COUNT, DEFAULT_DECAY_STATE.atomCount));
    const nextDetector = ["gm", "scintillator", "semiconductor"].includes(next.detectorKey)
      ? next.detectorKey
      : DEFAULT_DECAY_STATE.detectorKey;
    const nextShield = ["none", "paper", "aluminum", "lead"].includes(next.shieldKey)
      ? next.shieldKey
      : DEFAULT_DECAY_STATE.shieldKey;
    const nextChartScale = next.chartScale === "log" ? "log" : "linear";
    const nextChainRate = next.chainRateMode === "observation" ? "observation" : "physical";
    const nextSimulationMode = restoredPreset.series === "independent" || next.simulationMode !== "chain"
      ? "single"
      : "chain";

    suppressNextSimulationResetRef.current =
      nextAtomCount !== atomCount ||
      restoredPreset.key !== presetKey ||
      nextSimulationMode !== simulationMode ||
      nextChainRate !== chainRateMode;
    setPresetKey(restoredPreset.key);
    setSeriesKey(restoredPreset.series);
    setSimulationMode(nextSimulationMode);
    setChainRateMode(nextChainRate);
    setAtomCount(nextAtomCount);
    setAtomCountInput(String(nextAtomCount));
    setSpeed(clamp(next.speed, 1e-15, 1e6, DEFAULT_DECAY_STATE.speed));
    setChartScale(nextChartScale);
    setDetectorKey(nextDetector);
    setShieldKey(nextShield);
    setDetectorDistance(Math.round(clamp(next.detectorDistance, 5, 100, DEFAULT_DECAY_STATE.detectorDistance)));
    setShieldThickness(Math.round(clamp(next.shieldThickness, 0, 20, DEFAULT_DECAY_STATE.shieldThickness)));
    setMeasurementSeconds(Math.round(clamp(next.measurementSeconds, 1, 60, DEFAULT_DECAY_STATE.measurementSeconds)));
    const nextResetSeed = Math.max(1, Math.floor(clamp(next.resetSeed, 1, MAX_RESET_SEED, DEFAULT_DECAY_STATE.resetSeed)));
    resetSeedRef.current = nextResetSeed;
    setResetSeed(nextResetSeed);
    setSeedInput(String(nextResetSeed));
    initializeSimulation(nextAtomCount, nextResetSeed);
  }, [atomCount, chainRateMode, initializeSimulation, presetKey, simulationMode]);

  useEffect(() => {
    if (suppressNextSimulationResetRef.current) {
      suppressNextSimulationResetRef.current = false;
      return;
    }
    if (!hasInitializedSimulationRef.current) {
      hasInitializedSimulationRef.current = true;
      initializeSimulation(atomCount, resetSeedRef.current);
      return;
    }
    resetSimulation();
  }, [atomCount, chainRateMode, initializeSimulation, presetKey, resetSimulation, simulationMode]);

  useEffect(() => {
    if (!inView || choosing || guideOpen) return;
    const canvas = fieldCanvasRef.current;
    const dial = fieldDialRef.current;
    const field = canvas && dial ? createParticleField(canvas, dial, fieldPalette) : null;
    let frameId = 0;
    let lastFrame = performance.now();
    let lastSnapshot = 0;
    const simulate = (timestamp: number) => {
      frameId = requestAnimationFrame(simulate);
      const frameElapsed = timestamp - lastFrame;

      const dt = Math.max(0, Math.min(frameElapsed / 1000, 0.08));
      lastFrame = timestamp;
      if (!timeline.current) {
        const parent = chainStages[0]?.halfLifeSeconds ?? 1;
        const ratios = simulationMode === "single" ? [1] : chainStages.slice(0, -1).map(stage =>
          chainRateMode === "observation" ? 1 : (stage.halfLifeSeconds ?? parent) / parent,
        );
        timeline.current = {
          cursor: 0,
          events: planDecayEvents(particlesRef.current.length, ratios, decayRandomRef.current),
        };
      }
      const queue = timeline.current;
      const seek = seekTarget.current;
      seekTarget.current = null;
      if (seek !== null) elapsedRef.current = seek;
      else if (!paused) {
        elapsedRef.current += dt * speed * SIMULATED_HALF_LIVES_PER_SECOND;
        if (!reducedMotion) fieldClockRef.current += dt;
      }
      const changes: HistoryPoint[] = [];
      let parents = historyRef.current[historyRef.current.length - 1].remaining;
      while (queue.cursor < queue.events.length && queue.events[queue.cursor].t <= elapsedRef.current) {
        const { t, stage, id, angle } = queue.events[queue.cursor++];
        const particle = particlesRef.current[id];
        particle.chainStage = stage + 1;
        particle.phase = "daughter";
        if (stage === 0) {
          parents -= 1;
          changes.push({ t, remaining: parents });
        }
        if (seek === null && !reducedMotion) {
          burstsRef.current.push({
            source: id, life: 1, angle,
            kind: simulationMode === "chain" ? chainStages[stage].mode ?? "alpha" : preset.mode,
          });
        }
      }
      if (changes.length) historyRef.current = [...historyRef.current, ...changes];

      for (const burst of burstsRef.current) {
        if (!paused || !("source" in burst)) burst.life -= dt * 1.25;
      }
      burstsRef.current = burstsRef.current.filter((burst) => burst.life > 0).slice(-20);
      field?.draw(
        particlesRef.current, burstsRef.current, resetSeedRef.current,
        fieldClockRef.current, reducedMotion, paused && seek === null,
      );

      if (seek !== null || !lastSnapshot || (!paused && timestamp - lastSnapshot >= VISUAL_UPDATE_INTERVAL_MS)) {
        setHistory(historyRef.current);
        if (simulationMode === "chain") {
          setParticles(particlesRef.current.map((particle) => ({ ...particle })));
        }
        setRemaining(parents);
        setElapsed(elapsedRef.current);
        lastSnapshot = timestamp;
      }
    };

    frameId = requestAnimationFrame(simulate);
    return () => {
      cancelAnimationFrame(frameId);
      field?.disconnect();
    };
  }, [
    chainRateMode,
    inView,
    choosing,
    guideOpen,
    chainStages,
    fieldPalette,
    paused,
    preset.mode,
    reducedMotion,
    simulationMode,
    speed,
  ]);

  const handleDetectorPulse = (event: ReactMouseEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    burstsRef.current.push({
      x: event.detail ? (event.clientX - rect.left) / rect.width : 0.5,
      y: event.detail ? (event.clientY - rect.top) / rect.height : 0.5,
      life: 1,
      angle: interactionRandomRef.current() * Math.PI * 2,
      kind: "gamma",
    });
  };

  useEffect(() => {
    const timer = window.setTimeout(() => setCopyState("idle"), 0);
    return () => window.clearTimeout(timer);
  }, [preset]);

  const copyEquation = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(preset.equation);
      setCopyState("copied");
      window.setTimeout(() => setCopyState("idle"), 1800);
    } catch {
      setCopyState("manual");
    }
  }, [preset.equation]);

  const exportHistoryCsv = useCallback(() => {
    const last = history.at(-1);
    const visible = last?.t === elapsed && last.remaining === remaining
      ? history : [...history, { t: elapsed, remaining }];
    const rows = visible.map((point) => [
      Number(point.t.toPrecision(10)),
      Number((point.t * preset.halfLife).toPrecision(10)),
      localizeUnit(preset.unit, language), point.remaining, atomCount,
      ((point.remaining / atomCount) * 100).toFixed(2),
    ]);
    downloadCsv(`${preset.key}-decay-observation.csv`, [
      ...experimentProvenanceRows(decayLab),
      ["model", "Phenomena Foundation v1 decay model"],
      ["parent_nuclide", `${preset.parentNuclide.element}-${preset.parentNuclide.massNumber}`],
      ["simulation_mode", simulationMode],
      ["chain_rate_mode", chainRateMode],
      ["atom_count", atomCount],
      ["reset_seed", resetSeed],
      ["time_multiplier", speed],
      ["chart_scale", chartScale],
      [],
      language === "ja"
        ? ["経過半減期", "経過時間", "時間単位", "未壊変数", "初期原子核数", "残存率"]
        : [
            "elapsed_half_lives",
            "elapsed_time",
            "time_unit",
            "undecayed_count",
            "initial_nuclei",
            "remaining_percent",
          ],
      ...rows,
    ]);
  }, [atomCount, chainRateMode, language, preset, resetSeed, simulationMode, history, elapsed, remaining, speed, chartScale]);

  const expected = theoreticalPopulation(atomCount, elapsed);
  const decayed = atomCount - remaining;
  const activity = remaining * Math.LN2;
  const remainingPercent = (remaining / atomCount) * 100;
  const fieldCounts = simulationMode === "chain" ? chainStageCounts : [remaining, Math.max(0, decayed)];
  const fieldTotal = fieldCounts.reduce((total, n) => total + n, 0) || atomCount;
  const fieldValue = simulationMode === "chain" ? chainStageCounts.at(-1) ?? 0 : remaining;
  const fieldPercent = (fieldValue / fieldTotal * 100).toFixed(1);
  const modeShort = simulationMode === "chain"
    ? t(`${chainStages.length}段階`, `${chainStages.length} stages`)
    : localizeModeLabel(preset.modeLabel.split("（")[0], language)
        .replace("β⁺ decay / electron capture", "β⁺ / EC");

  const chartRef = useRef<SVGSVGElement>(null);
  const [chartWidth, setChartWidth] = useState(760);
  useEffect(() => {
    const panel = chartRef.current?.parentElement;
    if (!panel) return;
    const observer = new ResizeObserver(([entry]) => {
      const pixels = Math.round(entry.contentRect.width);
      if (pixels > 0) setChartWidth(Math.min(1040, Math.max(250, pixels)));
    });
    observer.observe(panel);
    return () => observer.disconnect();
  }, []);

  const chart = useMemo(() => {
    const width = chartWidth;
    const height = Math.max(224, Math.min(312, Math.round(width * .41)));
    const left = 46;
    const right = 15;
    const top = 20;
    const bottom = 44;
    // A fast simulation can run millions of half-lives past the last parent.
    // Keep its observed decline legible while the clock and CSV still cover the full run.
    const last = history.at(-1);
    const windowEnd = last?.remaining === 0 ? Math.min(elapsed, last.t + 1) : elapsed;
    const maxT = Math.max(1, Math.ceil(windowEnd * 2) / 2);
    const plotWidth = width - left - right;
    const plotHeight = height - top - bottom;
    const logMinimum = 0.001;

    const position = (t: number, value: number) => {
      const fraction = value / atomCount;
      const y =
        chartScale === "log"
          ? top +
            (-Math.log10(Math.max(logMinimum, Math.min(1, fraction))) /
              -Math.log10(logMinimum)) *
              plotHeight
          : top + (1 - fraction) * plotHeight;
      return {
        x: left + (t / maxT) * plotWidth,
        y,
      };
    };
    const toPath = (points: Array<{ t: number; value: number }>) =>
      points
        .map((point, index) => {
          const { x, y } = position(point.t, point.value);
          return `${index === 0 ? "M" : "L"} ${x.toFixed(2)} ${y.toFixed(2)}`;
        })
        .join(" ");
    const toStepPath = (points: Array<{ t: number; value: number }>) =>
      points
        .map((point, index) => {
          const { x, y } = position(point.t, point.value);
          if (index === 0) return `M ${x.toFixed(2)} ${y.toFixed(2)}`;
          return `H ${x.toFixed(2)} V ${y.toFixed(2)}`;
        })
        .join(" ");

    const theoretical = Array.from({ length: 100 }, (_, index) => {
      const t = (index / 99) * maxT;
      return { t, value: theoreticalPopulation(atomCount, t) };
    });
    const visibleTheoretical =
      chartScale === "log"
        ? theoretical.filter((point) => point.value / atomCount >= logMinimum)
        : theoretical;
    const completeHistory =
      last?.t === windowEnd
        ? history
        : [...history, { t: windowEnd, remaining }];
    const observed = completeHistory
      .filter(
        (point) =>
          point.t <= maxT &&
          (chartScale === "linear" || point.remaining > 0),
      )
      .map((point) => ({ t: point.t, value: point.remaining }));
    const observedPointStep = Math.max(1, Math.ceil(observed.length / 32));
    const yTickFractions =
      chartScale === "log"
        ? [1, 0.1, 0.01, 0.001]
        : [1, 0.75, 0.5, 0.25, 0];

    return {
      theoreticalPath: toPath(visibleTheoretical),
      observedPath: toStepPath(observed),
      observedPoints: observed
        .filter(
          (_, index) =>
            index % observedPointStep === 0 || index === observed.length - 1,
        )
        .map((point) => position(point.t, point.value)),
      yTicks: yTickFractions.map((fraction) => ({
        y: position(0, fraction * atomCount).y,
        label:
          fraction >= 0.01
            ? `${Math.round(fraction * 100)}%`
            : `${(fraction * 100).toFixed(1)}%`,
      })),
      maxT,
      left,
      right,
      top,
      bottom,
      width,
      height,
      plotWidth,
      plotHeight,
    };
  }, [atomCount, chartScale, chartWidth, elapsed, history, remaining]);

  return (
    <>
      <script
        id="nuclear-decay-lab-structured-data"
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(DECAY_LAB_STRUCTURED_DATA),
        }}
      />
      <main
        className="lab-shell lab-page" data-lab="decay"
        lang={language}
        data-language={language}
      style={
        {
          "--parent-rgb": preset.parentRgb,
          "--daughter-rgb": preset.daughterRgb,
        } as React.CSSProperties
      }
    >
      <a className="skip-link" href="#simulator">{t("シミュレーターへ移動", "Skip to simulator")}</a>
      <PhenomenaHeader language={language} onLanguageChange={setLanguage} currentLab={decayLab} />

      <LabTitle lab={decayLab} language={language} onGuideChange={setGuideOpen}/>
      <SectionNav language={language}/>
      {choosing && <NuclidePicker initial={preset} language={language}
        apply={item => { if (item.key !== presetKey) selectPreset(item); }}
        dismiss={() => setChoosing(false)} />}
      <section
        className="simulator"
        id="simulator"
        tabIndex={-1}
        aria-label={t("放射性壊変シミュレーター", "Radioactive decay simulator")}
      >
        <div className="simulator-grid" id="particle-view">
          <div className="nuclide-bar">
            <button type="button" className="change-nuclide" aria-haspopup="dialog" onClick={() => setChoosing(true)}>
              <NuclideSymbol nuclide={preset.parentNuclide} className="nuclide-symbol-current" language={language}/>
              <span><strong>{presetParentName}</strong>
                <small>{t("半減期", "Half-life")} {formatNumber(preset.halfLife, language)} {localizeUnit(preset.unit, language)}</small>
              </span>
              <span>{t("核種を変更", "Change")} <Icon name="down"/></span>
            </button>
          </div>
          <div className="visual-panel">
            <div className="field-mobile-actions">
              <button type="button" onClick={() => setPaused(!paused)}><Icon name={paused ? "play" : "pause"}/>{paused ? t("再開", "Resume") : t("一時停止", "Pause")}</button>
              <button type="button" onClick={resetSimulation}><Icon name="reset"/>{t("リセット", "Reset")}</button>
              <a href="#experiment-settings"><Icon name="adjust"/>{t("設定", "Settings")}</a>
            </div>
            <div className="visual-toolbar">
              <div className="visual-status">
                <span>
                  {simulationMode === "chain"
                    ? t("表示範囲に到達", "Nuclei at display limit")
                    : t("未壊変の原子核", "Undecayed nuclei")}
                </span>
                <strong>
                  <b>{fieldValue}</b>
                  <small>/ {fieldTotal}</small>
                  <span>{fieldPercent}%</span>
                </strong>
              </div>
              <div className="legend" aria-label={t("粒子の凡例", "Particle legend")}>
                <span>
                  <i style={{ color: fieldPalette[0] }} />
                  {simulationMode === "chain" ? t("初期核種", "Initial") : t("親核種", "Parent")}
                </span>
                {simulationMode === "chain" && (
                  <span>
                    <i className="legend-stages" style={{ background: `linear-gradient(110deg, ${fieldPalette.slice(1, -1).join(", ")})` }} />
                    {t("連鎖中", "In chain")}
                  </span>
                )}
                <span>
                  <i style={{ color: fieldPalette.at(-1) }} />
                  {simulationMode === "chain" ? t("表示限界", "Limit") : t("娘核種", "Daughter")}
                </span>
                {simulationMode === "single" && (
                  <span>
                    <i className="legend-emission" style={{ color: emissionColors[preset.mode] }} />
                    {t("放出", "Emission")}
                  </span>
                )}
              </div>
            </div>

            {simulationMode === "chain" && (
              <div className="chain-progress">
                <div className="chain-progress-heading">
                  <div>
                    <span>MAJOR DECAY CHAIN</span>
                    <strong>{seriesLabel}</strong>
                  </div>
                  <p>
                    <span>{t("表示中", "Showing")}</span>
                    <strong>{chainStages.length}</strong>
                    <small>{t("段階", "stages")}</small>
                  </p>
                </div>
                <p className="chain-track-instructions" id="chain-track-instructions">
                  <span>SCROLL ↔</span>
                  {t(
                    "左右の矢印キーまたは横にスクロールして、すべての主要段階を確認できます。",
                    "Use Left and Right Arrow keys or scroll sideways to inspect every major stage.",
                  )}
                </p>
                <div
                  className="chain-track"
                  role="region"
                  tabIndex={0}
                  aria-label={t(
                    `${seriesLabel}の主要な壊変段階`,
                    `Major decay stages of the ${seriesLabel}`,
                  )}
                  aria-describedby="chain-track-instructions"
                  onKeyDown={handleChainTrackKeyDown}
                >
                  {chainStages.map((stage, index) => (
                    <div className="chain-stage-group" key={stage.key}>
                      <article
                        className={`chain-stage ${stage.truncated ? "is-display-limit" : ""}`}
                        aria-label={t(
                          `${index + 1}段階目、${stage.name}、半減期${stage.halfLifeLabel}、現在${chainStageCounts[index] ?? 0}個`,
                          `Stage ${index + 1}, ${stage.name}, ${stage.truncated ? stage.halfLifeLabel : `half-life ${stage.halfLifeLabel}`}, ${chainStageCounts[index] ?? 0} nuclei now`,
                        )}
                        style={
                          {
                            "--stage-color": getChainStageColor(
                              index,
                              chainStages.length,
                            ),
                          } as React.CSSProperties
                        }
                      >
                        <span className="chain-stage-index">
                          STEP {String(index + 1).padStart(2, "0")}
                        </span>
                        <NuclideSymbol
                          nuclide={stage.nuclide}
                          className="nuclide-symbol-chain"
                          language={language}
                        />
                        <div className="chain-stage-copy">
                          <strong>{stage.name}</strong>
                          <small>
                            <span>
                              {stage.truncated
                                ? t("表示範囲", "Display scope")
                                : t("半減期", "Half-life")}
                            </span>
                            {stage.halfLifeLabel}
                          </small>
                        </div>
                        <output>
                          <b>{chainStageCounts[index] ?? 0}</b>
                          <span>{t("個", "nuclei")}</span>
                        </output>
                      </article>
                      {index < chainStages.length - 1 && (
                        <span className="chain-arrow" aria-hidden="true">
                          <span>
                            {stage.mode === "beta" ? "β⁻" : stage.mode === "gamma" ? "γ" : "α"}
                          </span>
                          <b>→</b>
                        </span>
                      )}
                    </div>
                  ))}
                </div>
                <p>
                  <span>{t("観察メモ", "Observation note")}</span>
                  {t(
                    "主要核種のみを表示しています。横にスクロールして連鎖を追えます。",
                    "Only major nuclides are shown. Scroll horizontally to follow the chain. ",
                  )}
                  {chainRateMode === "physical"
                    ? t(
                        "各核種の実際の半減期比で進行しています。",
                        "The simulation preserves the actual half-life ratios.",
                      )
                    : t(
                        "各段階へ共通の観察用壊変定数を適用しています。",
                        "A common observation decay constant is applied to every stage.",
                      )}
                </p>
              </div>
            )}

            <div className="particle-field">
              <div className="field-stage">
                <div className="field-guides" aria-hidden="true" />
                <canvas
                  className="particle-canvas"
                  ref={fieldCanvasRef}
                  role="img"
                  aria-label={
                    simulationMode === "chain"
                      ? t(
                          `${seriesLabel}の原子核${atomCount}個の連鎖壊変。中央の円は各段階の割合。`,
                          `Decay chain of ${atomCount} nuclei in the ${seriesLabel}. The ring shows the share at each stage.`,
                        )
                      : t(
                          `${preset.parent}の原子核${atomCount}個が${preset.daughter}へ壊変する粒子シミュレーション。中央の円は親核種と娘核種の割合。`,
                          `Particle simulation of ${atomCount} ${presetParentName} nuclei decaying into ${presetDaughterName}. The ring shows the parent and daughter fractions.`,
                        )
                  }
                />
                <div className="field-readout" ref={fieldDialRef} aria-hidden="true">
                  <svg className="particle-svg" viewBox="0 0 200 200" fill="none">
                    <circle cx="100" cy="100" r="92" pathLength="100" stroke="#9dbffa" opacity=".62" strokeWidth="4" strokeDasharray=".15 .85" />
                    <circle cx="100" cy="100" r="94" pathLength="100" stroke="#c1d7ff" strokeWidth="9" strokeDasharray=".27 9.73" />
                    <g transform="rotate(-90 100 100)" className="field-meter">
                      {fieldCounts.map((count, i) => (
                        <circle
                          key={i}
                          cx="100"
                          cy="100"
                          r="83"
                          pathLength="100"
                          strokeWidth="2.8"
                          stroke={fieldPalette[i]}
                          strokeDasharray={`${100 * count / fieldTotal} 100`}
                          strokeDashoffset={-100 * fieldCounts.slice(0, i).reduce((sum, n) => sum + n, 0) / fieldTotal}
                        />
                      ))}
                    </g>
                  </svg>
                  <div className="field-label">
                    <NuclideSymbol
                      nuclide={preset.parentNuclide}
                      className="nuclide-symbol-field"
                      language={language}
                    />
                    <small>{modeShort}</small>
                  </div>
                </div>
                <button
                  className="field-trigger"
                  type="button"
                  onClick={handleDetectorPulse}
                  aria-label={t("検出パルスを表示", "Trigger a detector pulse")}
                />
              </div>
              <div className="field-caption">
                <span>
                  {t("経過", "Elapsed")} <b>{formatHalfLives(elapsed)} × T½</b>
                </span>
                <span>
                  <svg width="21" height="16" viewBox="0 0 21 16" fill="none" aria-hidden="true">
                    <path d="M0 8h5l3-6 4 12 3-6h6" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
                  </svg>
                  {t("画面を押すと検出パルスを表示", "Press the field for a pulse")}
                </span>
              </div>
            </div>
          </div>

          <aside className="control-panel" id="experiment-settings" aria-label={t("シミュレーション設定", "Simulation settings")}>
            <div className="control-actions">
              <button
                type="button"
                className="primary-action"
                onClick={() => setPaused((value) => !value)}
              >
                <Icon name={paused ? "play" : "pause"}/>{paused ? t("再開", "Resume") : t("一時停止", "Pause")}
              </button>
              <button type="button" onClick={resetSimulation}><Icon name="reset"/>{t("リセット", "Reset")}</button>
            </div>

            <div className="simulation-mode-bar">
              <div className="simulation-mode-toggle" role="group" aria-label={t("実験形式", "Simulation mode")}>
                <button type="button" aria-pressed={simulationMode === "single"} onClick={() => setSimulationMode("single")}>
                  {t("単独壊変", "Single decay")}
                </button>
                <button type="button" aria-pressed={simulationMode === "chain"}
                  disabled={seriesKey === "independent"} onClick={startChainMode}>
                  {t("連鎖壊変", "Decay chain")}
                </button>
              </div>
              {seriesKey === "independent" && <button type="button" className="pick-series" onClick={() => setChoosing(true)}>
                {t("連鎖を観察できる系列を選ぶ", "Choose a series for chain mode")} <Icon name="next"/>
              </button>}
            </div>
            {simulationMode === "chain" && (
              <fieldset className="chain-rate-selector">
                <legend>{t("連鎖の壊変定数", "Chain decay constants")}</legend>
                <div>
                  <button
                    type="button"
                    aria-pressed={chainRateMode === "physical"}
                    onClick={() => setChainRateMode("physical")}
                  >
                    <strong>{t("実時間比", "Physical ratios")}</strong>
                    <small>{t("核種固有の半減期", "Nuclide-specific half-lives")}</small>
                  </button>
                  <button
                    type="button"
                    aria-pressed={chainRateMode === "observation"}
                    onClick={() => setChainRateMode("observation")}
                  >
                    <strong>{t("観察用", "Observation")}</strong>
                    <small>{t("全段階を共通尺度化", "Common scale for all stages")}</small>
                  </button>
                </div>
                <p>
                  {chainRateMode === "physical"
                    ? t(
                        "実在の半減期比を保ちます。短寿命核種は一瞬で通過する場合があります。",
                        "Preserves real half-life ratios. Short-lived nuclides may pass almost instantly.",
                      )
                    : t(
                        "アニメーション観察用の非物理モードです。実在の半減期比は使用しません。",
                        "A non-physical mode for animation study; real half-life ratios are not used.",
                      )}
                </p>
              </fieldset>
            )}

            <div className="control-field particle-count-field">
              <div className="control-field-heading">
                <label htmlFor="atom-count-input">{t("原子核の数", "Number of nuclei")}</label>
                <div className="number-input">
                  <input
                    id="atom-count-input"
                    type="number"
                    min={MIN_ATOM_COUNT}
                    max={MAX_ATOM_COUNT}
                    step="1"
                    inputMode="numeric"
                    value={atomCountInput}
                    onChange={(event) => setAtomCountInput(event.target.value)}
                    onBlur={commitAtomCount}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") event.currentTarget.blur();
                    }}
                    aria-describedby="atom-count-help"
                  />
                  <span>{t("個", "")}</span>
                </div>
              </div>
              <input
                type="range"
                min={MIN_ATOM_COUNT}
                max={MAX_ATOM_COUNT}
                step={ATOM_COUNT_STEP}
                value={atomCount}
                style={{ accentColor: parentColor }}
                onChange={(event) =>
                  updateAtomCount(Number(event.target.value))
                }
                aria-label={t("原子核の数", "Number of nuclei")}
              />
              <small id="atom-count-help">
                {t(
                  `${MIN_ATOM_COUNT}〜${MAX_ATOM_COUNT}個。数値を直接入力できます。`,
                  `${MIN_ATOM_COUNT}–${MAX_ATOM_COUNT} nuclei. You can enter an exact value.`,
                )}
              </small>
            </div>

            <label className="control-field speed-control">
              <span>
                {t("時間倍率", "Time multiplier")}
                <output>{formatSpeedMultiplier(speed)}</output>
              </span>
              <input
                type="range"
                min="-15"
                max="6"
                step="0.05"
                value={Math.log10(speed)}
                style={{ accentColor: parentColor }}
                onChange={(event) =>
                  setSpeed(10 ** Number(event.target.value))
                }
                aria-label={t("時間倍率（対数）", "Time multiplier, logarithmic scale")}
                aria-valuetext={formatSpeedMultiplier(speed)}
              />
              <div className="log-scale-marks" aria-hidden="true">
                <span>10⁻¹⁵</span>
                <span>10⁻¹²</span>
                <span>10⁻⁹</span>
                <span>10⁻⁶</span>
                <span>10⁻³</span>
                <span>1</span>
                <span>10³</span>
                <span>10⁶</span>
              </div>
            </label>
            <div className="speed-presets" role="group" aria-label={t("再生速度", "Playback speed")}>
              {[.25, 1, 2, 5].map(factor => <button key={factor} type="button"
                aria-pressed={speed === factor} onClick={() => setSpeed(factor)}>{factor}×</button>)}
            </div>

            <div className="time-summary">
              <span>{t("実時間 1 秒で", "Per real second")}</span>
              <strong>{simulationMode === "chain" && chainRateMode === "observation"
                ? formatNumber(SIMULATED_HALF_LIVES_PER_SECOND * speed, language) + " T½"
                : t(`約${simulationRate}`, `≈ ${simulationRate}`)}</strong>
            </div>
            <Link className="inline-atlas" href={`/labs/atlas?nuclide=${preset.parentNuclide.element}-${preset.parentNuclide.massNumber}`}>
              <Icon name="grid"/>{t("核種地図で見る", "Open in Atlas")} <Icon name="next"/>
            </Link>
          </aside>
        </div>
        <div className="trial-options">
          <div className="trial-seed">
            <div className="field-replay">
              <button type="button" onClick={() => initializeSimulation(atomCount, resetSeed)}>{t("同じシードで再生", "Replay seed")}</button>
              <button type="button" disabled={speed === 1} onClick={() => setSpeed(1)}>{t("等速に戻す", "Reset to 1×")}</button>
            </div>
            <label className="reset-seed">
              <span>RESET SEED</span>
              <input
                type="number"
                min="1"
                max={MAX_RESET_SEED}
                step="1"
                inputMode="numeric"
                value={seedInput}
                onChange={(event) => setSeedInput(event.target.value)}
                onBlur={commitResetSeed}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                }}
                aria-describedby="reset-seed-help"
              />
              <small id="reset-seed-help">
                {t(
                  "シードを入力してEnterで再開します。同じ条件とシードなら、再生速度を変えても同じ時点での結果を再現できます。",
                  "Enter a seed and press Enter to restart. With the same settings and seed, the results at a given time are independent of playback speed.",
                )}
              </small>
            </label>
          </div>
            <LabStateTools
              lab={decayLab}
              language={language}
              state={savedDecayState}
              onRestore={restoreDecayState}
              restoreOnMount={!requestedRoutePreset}
            />
        </div>
        <div id="reaction"
          className="equation-panel"
          aria-label={t(`${preset.parent}の壊変式`, `${presetParentName} decay equation`)}
        >
          <div className="equation-heading">
            <div>
              <span>DECAY REACTION / REFERENCE</span>
              <strong>
                {simulationMode === "chain"
                  ? t("最初の壊変", "First decay")
                  : t("壊変式", "Decay equation")}
              </strong>
            </div>
            <div className="equation-heading-actions">
              <small>{presetModeLabel}</small>
              <button type="button" onClick={copyEquation}>
                {copyState === "copied"
                  ? t("コピーしました", "Copied")
                  : t("式をコピー", "Copy equation")}
              </button>
            </div>
          </div>
          {copyState === "manual" && <label className="manual-copy">
            {t("式を選択してコピーしてください。", "Select and copy the equation.")}
            <input readOnly value={preset.equation} onFocus={event => event.currentTarget.select()} />
          </label>}
          <div className="decay-flow">
            <div className="reaction-species reaction-parent">
              <span>{t("親核種", "Parent")}</span>
              <NuclideSymbol
                nuclide={preset.parentNuclide}
                className="reaction-symbol"
                language={language}
              />
              <small>{presetParentName}</small>
            </div>
            <div className="reaction-arrow" aria-hidden="true">
              <span>{presetModeLabel}</span>
              <b>→</b>
            </div>
            <div className="reaction-species reaction-daughter">
              <span>{t("娘核種", "Daughter")}</span>
              <NuclideSymbol
                nuclide={preset.daughterNuclide}
                className="reaction-symbol"
                language={language}
              />
              <small>{presetDaughterName}</small>
            </div>
            <b className="reaction-plus" aria-hidden="true">＋</b>
            <div className="reaction-species reaction-emission">
              <span>{t("放出粒子", "Emission")}</span>
              <code>{preset.emissionSymbol}</code>
              <small>{localizeEmission(preset.emission, language)}</small>
            </div>
          </div>
        </div>
      </section>

      <section id="observation" className="data-section" aria-labelledby="observation-title">
        <div className="section-heading">
          <div>
            <p className="section-number">02 / OBSERVATION</p>
            <h2 id="observation-title">{t("観測値と理論値", "Observation & theory")}</h2>
          </div>
          <p>
            {simulationMode === "chain"
              ? t(
                  "初期核種の残存率を理論曲線と比較します。各段階の割合は粒子表示のリングで確認できます。",
                  "Compare the remaining fraction of the initial nuclide with theory. The particle ring shows the share at each stage.",
                )
              : t(
                  "実線は今回の観測値、破線は理論値です。",
                  "Points and the solid line show the observed values. The dashed line shows the theoretical curve.",
                )}
          </p>
        </div>

            <div className="observe-at">
          <div>
            <strong>{t("半減期ごとに見る", "Inspect by half-life")}</strong>
            <p>{t("見たい時点を選ぶと一時停止します。", "Choose a time to pause the same run at that point.")}</p>
          </div>
          <div role="group" aria-label={t("観測時点", "Observation time")}>
            {[0, 1, 2, 3].map(n => <button type="button" key={n}
              aria-pressed={paused && elapsed === n} onClick={() => observeAt(n)}>
              {n === 0 ? t("開始時", "Start") : n + " T½"}
            </button>)}
          </div>
          <button type="button" className="observe-play" onClick={() => { setInView(true); setPaused(!paused); }}>
            {paused ? t("▶ 再開", "▶ Resume") : t("Ⅱ 一時停止", "Ⅱ Pause")}
          </button>
        </div>
        <div className="chart-panel">
          <div className="chart-meta">
            <span><i className="observed-line" style={{ backgroundColor: parentColor }} />{t("観測値", "Observed")}</span>
            <span><i className="theory-line" style={{ borderTopColor: daughterColor }} />{t("理論値", "Theory")}</span>
            <div className="chart-scale-toggle" role="group" aria-label={t("グラフの目盛り", "Chart scale")}>
              <button
                type="button"
                aria-pressed={chartScale === "linear"}
                onClick={() => setChartScale("linear")}
              >
                {t("線形", "Linear")}
              </button>
              <button
                type="button"
                aria-pressed={chartScale === "log"}
                onClick={() => setChartScale("log")}
              >
                {t("対数", "Log")}
              </button>
            </div>
            <strong>{t("正規化壊変率", "Normalized decay rate")} {activity.toFixed(1)} / T½</strong>
            <button type="button" className="export-button" onClick={exportHistoryCsv}>
              {t("CSVで保存", "Save CSV")}
            </button>
          </div>
          {elapsed > chart.maxT && <p className="chart-window-note">
            {t("初期核種がすべて壊変したため、グラフは壊変が起きた時間帯を拡大表示しています。",
              "All initial nuclei have decayed. The graph focuses on the interval in which they decayed.")}
          </p>}
          <svg
            ref={chartRef}
            className="decay-chart"
            viewBox={`0 0 ${chart.width} ${chart.height}`}
            role="img"
            aria-labelledby="chart-title chart-description"
          >
            <title id="chart-title">
              {t(
                `${simulationMode === "chain" ? "初期核種数" : "未壊変原子核数"}の時間変化（${chartScale === "log" ? "対数" : "線形"}目盛り）`,
                `${simulationMode === "chain" ? "Initial-nuclide population" : "Undecayed nuclei"} over time (${chartScale === "log" ? "log" : "linear"} scale)`,
              )}
            </title>
            <desc id="chart-description">
              {t(
                `${simulationMode === "chain" ? seriesLabel : preset.parent}の観測値と指数関数による理論値を${chartScale === "log" ? "対数" : "線形"}目盛りで比較したグラフです。`,
                `Chart comparing observed values for ${simulationMode === "chain" ? seriesLabel : presetParentName} with exponential theory on a ${chartScale === "log" ? "log" : "linear"} scale.`,
              )}
            </desc>
            {chart.yTicks.map((tick) => {
              return (
                <g key={tick.label}>
                  <line
                    className="chart-grid-line"
                    x1={chart.left}
                    x2={chart.width - chart.right}
                    y1={tick.y}
                    y2={tick.y}
                  />
                  <text x="8" y={tick.y + 4}>{tick.label}</text>
                </g>
              );
            })}
            {(chart.width < 440 ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]).map((ratio) => {
              const x = chart.left + ratio * chart.plotWidth;
              return (
                <g key={ratio}>
                  <line
                    className="chart-tick"
                    x1={x}
                    x2={x}
                    y1={chart.height - chart.bottom}
                    y2={chart.height - chart.bottom + 6}
                  />
                  <text className="x-tick-label" style={{ textAnchor: ratio === 1 ? "end" : ratio === 0 ? "start" : "middle" }} x={x} y={chart.height - 18}>
                    {simulationMode === "chain"
                      ? (chart.maxT * ratio * preset.halfLife).toLocaleString(locale, { notation: "compact", maximumSignificantDigits: 3 })
                      : (chart.maxT * ratio).toLocaleString(locale, { maximumFractionDigits: 2, notation: chart.maxT > 10000 ? "compact" : "standard" })}
                  </text>
                </g>
              );
            })}
            <line
              className="chart-axis"
              x1={chart.left}
              x2={chart.width - chart.right}
              y1={chart.height - chart.bottom}
              y2={chart.height - chart.bottom}
            />
            <path
              className="theory-path"
              d={chart.theoreticalPath}
              stroke={daughterColor}
            />
            <path
              className="observed-path"
              d={chart.observedPath}
              stroke={parentColor}
            />
            {chart.observedPoints.map((point, index) => (
              <circle
                className="observed-point"
                cx={point.x}
                cy={point.y}
                fill={parentColor}
                stroke="#faf8f2"
                r="2.5"
                key={`${index}-${point.x}`}
              />
            ))}
            <text className="axis-caption" x={chart.width - chart.right} y={chart.height - 2}>
              {simulationMode === "chain"
                ? t(
                    `経過時間（${preset.unit} / ${preset.parent}基準）`,
                    `Elapsed time (${localizeUnit(preset.unit, language)} / ${presetParentName} basis)`,
                  )
                : t("経過時間（半減期 T½）", "Elapsed time (half-lives T½)")}
            </text>
          </svg>
        </div>
        <div className="stats-grid">
          <article>
            <span>{t("経過時間", "Elapsed time")}</span>
            <strong>{formatElapsed(elapsed, preset, language)}</strong>
            <small>
              {simulationMode === "chain"
                ? t(
                    `${formatHalfLives(elapsed)} × ${preset.parent}のT½`,
                    `${formatHalfLives(elapsed)} × ${presetParentName} T½`,
                  )
                : `${formatHalfLives(elapsed)} × T½`}
            </small>
          </article>
          <article>
            <span>
              {simulationMode === "chain"
                ? t("初期核種に残る原子核", "Nuclei in initial nuclide")
                : t("未壊変の原子核", "Undecayed nuclei")}
            </span>
            <strong>{remaining}<small> / {atomCount}</small></strong>
            <small>{remainingPercent.toFixed(1)}%</small>
          </article>
          <article>
            <span>
              {simulationMode === "chain"
                ? t("系列へ移った原子核", "Nuclei moved into chain")
                : t("壊変した原子核", "Decayed nuclei")}
            </span>
            <strong>{decayed}</strong>
            <small>{t("理論上は", "Expected")} {Math.round(atomCount - expected)}</small>
          </article>
        </div>

        <div className="formula">
              <span>{t("壊変の法則", "Decay law")}</span>
              <code>N(t) = N₀ · 2<sup>−t / T½</sup></code>
              <small>
                {t(
                  "半減期 T½ ごとに、親核種の数は平均で半分になります。",
                  "After each half-life T½, half of the parent nuclei remain on average.",
                )}
              </small>
            </div>
      </section>

      <NuclideGenealogy
        preset={preset}
        onSelectPreset={selectPreset}
        language={language}
      />

      <DetectorLab
        preset={preset}
        remaining={remaining}
        atomCount={atomCount}
        detectorKey={detectorKey}
        onDetectorChange={setDetectorKey}
        shieldKey={shieldKey}
        onShieldChange={setShieldKey}
        distance={detectorDistance}
        onDistanceChange={setDetectorDistance}
        thickness={shieldThickness}
        onThicknessChange={setShieldThickness}
        measurementSeconds={measurementSeconds}
        onMeasurementSecondsChange={setMeasurementSeconds}
        language={language}
      />

      <ModelDisclosure lab={decayLab} language={language} />
      <SafetyNote lab={decayLab} language={language} />

      <footer>
        <div className="footer-brand">
          <strong>PHENOMENA</strong>
          <span>FOUNDATION v1 / MONTE CARLO DECAY LAB</span>
        </div>
        <nav aria-label={t("Shymohnとプロジェクトへのリンク", "Links to Shymohn and this project")}>
          <a href="https://x.com/Shymohn" target="_blank" rel="noopener noreferrer">
            @Shymohn on X ↗
          </a>
          <a href="https://github.com/shymohn99" target="_blank" rel="noopener noreferrer">
            GitHub Profile ↗
          </a>
          <a
            href="https://shymohn99.github.io/portfolio/"
            target="_blank"
            rel="noopener noreferrer"
          >
            Shymohn Portfolio ↗
          </a>
          <a
            className="repository-link"
            href="https://github.com/shymohn99/nuclear-decay-lab"
            target="_blank"
            rel="noopener noreferrer"
          >
            View Source ↗
          </a>
        </nav>
        <p>{t("© 2026 Shymohn。ソフトウェア: MIT / 核種データ: 別条件", "© 2026 Shymohn. Software: MIT / nuclear data: separate terms.")}</p>
      </footer>
      </main>
    </>
  );
}
