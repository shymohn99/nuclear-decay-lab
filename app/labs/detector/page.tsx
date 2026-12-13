"use client";

import Link from "next/link";
import { Workbench, Icon } from "../../components/LabTools";
import { useCallback, useEffect, useMemo, useState } from "react";
import { LabLayout, LabStateTools, usePhenomenaLanguage } from "../../components/PhenomenaShell";
import { downloadCsv, experimentProvenanceRows, readExperimentQuery, replaceExperimentQuery, translate } from "../../lib/experiment";
import { readSharedSettings, DETECTOR_MODELS, SHIELD_MODELS, computeDetectorResponse, type DetectorKey, type ShieldKey } from "../../lib/nuclear-models";
import { getLab, localize } from "../../lib/labs";

type DetectorState = {
  sourceId: "cesium-137" | "cobalt-60" | "iodine-131";
  detector: DetectorKey;
  distanceCm: number;
  shield: ShieldKey;
  thicknessMm: number;
  measurementSeconds: number;
};

const detectorLab = getLab("detector");
const defaultState: DetectorState = {
  sourceId: "cesium-137",
  detector: "scintillator",
  distanceCm: 25,
  shield: "none",
  thicknessMm: 2,
  measurementSeconds: 10,
};

const sources = [
  { id: "cesium-137" as const, label: { ja: "セシウム137", en: "Cesium-137" }, radiation: "gamma" as const, intensity: 1, note: { ja: "代表的なγ線源の形", en: "Representative gamma-source shape" } },
  { id: "cobalt-60" as const, label: { ja: "コバルト60", en: "Cobalt-60" }, radiation: "gamma" as const, intensity: 0.92, note: { ja: "β⁻壊変に続くγ線を含む教育用表現", en: "Teaching representation including associated gamma lines" } },
  { id: "iodine-131" as const, label: { ja: "ヨウ素131", en: "Iodine-131" }, radiation: "gamma" as const, intensity: 0.72, note: { ja: "代表γ線を使う教育用表現", en: "Teaching representation using a representative gamma line" } },
] as const;

