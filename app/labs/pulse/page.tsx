"use client";

import Link from "next/link";
import { Workbench, Icon } from "../../components/LabTools";
import { useCallback, useEffect, useMemo, useState } from "react";
import { LabLayout, LabStateTools, usePhenomenaLanguage, useReducedMotion } from "../../components/PhenomenaShell";
import { downloadCsv, experimentProvenanceRows, readExperimentQuery, replaceExperimentQuery, translate } from "../../lib/experiment";
import { readSharedSettings, DETECTOR_MODELS, PULSE_SOURCES, binPulseEvents, generatePulseRun, type DetectorKey, type PulseSource } from "../../lib/nuclear-models";
import { getLab, localize } from "../../lib/labs";
import Spectrum from "./Spectrum";

type PulseState = {
  sourceId: PulseSource["id"];
  detector: DetectorKey;
  measurementSeconds: number;
  backgroundRelativePerSecond: number;
  resolutionScale: number;
  seed: number;
  eventsPerTick: number;
};

const pulseLab = getLab("pulse");
const defaultState: PulseState = {
  sourceId: "cesium-137",
  detector: "scintillator",
  measurementSeconds: 15,
  backgroundRelativePerSecond: 2,
  resolutionScale: 1,
  seed: 137,
  eventsPerTick: 1,
};

