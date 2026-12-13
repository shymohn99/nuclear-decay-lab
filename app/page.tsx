"use client";

import Link from "next/link";
import { DetectorGraphic } from "./components/DetectorGraphic";
import { binPulseEvents, generatePulseRun } from "./lib/nuclear-models";
import { Icon } from "./components/LabTools";
import { useRouter } from "next/navigation";
import { useEffect, useState, type PointerEvent } from "react";
import { PhenomenaHeader, usePhenomenaLanguage } from "./components/PhenomenaShell";
import OrbitalGallery from "./components/OrbitalGallery";
import { createSeededRandom, translate } from "./lib/experiment";
import { LAB_REGISTRY, labPath, localize, type LabId } from "./lib/labs";

const labCardCopy: Record<LabId, {
  purpose: { ja: string; en: string };
  time: string;
  readout: { ja: string; en: string };
}> = {
  decay: {
    purpose: { ja: "半減期が過ぎると、原子核はいくつ残る？", en: "After one half-life, how many nuclei remain?" },
    time: "3 min",
    readout: { ja: "試行ごとのばらつきと理論曲線を比べる", en: "Run particles and compare them with theory" },
  },
  atlas: {
    purpose: { ja: "壊変すると、地図のどの核種に移る？", en: "Where does a nucleus move on the map when it decays?" },
    time: "4 min",
    readout: { ja: "核種を選び、親核種と娘核種を追う", en: "Select a nuclide and follow its family" },
  },
  detector: {
    purpose: { ja: "距離や遮蔽材を変えると、検出器の反応はどう変わる？", en: "How does detector response change with distance and shielding?" },
    time: "3 min",
    readout: { ja: "仮想装置の条件を動かして比較する", en: "Change a virtual instrument and compare" },
  },
  pulse: {
    purpose: { ja: "測定を重ねると、どんなピークが見えてくる？", en: "What peaks appear as you collect more events?" },
    time: "4 min",
    readout: { ja: "一件ずつ測定し、スペクトルを描く", en: "Collect pulses and watch structure grow" },
  },
};

// (Z, N[]) near Co-60 from app/radionuclides.ts (ICRP-107). Keep the full atlas out of the home bundle.
const atlasPatch = [
  [19, [19, 21, 23, 24, 25, 26, 27]],
  [20, [21, 25, 27, 29]],
  [21, [22, 23, 25, 26, 27, 28, 29]],
  [22, [22, 23, 29, 30]],
  [23, [24, 25, 26, 27, 29, 30]],
  [24, [24, 25, 27, 31, 32]],
  [25, [26, 27, 28, 29, 31, 32]],
  [26, [26, 27, 29, 33, 34, 35, 36]],
  [27, [28, 29, 30, 31, 33, 34, 35]],
  [28, [28, 29, 31, 35, 37, 38]],
  [29, [28, 30, 31, 32, 33, 35, 37, 38, 40]],
  [30, [30, 31, 32, 33, 35, 39, 41, 42]],
  [31, [33, 34, 35, 36, 37, 39, 41, 42, 43]],
  [32, [34, 35, 36, 37, 39, 43, 45, 46]],
  [33, [35, 36, 37, 38, 39, 40, 41, 43, 44, 45, 46]],
  [34, [36, 37, 38, 39, 41, 45, 47]],
  [35, [37, 38, 39, 40, 41, 42, 43, 45, 47, 48]],
] as const;
const atlasCells = atlasPatch.map(([z, neutrons]) =>
  neutrons.map(n => `M${240 + (n - 33) * 13 - 4} ${105 - (z - 27) * 11 - 4}h8v8h-8Z`).join(""),
).join("");

const specimen = generatePulseRun({
  sourceId: "cobalt-60", detector: "scintillator", measurementSeconds: 60,
  backgroundRelativePerSecond: 3, resolutionScale: 0.8, seed: 2026,
});
const spectrum = binPulseEvents(specimen.events, specimen.maxEnergyKeV, 96);
const maxBin = Math.max(1, ...spectrum);

function makeField() {
  const random = createSeededRandom(131);
  const positions: {x:number; y:number; size:number; start:number}[] = [];
  for (let i = 0; i < 1500 && positions.length < 92; i++) {
    const x = Math.round(14 + random() * 452);
    const y = Math.round(9 + random() * 189);
    if (Math.hypot(x-240, y-105) < 76 || positions.some(p => Math.hypot(p.x-x, p.y-y) < 16)) continue;
    positions.push({x, y, size: 2 + random(), start: -6 * random()});
  }
  return positions;
}
const nuclei = makeField();

