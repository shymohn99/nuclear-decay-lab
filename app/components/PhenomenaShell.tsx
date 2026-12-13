"use client";

import Link from "next/link";
import { Icon } from "./LabTools";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { clearExperimentState, experimentStorageKey, loadExperimentState, saveExperimentState, translate } from "../lib/experiment";
import { LAB_REGISTRY, labPath, localize, type LabManifest, type Language } from "../lib/labs";

const LANGUAGE_KEY = "phenomena-language";

export function usePhenomenaLanguage(): [Language, (next: Language) => void] {
  const [language, setLanguage] = useState<Language>("ja");

  useEffect(() => {
    let timer: number | undefined;
    try {
      const saved = window.localStorage.getItem(LANGUAGE_KEY);
      if (saved === "ja" || saved === "en") {
        timer = window.setTimeout(() => setLanguage(saved), 0);
      }
    } catch {
      // Language still works for the current visit when storage is unavailable.
    }
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const update = (next: Language) => {
    setLanguage(next);
    try {
      window.localStorage.setItem(LANGUAGE_KEY, next);
    } catch {
      // Persistence is optional.
    }
  };

  return [language, update];
}

export function useReducedMotion(): boolean {
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  return reducedMotion;
}

function ThemeButton({ language }: { language: Language }) {
  const [light, setLight] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setLight(document.documentElement.dataset.theme === "light"), 0);
    return () => window.clearTimeout(timer);
  }, []);
  const toggle = () => {
    const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    setLight(next === "light");
    try { window.localStorage.setItem("phenomena-theme", next); } catch { /* Optional preference */ }
  };
  return (
    <button type="button" className="appearance" onClick={toggle}
      aria-pressed={light} aria-label={translate(language, "ライトモード", "Light mode")}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <g className="sun">
          <circle cx="12" cy="12" r="4.5" />
          <path d="M12 1v2.5M12 20.5V23M1 12h2.5M20.5 12H23M4.2 4.2 6 6M18 18l1.8 1.8M4.2 19.8 6 18M18 6l1.8-1.8" />
        </g>
        <path className="moon" d="M20.9 14.1A9.2 9.2 0 0 1 9.9 3.1a9.1 9.1 0 1 0 11 11Z" />
      </svg>
    </button>
  );
}

export function PhenomenaHeader({ language, onLanguageChange, currentLab, children }: Readonly<{
  language: Language;
  onLanguageChange: (next: Language) => void;
  currentLab?: LabManifest;
  children?: ReactNode;
}>) {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLButtonElement>(null);
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !menu.current?.closest("header")?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [open]);
  useEffect(() => {
    if (open) nav.current?.querySelector("a")?.focus();
  }, [open]);

  return (
    <header className="phenomena-header" onKeyDown={event => {
      if (open && event.key === "Escape") {
        setOpen(false);
        menu.current?.focus();
      }
    }} onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <Link className="site-brand" href="/" aria-label="Phenomena home">
        <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
          {[0, 60, 120].map(angle => <ellipse key={angle} cx="24" cy="24" rx="22" ry="8.5" transform={`rotate(${angle - 15} 24 24)`} />)}
          <circle cx="24" cy="24" r="3.4" fill="currentColor" stroke="none" />
        </svg>
        Phenomena
      </Link>
      <nav className="site-nav" id="navigation" ref={nav} data-open={open}
        onClick={() => setOpen(false)} aria-label={translate(language, "Labナビゲーション", "Lab navigation")}>
        {children ?? <>
          {LAB_REGISTRY.map(lab => (
            <Link href={labPath(lab)} key={lab.id} aria-current={currentLab?.id === lab.id ? "page" : undefined}>
              {lab.id === "atlas" ? "Atlas" : lab.title.en.replace(" Lab", "")}
            </Link>
          ))}
          <Link href={currentLab ? `/about#${currentLab.id}` : "/about"}>{translate(language, "モデル解説", "Models")}</Link>
        </>}
      </nav>
      <div className="site-tools">
        <div className="locale" role="group" aria-label={translate(language, "表示言語", "Display language")}>
          <button type="button" aria-label="日本語" aria-pressed={language === "ja"} onClick={() => onLanguageChange("ja")}>JP</button>
          <span aria-hidden="true">/</span>
          <button type="button" aria-label="English" aria-pressed={language === "en"} onClick={() => onLanguageChange("en")}>EN</button>
        </div>
        <ThemeButton language={language} />
        <button type="button" className="nav-toggle" ref={menu} aria-expanded={open} aria-controls="navigation"
          onClick={() => setOpen(!open)} aria-label={translate(language, "メニュー", "Menu")}>
          <svg viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
            <path d={open ? "M5 5l14 14M5 19 19 5" : "M2 8h20M2 16h20"} />
          </svg>
        </button>
      </div>
    </header>
  );
}