export default function PulseLabPage() {
  const [language, setLanguage] = usePhenomenaLanguage();
  const [state, setState] = useState<PulseState>(defaultState);
  const [route] = useState(() => typeof window === "undefined" ? "" : window.location.search);
  const routeSource = readExperimentQuery(route, "source");
  const requestedRouteSource = PULSE_SOURCES.find(source => source.id === routeSource)?.id ?? null;
  const updateSettings = useCallback((next: PulseState, automatic = false) => {
    setState(next);
    if (!automatic) replaceExperimentQuery("source", next.sourceId, { detector: next.detector, seconds: String(next.measurementSeconds) });
  }, []);
  const [shown, setShown] = useState(0);
  const [running, setRunning] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const reducedMotion = useReducedMotion();
  const restoreState = useCallback((next: PulseState, automatic = false) => {
    if (!next || typeof next !== "object") return;
    const clamp = (value: number, min: number, max: number, fallback: number) => Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
    updateSettings({
      sourceId: PULSE_SOURCES.some((source) => source.id === next.sourceId) ? next.sourceId : defaultState.sourceId,
      detector: Object.prototype.hasOwnProperty.call(DETECTOR_MODELS, next.detector) ? next.detector : defaultState.detector,
      measurementSeconds: Math.round(clamp(next.measurementSeconds, 1, 60, defaultState.measurementSeconds)),
      backgroundRelativePerSecond: clamp(next.backgroundRelativePerSecond, 0, 12, defaultState.backgroundRelativePerSecond),
      resolutionScale: clamp(next.resolutionScale, .5, 2, defaultState.resolutionScale),
      seed: Math.max(1, Math.floor(clamp(next.seed, 1, 999999, defaultState.seed))),
      eventsPerTick: [1, 4, 12].includes(next.eventsPerTick) ? next.eventsPerTick : defaultState.eventsPerTick,
    }, automatic);
  }, [updateSettings]);

  useEffect(() => {
    if (!requestedRouteSource) return;
    const timer = window.setTimeout(() => {
      setState(current => ({ ...current, ...readSharedSettings(route), sourceId: requestedRouteSource }));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [requestedRouteSource, route]);

  function selectSource(sourceId: PulseState["sourceId"]) {
    updateSettings({ ...state, sourceId });
  }
  const run = useMemo(() => generatePulseRun({
    sourceId: state.sourceId,
    detector: state.detector,
    measurementSeconds: state.measurementSeconds,
    backgroundRelativePerSecond: state.backgroundRelativePerSecond,
    resolutionScale: state.resolutionScale,
    seed: state.seed,
  }), [state.sourceId, state.detector, state.measurementSeconds, state.backgroundRelativePerSecond, state.resolutionScale, state.seed]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setRunning(false);
      setShown(reducedMotion ? run.events.length : 0);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [reducedMotion, run]);

  const total = run.events.length;
  const complete = shown >= total;
  const active = running && !complete;
  useEffect(() => {
    if (!active || guideOpen) return;
    const timer = window.setInterval(() => {
      setShown(current => reducedMotion ? total : Math.min(total, current + state.eventsPerTick));
    }, 36);
    return () => window.clearInterval(timer);
  }, [active, guideOpen, reducedMotion, total, state.eventsPerTick]);

  const source = run.source;
  const detector = DETECTOR_MODELS[state.detector];
  const visibleEvents = useMemo(() => run.events.slice(0, shown), [run, shown]);
  const bins = useMemo(() => binPulseEvents(visibleEvents, run.maxEnergyKeV), [run.maxEnergyKeV, visibleEvents]);
  const signals = visibleEvents.filter(event => event.kind === "signal").length;
  const latest = visibleEvents.slice(-8).reverse();
  const resolution = detector.resolutionFwhmPercent * state.resolutionScale;
  const format = (value: number, digits = 1) => value.toLocaleString(language === "ja" ? "ja-JP" : "en-US", { maximumFractionDigits: digits });
  const t = (ja: string, en: string) => translate(language, ja, en);
  const runStatus = active
    ? translate(language, "イベントを蓄積中です。", "Accumulating events.")
    : shown >= run.events.length && run.events.length > 0
      ? translate(language, "イベントの蓄積が完了しました。", "Event accumulation complete.")
      : shown > 0
        ? translate(language, "イベントの蓄積を一時停止しました。", "Event accumulation paused.")
        : translate(language, "イベントの蓄積を開始できます。", "Ready to start accumulation.");

  return (
    <LabLayout lab={pulseLab} language={language} onLanguageChange={setLanguage} onGuideChange={setGuideOpen}>
      <section className="pulse-workbench" aria-labelledby="pulse-workbench-title">
        <div className="visually-hidden"><h2 id="pulse-workbench-title">{translate(language, "パルスを蓄積する", "Accumulate pulses")}</h2></div>
        <Workbench type="pulse" language={language}
          summary={`${localize(language, source.label)} · ${detector.shortName} · ${state.measurementSeconds} ${translate(language, "秒", "s")}`}
          notice={translate(language, "条件と乱数シードが同じなら、イベントの順序も同じになります。エネルギー軸は教育用の代表値で、核種同定には使えません。", "Events reproduce in the same order for the same seed. The energy axis uses representative teaching values and cannot identify nuclides.")}
          settings={<>
            <fieldset><legend>{translate(language, "代表核種", "Representative nuclide")}</legend><div className="source-options">{PULSE_SOURCES.map((item) => <button type="button" key={item.id} aria-pressed={state.sourceId === item.id} onClick={() => selectSource(item.id)}><strong>{localize(language, item.label)}</strong><small>{item.peaks.map((peak) => `${peak.energyKeV} keV`).join(" / ")}</small></button>)}</div></fieldset>
            <fieldset><legend>{translate(language, "検出器の性質", "Detector characteristic")}</legend><div className="pulse-detector-options">{(Object.keys(DETECTOR_MODELS) as DetectorKey[]).map((key) => { const item = DETECTOR_MODELS[key]; return <button type="button" key={key} aria-pressed={state.detector === key} onClick={() => updateSettings({ ...state, detector: key })}><span>{item.shortName}</span><strong>{localize(language, item.name)}</strong><small>{item.resolutionFwhmPercent}% FWHM</small></button>; })}</div></fieldset>
            <label className="pulse-range"><span>{translate(language, "測定時間", "Measurement time")}<output>{state.measurementSeconds} {translate(language, "秒", "s")}</output></span><input aria-label={translate(language, "測定時間", "Measurement time")} type="range" min="1" max="60" step="1" value={state.measurementSeconds} onChange={(event) => updateSettings({ ...state, measurementSeconds: Number(event.target.value) })} /></label>
            <label className="pulse-range"><span>{translate(language, "背景", "Background")}<output>{state.backgroundRelativePerSecond.toFixed(1)} {translate(language, "相対イベント/秒", "relative events/s")}</output></span><input aria-label={t("背景", "Background")} type="range" min="0" max="12" step="0.5" value={state.backgroundRelativePerSecond} onChange={(event) => setState((current) => ({ ...current, backgroundRelativePerSecond: Number(event.target.value) }))} /></label>
            <label className="pulse-range"><span>{translate(language, "分解能の倍率", "Resolution scale")}<output>{resolution.toFixed(1)}% FWHM</output></span><input aria-label={t("分解能の倍率", "Resolution scale")} type="range" min="0.5" max="2" step="0.1" value={state.resolutionScale} onChange={(event) => setState((current) => ({ ...current, resolutionScale: Number(event.target.value) }))} /></label>
            <div className="seed-input">
              <label htmlFor="pulse-seed">{t("乱数シード", "Random seed")}</label>
              <input id="pulse-seed" type="number" min="1" max="999999" step="1" inputMode="numeric"
                key={state.seed} defaultValue={state.seed} onBlur={event => {
                  const input = event.currentTarget;
                  const v = input.valueAsNumber;
                  const seed = Number.isFinite(v) ? Math.max(1, Math.min(999999, Math.trunc(v))) : state.seed;
                  input.value = String(seed);
                  setState(current => ({ ...current, seed }));
                }} onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }} />
              <button type="button" onClick={() => setState(current => ({
                ...current, seed: (current.seed + 96) % 999999 + 1,
              }))}>{t("シードを変更", "New seed")}</button>
            </div>
            <fieldset><legend>{translate(language, "表示速度", "Display speed")}</legend><div className="pulse-speed-options">{[1, 4, 12].map((value) => <button type="button" key={value} aria-pressed={state.eventsPerTick === value} onClick={() => setState((current) => ({ ...current, eventsPerTick: value }))}>{value === 1 ? translate(language, "1イベント", "1 event") : `${value} ${translate(language, "イベント", "events")}`}</button>)}</div></fieldset>
            <button type="button" className="set-defaults" onClick={() => {
              updateSettings(defaultState); setRunning(false); setShown(0);
            }}>{t("初期条件に戻す", "Reset settings")}</button>
            <LabStateTools lab={pulseLab} language={language} state={state} onRestore={restoreState} restoreOnMount={!requestedRouteSource} />
          </>}>
            <div className="pulse-console-header">
            <div><span>{t("観測中の核種", "Source")}</span><strong>{localize(language, source.label)}</strong></div>
            <div><span>{detector.shortName} · {state.measurementSeconds} {t("秒", "s")}</span>
              <strong>{Math.round(shown / Math.max(1, total) * 100)}%</strong></div>
          </div>
            <div className="pulse-progress">
              <span>{shown.toLocaleString()} / {total.toLocaleString()} {t("イベント", "events")}</span>
              <progress aria-label={t("蓄積状況", "Progress")} max={Math.max(1, total)} value={shown} />
            </div>
            <div className="pulse-actions">
              <button type="button" onClick={() => {
                if (complete) setShown(0);
                setRunning(!active);
              }}><Icon name={active ? "pause" : complete ? "reset" : "play"}/>{active ? t("一時停止", "Pause") : complete ? t("もう一度再生", "Replay") :
                  shown ? t("再開", "Resume") : t("蓄積を開始", "Start accumulation")}</button>
              <button type="button" disabled={complete || active} onClick={() => setShown(n => Math.min(total, n + 1))}>{t("1件進める", "Step one")}</button>
              <button type="button" disabled={complete} onClick={() => { setRunning(false); setShown(total); }}>{t("全件表示", "Show all")}</button>
              <button type="button" disabled={!active && !shown} onClick={() => { setRunning(false); setShown(0); }}>{t("先頭に戻す", "Reset")}</button>
            </div>
            <div className="run-summary">
              <p role="status" aria-atomic="true">{runStatus}</p>
              <span>{t("信号", "Signal")} <b>{signals}</b>　{t("背景", "Background")} <b>{visibleEvents.length - signals}</b></span>
            </div>
            <Spectrum key={state.sourceId} bins={bins} maxEnergy={run.maxEnergyKeV} source={source} language={language} />
            <div className="pulse-event-stream" aria-label={translate(language, "直近のイベント", "Latest events")}><span>{t("直近のイベント", "Latest events")}</span>{latest.length ? latest.map((event, index) => <p key={`${shown}-${index}-${event.energyKeV}`}><b>{event.kind === "signal" ? t("信号", "SIGNAL") : t("背景", "BACKGROUND")}</b><span>{format(event.energyKeV, 1)} keV</span></p>) : <p>{translate(language, "開始するとイベントが一つずつ現れます。", "Start to reveal events one at a time.")}</p>}</div>
            <button className="export-button" type="button" disabled={!visibleEvents.length} onClick={() => downloadCsv("phenomena-pulse-run.csv", [...experimentProvenanceRows(pulseLab), ["model", "Phenomena Foundation v1 synthetic pulse model"], ["source", source.id], ["detector", state.detector], ["measurement_seconds", state.measurementSeconds], ["background_relative_per_second", state.backgroundRelativePerSecond], ["resolution_fwhm_percent", resolution], ["seed", state.seed], ["visible_events", visibleEvents.length], ["total_events", total], ["resolution_scale", state.resolutionScale], [], ["event", "energy_kev", "kind"], ...visibleEvents.map((event, index) => [index + 1, event.energyKeV, event.kind])])}>{translate(language, "表示中のイベントをCSVで保存", "Export visible events as CSV")}</button>
            <aside className="lab-handoff" aria-label={translate(language, "次の観察", "Next observation")}><span>{translate(language,"次の実験","Next lab")}</span><Link href={`/labs/detector?source=${source.id}&detector=${state.detector}&seconds=${state.measurementSeconds}`}><strong>Detector Lab</strong><small>{translate(language, `${localize(language, source.label)}の相対応答を比べる`, `compare ${localize(language, source.label)} relative response`)}</small><Icon name="next"/></Link></aside>
          </Workbench>
      </section>
    </LabLayout>
  );
}