function LabPreview({ id }: Readonly<{ id: LabId }>) {
  if (id === "decay") return (
    <div className="lab-preview lab-preview--decay" aria-hidden="true">
      <svg viewBox="0 0 480 210">
        <defs>
          <radialGradient id="sample-glow"><stop stopColor="white" stopOpacity=".94"/><stop offset=".25" stopColor="#ff896d" stopOpacity=".55"/><stop offset="1" stopColor="#ff5656" stopOpacity="0"/></radialGradient>
          <radialGradient id="sample-blue"><stop stopColor="white"/><stop offset=".28" stopColor="#63edff" stopOpacity=".55"/><stop offset="1" stopColor="#32aaff" stopOpacity="0"/></radialGradient>
        </defs>
        {nuclei.map(({x,y,size,start}, i) => (
          <g key={i} className="ion" style={{animationDelay: start.toFixed(2)+"s"}}>
            <circle cx={x} cy={y} r={+(size*4.9).toFixed(2)} fill={i%3 ? "url(#sample-glow)" : "url(#sample-blue)"}/>
            <circle cx={x} cy={y} r={+size.toFixed(2)} fill={i%3 ? "#fff0d8" : "#b9faff"}/>
          </g>
        ))}
        <g transform="translate(240,105)">
          <circle r="66" stroke="#6788bd" strokeWidth="4" strokeDasharray="1 4" fill="none"/>
          <circle r="59" fill="#091229" stroke="#73deff" strokeWidth="2"/>
          <circle r="59" fill="none" stroke="#ff7369" strokeWidth="3" strokeDasharray="248 371" transform="rotate(-90)"/>
          <text fontSize="36" x="0" y="10" fill="white" textAnchor="middle" fontWeight="620">¹³¹I</text>
          <text fontSize="15" x="0" y="35" fill="#99b2d5" textAnchor="middle">β⁻</text>
        </g>
      </svg>
    </div>
  );
  if (id === "atlas") return (
    <div className="lab-preview lab-preview--atlas" aria-hidden="true">
      <svg viewBox="0 0 480 210">
        <path d="M240 4V206M20 105H460" stroke="#84dcef" opacity=".54" strokeDasharray="3 5"/>
        <path d={atlasCells} fill="currentColor" fillOpacity=".65"/>
        <circle className="cell-ping" cx="240" cy="105" r="16" fill="none" stroke="#78dbff" strokeWidth="2"/>
        <circle cx="240" cy="105" r="8" fill="#ffe1a6" stroke="#fff" strokeWidth="2"/>
        <g transform="translate(265 118)">
          <rect width="111" height="41" rx="6" fill="#17396b" stroke="#73adf2"/>
          <text x="55" y="28" textAnchor="middle" fill="white" fontSize="22" fontWeight="660">Co-60</text>
        </g>
        <g fontSize="15" fontWeight="600" fill="#9db8dc"><text x="36" y="28">Z</text><text x="429" y="190">N</text></g>
      </svg>
    </div>
  );
  if (id === "detector") return (
    <div className="lab-preview lab-preview--detector" aria-hidden="true">
      <DetectorGraphic distanceCm={82} hasShield thicknessMm={10} transmission={0.65}/>
    </div>
  );
  return (
    <div className="lab-preview lab-preview--pulse" aria-hidden="true">
      <svg viewBox="0 0 480 210">
        <defs><linearGradient id="pulse-fill" x2="0" y2="1"><stop stopColor="#d4caff"/><stop offset="1" stopColor="#747bff"/></linearGradient></defs>
        <text x="32" y="40" fill="#dcd5ff" fontSize="20" fontWeight="620">Co-60</text>
        <text x="32" y="64" fill="#a2afd1" fontSize="14">{specimen.source.peaks.map(peak => peak.energyKeV).join(" / ")} keV</text>
        <path d="M30 180H450" stroke="#6186b9"/>
        {specimen.source.peaks.map(peak => {
          const x = 30 + peak.energyKeV * 420 / specimen.maxEnergyKeV;
          return <path key={peak.energyKeV} d={`M${x} 24V180`} stroke="#e0d6ff" opacity=".52" strokeDasharray="3 5"/>;
        })}
        {spectrum.map((count,index) => {
          const h = Math.round(count / maxBin * 142);
          return <rect key={index} className="bin" x={30+index*4.375} y={180-h} width="3.45" height={h} rx="1.3"
            fill="url(#pulse-fill)" style={{ animationDelay: `-${index%7 * 90}ms` }}/>;
        })}
      </svg>
    </div>
  );
}