export default function DetectorLabPage() {
  const [language, setLanguage] = usePhenomenaLanguage();
  const [state, setState] = useState<DetectorState>(defaultState);
  const [route] = useState(() => typeof window === "undefined" ? "" : window.location.search);
  const routeSource = readExperimentQuery(route, "source");
  const requestedRouteSource = sources.find(source => source.id === routeSource)?.id ?? null;
  const updateSettings = useCallback((next: DetectorState, automatic = false) => {
    setState(next);
    if (!automatic) replaceExperimentQuery("source", next.sourceId, { detector: next.detector, seconds: String(next.measurementSeconds) });
  }, []);
  const restoreState = useCallback((next: DetectorState, automatic = false) => {
    if (!next || typeof next !== "object") return;
    const clamp = (value: number, min: number, max: number, fallback: number) => Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
    updateSettings({
      sourceId: sources.some((source) => source.id === next.sourceId) ? next.sourceId : defaultState.sourceId,
      detector: Object.prototype.hasOwnProperty.call(DETECTOR_MODELS, next.detector) ? next.detector : defaultState.detector,
      distanceCm: 5 * Math.round(clamp(next.distanceCm, 5, 100, defaultState.distanceCm) / 5),
      shield: Object.prototype.hasOwnProperty.call(SHIELD_MODELS, next.shield) ? next.shield : defaultState.shield,
      thicknessMm: Math.round(clamp(next.thicknessMm, 0, 20, defaultState.thicknessMm)),
      measurementSeconds: Math.round(clamp(next.measurementSeconds, 1, 60, defaultState.measurementSeconds)),
    }, automatic);
  }, [updateSettings]);

  useEffect(() => {
    if (!requestedRouteSource) return;
    const timer = window.setTimeout(() => {
      setState(current => ({ ...current, ...readSharedSettings(route), sourceId: requestedRouteSource }));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [requestedRouteSource, route]);

  function selectSource(sourceId: DetectorState["sourceId"]) {
    updateSettings({ ...state, sourceId });
  }
  const source = sources.find((item) => item.id === state.sourceId) ?? sources[0];
  const detector = DETECTOR_MODELS[state.detector];
  const shield = SHIELD_MODELS[state.shield];
  const response = useMemo(() => computeDetectorResponse({
    detector: state.detector,
    radiation: source.radiation,
    sourceIntensity: source.intensity,
    distanceCm: state.distanceCm,
    shield: state.shield,
    thicknessMm: state.thicknessMm,
    measurementSeconds: state.measurementSeconds,
  }), [source, state]);
  const comparisons = (Object.keys(DETECTOR_MODELS) as DetectorKey[]).map(key => ({
    key,
    signal: computeDetectorResponse({
      ...state, detector: key, radiation: source.radiation, sourceIntensity: source.intensity,
    }).relativeSignalPerSecond,
  }));
  const sourceX = 55 + (100 - state.distanceCm) * 2.25;
  const maximumSignal = Math.max(...comparisons.map(item => item.signal), Number.EPSILON);
  const format = (value: number, digits = 1) => value.toLocaleString(language === "ja" ? "ja-JP" : "en-US",
    value > 0 && value < .1 ? { maximumSignificantDigits: 2 } : { maximumFractionDigits: digits });

  return (
    <LabLayout lab={detectorLab} language={language} onLanguageChange={setLanguage}>
      <section className="detector-workbench" aria-labelledby="detector-workbench-title">
        <div className="visually-hidden"><h2 id="detector-workbench-title">{translate(language, "比較実験", "Comparison experiment")}</h2></div>
        <Workbench type="detector" language={language}
          summary={`${localize(language, source.label)} · ${detector.shortName} · ${state.measurementSeconds} ${translate(language, "秒", "s")}`}
          notice={translate(language, "ここでの数値は校正済みの計数率ではなく、条件を変えたときの相対的な期待値です。", "The values here are relative expectations under changed conditions, not calibrated count rates.")}
          settings={<>
            <fieldset><legend>{translate(language, "代表核種", "Representative nuclide")}</legend><div className="source-options">{sources.map((item) => <button type="button" key={item.id} aria-pressed={state.sourceId === item.id} onClick={() => selectSource(item.id)}><strong>{localize(language, item.label)}</strong></button>)}</div><p className="setting-hint">{localize(language, source.note)}</p></fieldset>
            <fieldset><legend>{translate(language, "検出器の性質", "Detector characteristic")}</legend><div className="detector-options">{(Object.keys(DETECTOR_MODELS) as DetectorKey[]).map((key) => { const item = DETECTOR_MODELS[key]; return <button type="button" key={key} aria-pressed={state.detector === key} onClick={() => updateSettings({ ...state, detector: key })}><span>{item.shortName}</span><strong>{localize(language, item.name)}</strong></button>; })}</div><p className="setting-hint">{localize(language, detector.description)}</p></fieldset>
            <label className="detector-range"><span>{translate(language, "線源からの距離", "Distance from source")}<output>{state.distanceCm} cm</output></span><input aria-label={translate(language, "線源からの距離", "Distance from source")} type="range" min="5" max="100" step="5" value={state.distanceCm} onChange={(event) => setState((current) => ({ ...current, distanceCm: Number(event.target.value) }))} /></label>
            <fieldset><legend>{translate(language, "遮蔽材", "Shielding")}</legend><div className="shield-options">{(Object.keys(SHIELD_MODELS) as ShieldKey[]).map((key) => { const item = SHIELD_MODELS[key]; return <button type="button" key={key} aria-pressed={state.shield === key} onClick={() => setState((current) => ({ ...current, shield: key }))}><b>{item.symbol}</b><span>{language === "ja" && key === "aluminum" ? "アルミ" : localize(language, item.name)}</span></button>; })}</div></fieldset>
            <label className="detector-range"><span>{translate(language, "遮蔽厚", "Shield thickness")}<output>{state.shield === "none" ? "—" : `${state.thicknessMm} mm`}</output></span><input aria-label={translate(language, "遮蔽厚", "Shield thickness")} type="range" min="0" max="20" step="1" disabled={state.shield === "none"} value={state.thicknessMm} onChange={(event) => setState((current) => ({ ...current, thicknessMm: Number(event.target.value) }))} /></label>
            <label className="detector-range"><span>{translate(language, "測定時間", "Measurement time")}<output>{state.measurementSeconds} {translate(language, "秒", "s")}</output></span><input aria-label={translate(language, "測定時間", "Measurement time")} type="range" min="1" max="60" step="1" value={state.measurementSeconds} onChange={(event) => updateSettings({ ...state, measurementSeconds: Number(event.target.value) })} /></label>
            <button type="button" className="set-defaults" onClick={() => updateSettings(defaultState)}>
              {translate(language, "初期条件に戻す", "Reset settings")}
            </button>
            <LabStateTools lab={detectorLab} language={language} state={state} onRestore={restoreState} restoreOnMount={!requestedRouteSource} />
          </>}>
            <div className="apparatus-view">
            <div className="instrument-caption"><span>{translate(language, "線源", "Source")}</span><span>{translate(language, "検出器", "Detector")}</span></div>
            <div className="instrument-names"><strong>{localize(language, source.label)}</strong><strong>{detector.shortName}</strong></div>
            <svg viewBox="0 0 610 146" role="img" aria-label={translate(language,
              `${localize(language, source.label)}から${state.distanceCm} cm、${localize(language, shield.name)}、${localize(language, detector.name)}の配置の模式図`,
              `Schematic with ${localize(language, source.label)}, ${state.distanceCm} cm, ${localize(language, shield.name)} and ${localize(language, detector.name)}`)}>
              <defs>
                <radialGradient id="source-halo"><stop stopColor="#ffca86" stopOpacity=".6"/><stop offset="1" stopColor="#ff923c" stopOpacity="0"/></radialGradient>
                <linearGradient id="sensor-metal" x2="0" y2="1"><stop stopColor="#384d75"/><stop offset=".48" stopColor="#192845"/><stop offset="1" stopColor="#111e37"/></linearGradient>
                <pattern id="screen-hatch" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M-1 1l2-2M0 6l6-6M5 7l2-2" stroke="#bbd3fc" strokeOpacity=".45" /></pattern>
              </defs>
              <g transform={`translate(${sourceX} 64)`}>
                <circle r="49" fill="url(#source-halo)"/>
                {[0,60,120].map(a => <ellipse key={a} rx="35" ry="13" transform={`rotate(${a})`} fill="none" stroke="#ffc78a" strokeWidth="1.3"/>)}
                <circle r="7" fill="#ffe0ba"/>
              </g>
              <g stroke="#86bdff" strokeLinecap="round">
                {[-1,0,1].map(i => <g key={i} opacity={i === 0 ? 1 : .6}>
                  <path className="signal-ray" d={`M${sourceX + 38} ${64+i*3} L329 ${64+i*15}`} strokeWidth="2" />
                  <path className="signal-ray" opacity={response.transmission} d={`M331 ${64+i*15} L473 ${64+i*22}`} strokeWidth="2"/>
                </g>)}
              </g>
              {state.shield !== "none" && <g transform={`translate(${330-(4+state.thicknessMm*.65)},14)`}>
                <rect width={8+state.thicknessMm*1.3} height="101" rx="2" fill="#324561" stroke="#acc1e6"/>
                <rect width={8+state.thicknessMm*1.3} height="101" fill="url(#screen-hatch)"/>
              </g>}
              <g fill="url(#sensor-metal)" stroke="#87a6d9" strokeWidth="1.4">
                <path d="M476 37h47l14-12h44q6 0 6 6v66q0 6-6 6h-44l-14-12h-47Z"/>
                <rect x="471" y="33" rx="3" width="10" height="62" fill="#628fff"/>
                <rect x="538" y="43" width="39" height="42" rx="4" fill="#071426"/>
                <path d="m541 66 8 0 5-13 6 22 5-9h9" stroke="#69ece0" strokeWidth="2" fill="none"/>
              </g>
              <path d={`M${sourceX} 124v12m0-6H471m0-6v12`} stroke="#6982a5" fill="none"/>
            </svg>
            <div className="instrument-labels">
              <span>{state.distanceCm} cm</span>
              <span>{state.shield === "none" ? translate(language, "遮蔽なし", "No shield") : `${localize(language, shield.name)} · ${state.thicknessMm} mm`}</span>
              <span>{state.measurementSeconds} {translate(language, "秒", "s")}</span>
            </div>
          </div>
          <div className="detector-scope comparison-scope">
              <div className="scope-heading"><span>{translate(language,"検出器の比較","Compare detectors")}</span>
                <strong>{translate(language, "同一条件", "Same settings")}</strong>
              </div>
              <p>{translate(language, "相対信号率（背景を除く）", "Relative signal per second, excluding background")}</p>
              {comparisons.map(({ key, signal }) => (
                <button key={key} type="button" onClick={() => updateSettings({ ...state, detector: key })}
                  aria-pressed={state.detector === key}>
                  <b>{DETECTOR_MODELS[key].shortName}</b>
                  <span><i style={{ width: `${100 * signal / maximumSignal}%` }} /></span>
                  <output>{format(signal, 2)}</output>
                </button>
              ))}
              <small>{translate(language, "最大の棒を基準に表示。各行を押すと検出器が切り替わります。", "Bars scale to the highest value. Select a row to change detectors.")}</small>
            </div>
            <div className="detector-readouts">
              <article><span>{translate(language, "相対信号率", "Relative signal / s")}</span><strong>{format(response.relativeSignalPerSecond)}<small> r.u.</small></strong><small>{translate(language, "任意基準のモデル値", "model reference units")}</small></article>
              <article><span>{translate(language, "相対期待計数", "Relative expected counts")}</span><strong>{format(response.expectedCounts)}<small> r.u.</small></strong><small>{state.measurementSeconds} {translate(language, "秒間", "s")}</small></article>
              <article><span>{translate(language, "透過係数", "Transmission")}</span><strong>{format(response.transmission * 100)}<small>%</small></strong><small>{localize(language, shield.name)} / {state.shield === "none" ? "—" : `${state.thicknessMm} mm`}</small></article>
              <article><span>{translate(language, "相対信号 / 背景", "Relative signal / background")}</span><strong>{format(response.signalToBackground)}</strong><small>{translate(language, `概念的な変動指標 ≈ ${format(response.relativeVariationIndexPercent)}%`, `illustrative variation index ≈ ${format(response.relativeVariationIndexPercent)}%`)}</small></article>
            </div>
            <button className="export-button" type="button" onClick={() => downloadCsv("phenomena-detector-model.csv", [...experimentProvenanceRows(detectorLab), ["model", "Phenomena Foundation v1 relative detector model"], ["source", source.id], ["detector", state.detector], ["distance_cm", state.distanceCm], ["shield", state.shield], ["thickness_mm", state.shield === "none" ? 0 : state.thicknessMm], ["relative_background_per_second", response.relativeBackgroundPerSecond], ["signal_to_background", response.signalToBackground], ["measurement_seconds", state.measurementSeconds], ["relative_signal_per_second", response.relativeSignalPerSecond], ["relative_expected_counts", response.expectedCounts], ["relative_variation_index_percent", response.relativeVariationIndexPercent], ["transmission", response.transmission]])}>{translate(language, "モデル条件をCSVで保存", "Export model conditions as CSV")}</button>
            <aside className="lab-handoff" aria-label={translate(language, "次の観察", "Next observation")}><span>{translate(language,"次の実験","Next lab")}</span><Link href={`/labs/pulse?source=${source.id}&detector=${state.detector}&seconds=${state.measurementSeconds}`}><strong>Pulse Lab</strong><small>{translate(language, `${localize(language, source.label)}のイベントを一つずつ蓄積する`, `accumulate ${localize(language, source.label)} events one by one`)}</small><Icon name="next"/></Link></aside>
          </Workbench>
      </section>
    </LabLayout>
  );
}