export function LabMeta({ lab, language }: Readonly<{ lab: LabManifest; language: Language }>) {
  const datasetDisplay = lab.datasets.map((dataset) => localize(language, dataset.display)).join(" / ");
  const datasetDetail = lab.datasets.map((dataset) => dataset.version).join(" / ");
  return (
    <aside className="lab-meta" aria-label={translate(language, "Labメタデータ", "Lab metadata")}>
      <div><span>{translate(language, "分野", "FIELD")}</span><strong>{localize(language, lab.discipline)}</strong></div>
      <div><span>{translate(language, "状態", "STATUS")}</span><strong>Foundation v1</strong></div>
      <div><span>{translate(language, "データ", "DATA")}</span><strong title={datasetDetail}>{datasetDisplay}</strong></div>
    </aside>
  );
}

export function SafetyNote({ lab, language }: Readonly<{ lab: LabManifest; language: Language }>) {
  return (
    <section className="safety-note" aria-labelledby={`${lab.id}-safety-title`}>
      <div>
        <p className="eyebrow">{translate(language, "使用上の境界", "USE BOUNDARY")}</p>
        <h2 id={`${lab.id}-safety-title`}>{translate(language, "教育用の実験器具であり、安全判断の器具ではありません", "An educational instrument, not a safety instrument")}</h2>
      </div>
      <div>
        {lab.safety.map((note) => <p key={note.en}>{localize(language, note)}</p>)}
        {lab.constraints.slice(0, 1).map((note) => <p key={note.en}>{localize(language, note)}</p>)}
      </div>
    </section>
  );
}

export function ModelDisclosure({ lab, language }: Readonly<{ lab: LabManifest; language: Language }>) {
  return (
    <details className="model-disclosure">
      <summary>{translate(language, "モデル、データ、出典、制約を確認", "Inspect model, data, sources, and limits")}</summary>
      <div className="model-disclosure-grid">
        <section>
          <h3>{translate(language, "仮定", "Assumptions")}</h3>
          <ul>{lab.assumptions.map((item) => <li key={item.en}>{localize(language, item)}</li>)}</ul>
        </section>
        <section>
          <h3>{translate(language, "制約", "Constraints")}</h3>
          <ul>{lab.constraints.map((item) => <li key={item.en}>{localize(language, item)}</li>)}</ul>
        </section>
        <section>
          <h3>{translate(language, "データ", "Data")}</h3>
          <ul>{lab.datasets.map((item) => <li key={item.id}><strong>{item.version}</strong><br />{item.sourceHref ? <Link className="provenance-link" href={item.sourceHref} target="_blank" rel="noreferrer">{item.source} <span aria-hidden="true">↗</span><span className="visually-hidden">{translate(language, "（新しいタブで開きます）", " (opens in a new tab)")}</span></Link> : item.source}<br />{item.licenseHref ? <Link className="provenance-link" href={item.licenseHref} target="_blank" rel="noreferrer"><small>{item.license} <span aria-hidden="true">↗</span><span className="visually-hidden">{translate(language, "（新しいタブで開きます）", " (opens in a new tab)")}</span></small></Link> : <small>{item.license}</small>}</li>)}</ul>
        </section>
        <section>
          <h3>{translate(language, "引用とライセンス", "Citations and licenses")}</h3>
          <ul>{[...lab.citations, ...lab.licenses].map((item) => <li key={item}>{item}</li>)}</ul>
        </section>
      </div>
    </details>
  );
}