export default function PhenomenaHome() {
  const [language, setLanguage] = usePhenomenaLanguage();
  const [activeLab, setActiveLab] = useState<LabId | null>(null);
  const [pinnedLab, setPinnedLab] = useState<LabId | null>(null);
  const router = useRouter();

  useEffect(() => {
    const legacyTargets: Record<string, string> = {
      "#simulator": "/labs/decay",
      "#detector-lab": "/labs/detector",
      "#genealogy": "/labs/atlas",
    };
    const legacyTarget = legacyTargets[window.location.hash];
    if (legacyTarget) router.replace(`${legacyTarget}${window.location.search}`);
  }, [router]);

  const activateFromPointer = (event: PointerEvent<HTMLElement>, id: LabId) => {
    if (event.pointerType === "mouse" || event.pointerType === "pen" || event.pointerType === "touch") {
      setActiveLab(id);
    }
  };

  return (
    <div className="phenomena-app phenomena-home home-index">
      <a className="skip-link" href="#labs">{translate(language, "Labを選ぶ", "Skip to labs")}</a>
      <PhenomenaHeader language={language} onLanguageChange={setLanguage}>
        <a href="#labs">{translate(language, "実験一覧", "Labs")}</a>
        <Link href="/about">{translate(language, "モデル解説", "About")}</Link>
        <a href="https://shymohn99.github.io/portfolio/">Portfolio <span aria-hidden="true">↗</span></a>
      </PhenomenaHeader>

      <main>
        <section className="home-hero" aria-labelledby="home-title">
          <div className="home-hero__copy">
            <p className="collection-label">Nuclear Collection</p>
            <h1 id="home-title">Phenomena<span>.</span></h1>
            <p className="intro-text">
              {translate(language, "原子核の壊変から、放射線の検出まで。", "From nuclear decay to radiation detection.")}<br />
              {translate(language, "4つの実験で、目に見えない現象を観察しよう。", "Explore invisible phenomena in four interactive labs.")}
            </p>
            <Link className="first-lab" href="/labs/decay">
              {translate(language, "壊変実験を始める", "Start Decay Lab")}
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <path d="M4 12h16m-7-7 7 7-7 7" />
              </svg>
            </Link>
          </div>
          <a className="labs-scroll" href="#labs">
            <svg viewBox="0 0 18 27" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
              <path d="M9 1v24m-7-7 7 7 7-7" />
            </svg>
            {translate(language, "実験一覧", "Explore labs")}
          </a>
          <OrbitalGallery language={language} />
        </section>

        <section className="home-labs" id="labs" aria-labelledby="labs-title">
          <div className="home-section-heading">
            <h2 id="labs-title">Labs<span>.</span></h2>
            <p>{translate(language, "何を観察しますか？", "What will you observe?")}</p>
          </div>

          <div className="home-lab-grid" role="group" aria-label={translate(language, "実験を選択", "Select a lab")}>
            {LAB_REGISTRY.map((lab) => {
              const copy = labCardCopy[lab.id];
              const isActive = (pinnedLab ?? activeLab) === lab.id;
              return (
                <article
                  className={`home-lab-card home-lab-card--${lab.id}${isActive ? " is-active" : ""}`}
                  key={lab.id}
                  onPointerEnter={(event) => activateFromPointer(event, lab.id)}
                  onPointerDown={(event) => activateFromPointer(event, lab.id)}
                  onFocusCapture={() => setActiveLab(lab.id)}
                  onPointerLeave={() => setActiveLab(null)}
                  onBlur={() => setActiveLab(null)}
                >
                  <div className="home-lab-card__head">
                    <span>LAB {lab.labNumber}</span>
                    <span>{localize(language, lab.discipline)}</span>
                  </div>
                  <figure className="home-lab-card__preview">
                    <LabPreview id={lab.id} />
                    <figcaption className="home-lab-card__readout">
                      <i aria-hidden="true" />
                      {translate(language, copy.readout.ja, copy.readout.en)}
                    </figcaption>
                    <button
                      className="home-lab-card__preview-trigger"
                      type="button"
                      aria-label={`${localize(language, lab.title)} — ${translate(language, "プレビューを再生", "Wake preview")}`}
                      onFocus={() => setActiveLab(lab.id)}
                      aria-pressed={pinnedLab === lab.id}
                      title={pinnedLab === lab.id ? translate(language, "プレビューを停止", "Stop preview") : translate(language, "プレビューを再生", "Play preview")}
                      onClick={() => {
                        setActiveLab(null);
                        setPinnedLab(pinnedLab === lab.id ? null : lab.id);
                      }}
                      onKeyDown={event => {
                        if (event.key === "Escape") { setActiveLab(null); setPinnedLab(null); }
                      }}
                    ><Icon name={pinnedLab === lab.id ? "pause" : "play"} /></button>
                  </figure>
                  <div className="home-lab-card__body">
                    <h3>{localize(language, lab.title)}</h3>
                    <p>{translate(language, copy.purpose.ja, copy.purpose.en)}</p>
                    <div className="home-lab-card__time">
                      <span>{translate(language, "目安", "Duration")}</span>
                      <strong>{copy.time}</strong>
                    </div>
                  </div>
                  <Link
                    className="home-lab-card__action"
                    href={labPath(lab)}
                    aria-label={`${localize(language, lab.title)} — ${translate(language, "Labを開く", "Open lab")}`}
                  >
                    <span>{translate(language, "実験を開く", "Open lab")}</span>
                    <b aria-hidden="true">↗</b>
                  </Link>
                </article>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="phenomena-footer">
        <div><strong>PHENOMENA</strong><span>© 2026 Shymohn</span></div>
        <p><a href="https://shymohn99.github.io/portfolio/#works">{translate(language, "制作者と作品について", "About the creator and the project")} <span aria-hidden="true">↗</span></a></p>
        <Link href="/about">{translate(language, "モデル解説", "About the models")} <span aria-hidden="true">→</span></Link>
      </footer>
    </div>
  );
}