export function LabStateTools<T>({ lab, language, state, onRestore, restoreOnMount = true }: Readonly<{
  lab: LabManifest;
  language: Language;
  state: T;
  onRestore: (next: T, automatic?: boolean) => void;
  restoreOnMount?: boolean;
}>) {
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [stateStatus, setStateStatus] = useState<[string, string] | null>(null);
  const restoreRef = useRef(onRestore);
  const autoRestore = useRef(restoreOnMount);
  const t = (ja: string, en: string) => translate(language, ja, en);

  useEffect(() => { restoreRef.current = onRestore; }, [onRestore]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const saved = loadExperimentState<T>(lab.stateKey);
      if (!saved) return;
      setSavedAt(saved.savedAt);
      if (autoRestore.current) {
        restoreRef.current(saved.state, true);
        setStateStatus(["保存した条件を読み込みました", "Loaded saved settings"]);
      }
    }, 0);
    const sync = (event: StorageEvent) => {
      if (event.key && event.key !== experimentStorageKey(lab.stateKey)) return;
      const next = loadExperimentState<T>(lab.stateKey);
      setSavedAt(next?.savedAt ?? null);
      setStateStatus(null);
      setConfirmClear(false);
    };
    window.addEventListener("storage", sync);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("storage", sync);
    };
  }, [lab.stateKey]);

  function save() {
    const saved = saveExperimentState(lab.stateKey, state);
    if (saved) setSavedAt(saved.savedAt);
    setConfirmClear(false);
    setStateStatus(saved ? ["この端末に条件を保存しました", "Settings saved on this device"]
      : ["保存できませんでした。ブラウザの保存設定をご確認ください。", "Storage unavailable. Check browser settings."]);
  }

  function restore() {
    const saved = loadExperimentState<T>(lab.stateKey);
    setConfirmClear(false);
    setSavedAt(saved?.savedAt ?? null);
    if (!saved) {
      setStateStatus(["保存した条件を読み込めませんでした", "Saved settings unavailable"]);
      return;
    }
    onRestore(saved.state);
    setStateStatus(["保存した条件を復元しました", "Settings restored"]);
  }

  function clear() {
    const cleared = clearExperimentState(lab.stateKey);
    if (cleared) setSavedAt(null);
    setConfirmClear(false);
    setStateStatus(cleared ? ["保存した条件を消去しました", "Saved settings cleared"]
      : ["消去できませんでした", "Could not clear saved settings"]);
  }

  return (
    <div className="lab-state-tools" role="group" aria-label={t("実験状態", "Experiment state")}>
      <button type="button" onClick={save}>{t("条件を保存", "Save settings")}</button>
      <button type="button" onClick={restore} disabled={!savedAt}>{t("復元", "Restore")}</button>
      {savedAt && !confirmClear && (
        <button type="button" onClick={() => setConfirmClear(true)}>{t("保存を消去", "Clear saved")}</button>
      )}
      {confirmClear && (
        <div className="confirm-clear">
          <span>{t("保存した条件を消去しますか？", "Clear the saved settings?")}</span>
          <button type="button" onClick={() => setConfirmClear(false)}>{t("キャンセル", "Cancel")}</button>
          <button type="button" onClick={clear}>{t("消去する", "Confirm clear")}</button>
        </div>
      )}
      <p role="status" aria-atomic="true">
        {stateStatus ? t(...stateStatus) : savedAt ? t("保存済み", "Saved") : ""}
        {savedAt && <time dateTime={savedAt}> {new Date(savedAt).toLocaleString(language === "ja" ? "ja-JP" : "en-US")}</time>}
      </p>
    </div>
  );
}

const guides = {
  decay: [
    ["放射性壊変を観察し、半減期ごとに残る原子核の数を比べます。", "Watch nuclei decay and compare how many remain after each half-life."],
    ["「核種を変更」で調べたい核種を選びます。粒子の色が変わると、壊変が起きた印です。", "Choose a nuclide. A dot changes color when its nucleus decays."],
    ["「1 T½」で半減期が1回経過した時点に移動します。親核種はいくつ残りましたか？", "Select 1 T½ to pause after one half-life. How many parent nuclei remain?"],
    ["グラフで理論曲線と比べます。リセットで別の試行、同じシードで再生すると同じ試行を観察できます。", "Compare your run with the theory curve. Reset for a new trial or replay the same seed."],
  ],
  atlas: [
    ["核種を検索して、壊変の前後のつながりをたどります。", "Find a nuclide and trace its parent and daughter."],
    ["元素名、記号、壊変の種類から検索します。例は「ウラン238」「131I」「β⁻」です。", "Search by element, symbol or decay mode, such as Uranium-238, 131I or β⁻."],
    ["地図の点を選び、＋で周辺を拡大します。横軸は中性子数、縦軸は陽子数です。", "Choose a point and zoom in with +. The axes show neutron and proton counts."],
    ["「系譜を見る」で親核種や娘核種をたどり、選択した核種をDecay Labで観察できます。", "Open Family to explore related nuclides, then take your selection to Decay Lab."],
  ],
  detector: [
    ["条件を変えながら、3種類の検出器の反応を比較します。", "Compare three detectors as you change the experiment settings."],
    ["代表核種と検出器を選ぶと、選択した装置の値が表示されます。", "Choose a source and detector to see its response."],
    ["距離や遮蔽材を一つずつ変え、棒の長さと数値の変化を観察します。", "Change distance or material one at a time and watch the numerical response."],
    ["比較グラフの行から検出器を切り替えられます。数値は教育用の相対値です。", "Select a comparison bar to switch detectors. These are relative model values."],
  ],
  pulse: [
    ["イベントを積み重ねて、スペクトルのピークが現れる様子を観察します。", "See peaks emerge as the spectrum fills one event at a time."],
    ["「蓄積を開始」で再生します。「1件進める」でイベントを個別に確認できます。", "Start accumulation or step through individual events."],
    ["スペクトルの棒を選ぶと、そのエネルギー区間の件数を確認できます。", "Select a bar to inspect the count in that energy bin."],
    ["検出器や分解能を変えて、ピークの広がりを比べます。条件を変えると新しい試行になります。", "Change the detector or resolution to start a new trial and compare peak widths."],
  ],
} as const;

export function LabTitle({ lab, language, onGuideChange }: { lab: LabManifest; language: Language; onGuideChange?: (open: boolean) => void }) {
  const guide = useRef<HTMLDialogElement>(null);
  const copy = guides[lab.id];
  const t = (ja: string, en: string) => translate(language, ja, en);
  return <section className="lab-intro" aria-labelledby="page-title">
    <div className="intro-heading">
      <h1 id="page-title">{localize(language, lab.title)}</h1>
      <span className="lab-index">LAB {lab.labNumber}</span>
    </div>
    <p>{t(copy[0][0], copy[0][1])}</p>
    <div className="intro-actions">
      <Link href="/#labs" className="all-labs"><Icon name="grid"/>{t("実験一覧", "All labs")}</Link>
      <button type="button" className="open-guide" aria-haspopup="dialog" onClick={() => { guide.current?.showModal(); onGuideChange?.(true); }}>
        <Icon name="help"/>{t("使い方", "How to use")}
      </button>
    </div>
    <dialog className="lab-dialog quick-guide" ref={guide} aria-labelledby="guide-title" onClose={() => onGuideChange?.(false)}
      onClick={e => { if (e.target === e.currentTarget) guide.current?.close(); }}>
      <div className="guide-inner">
        <header><h2 id="guide-title">{localize(language, lab.title)} {t("の使い方", "guide")}</h2>
          <button className="dialog-close" type="button" aria-label={t("閉じる", "Close")} onClick={() => guide.current?.close()}><Icon name="close"/></button>
        </header>
        <ol>{copy.slice(1).map(([ja, en], i) => <li key={en}><span>0{i + 1}</span>{t(ja, en)}</li>)}</ol>
        <LabMeta lab={lab} language={language}/>
        <Link href={"/about#" + lab.id}>{t("モデルの詳細と出典", "Model and sources")} <Icon name="next"/></Link>
      </div>
    </dialog>
  </section>;
}

export function LabLayout({ lab, language, onLanguageChange, onGuideChange, children }: Readonly<{
  onGuideChange?: (open: boolean) => void;
  lab: LabManifest;
  language: Language;
  onLanguageChange: (next: Language) => void;
  children: ReactNode;
}>) {
  return (
    <div className="phenomena-app lab-page" data-lab={lab.id}>
      <a className="skip-link" href="#lab-main">{translate(language, "本文へ移動", "Skip to lab content")}</a>
      <PhenomenaHeader language={language} onLanguageChange={onLanguageChange} currentLab={lab} />
      <main id="lab-main" tabIndex={-1}>
        <LabTitle lab={lab} language={language} onGuideChange={onGuideChange} />
        {children}
        <ModelDisclosure lab={lab} language={language} />
        <SafetyNote lab={lab} language={language} />
      </main>
      <footer className="phenomena-footer">
        <div><strong>PHENOMENA</strong><span>FOUNDATION v1 / NUCLEAR COLLECTION</span></div>
        <p>{translate(language, "端末内で動く、小さく検証できる科学の実験器具。", "Small, inspectable scientific instruments that run on your device.")}</p>
        <Link href="/#labs">{translate(language, "Labカタログへ", "Back to Lab catalogue")} →</Link>
      </footer>
    </div>
  );
}
