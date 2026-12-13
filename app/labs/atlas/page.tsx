"use client";

import Link from "next/link";
import { Icon } from "../../components/LabTools";
import { useCallback, useEffect, useMemo, useState } from "react";
import { LabLayout, LabStateTools, usePhenomenaLanguage } from "../../components/PhenomenaShell";
import { readExperimentQuery, replaceExperimentQuery, translate } from "../../lib/experiment";
import { getLab, type Language } from "../../lib/labs";
import { MAP_RADIONUCLIDES, type MapRadionuclideRecord } from "../../radionuclides";
import { normalizeNuclideSearch, searchCatalogue } from "../../lib/nuclide-search";
import NuclidePlot from "./NuclidePlot";

type AtlasState = {
  selectedKey: string;
  view: "map" | "table";
};

const atlasLab = getLab("atlas");
const directlyMappedSources = new Set(["Cs-137", "Co-60", "I-131"]);

function recordKey(record: Pick<MapRadionuclideRecord, 0 | 1 | 2>): string {
  return `${record[0]}-${record[1]}-${record[2]}`;
}

function nuclideLabel(symbol: string, mass: number): string {
  return `${symbol}-${mass}`;
}

function decayLabel(code: MapRadionuclideRecord[9], language: Language): string {
  const labels: Record<MapRadionuclideRecord[9], [string, string]> = {
    alpha: ["α壊変", "α decay"],
    "beta-minus": ["β⁻壊変", "β⁻ decay"],
    "beta-plus-ec": ["β⁺壊変 / EC", "β⁺ decay / EC"],
    "electron-capture": ["電子捕獲", "electron capture"],
    "isomeric-transition": ["異性体遷移", "isomeric transition"],
  };
  return labels[code][language === "ja" ? 0 : 1];
}

function halfLifeLabel(value: number, unit: string, language: Language): string {
  const englishUnits: Record<string, string> = { 秒: "s", 分: "min", 時間: "h", 日: "d", 年: "y" };
  const digits = value >= 1000 ? value.toLocaleString(language === "ja" ? "ja-JP" : "en-US", { maximumFractionDigits: 2 }) : value.toLocaleString(language === "ja" ? "ja-JP" : "en-US", { maximumSignificantDigits: 4 });
  return `${digits} ${language === "ja" ? unit : (englishUnits[unit] ?? unit)}`;
}

function sourceForNuclide(record: MapRadionuclideRecord): "cesium-137" | "cobalt-60" | "iodine-131" {
  const key = `${record[0]}-${record[1]}`.toLowerCase();
  if (key === "i-131") return "iodine-131";
  if (key === "co-60") return "cobalt-60";
  return "cesium-137";
}

export default function NuclideAtlasPage() {
  const [language, setLanguage] = usePhenomenaLanguage();
  const [routeNuclide] = useState(() => typeof window === "undefined" ? null : readExperimentQuery(window.location.search, "nuclide"));
  const defaultRecord = MAP_RADIONUCLIDES.find((record) => record[0] === "Co" && record[1] === 60) ?? MAP_RADIONUCLIDES[0];
  const requestedRouteRecord = routeNuclide
    ? MAP_RADIONUCLIDES.find(
        (item) =>
          normalizeNuclideSearch(nuclideLabel(item[0], item[1])) ===
          normalizeNuclideSearch(routeNuclide),
      )
    : undefined;
  const firstKey = recordKey(defaultRecord);
  const [state, setState] = useState<AtlasState>({ selectedKey: firstKey, view: "map" });
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(0);
  const t = (ja: string, en: string) => translate(language, ja, en);
  const recordIndex = useMemo(() => new Map(MAP_RADIONUCLIDES.map((record) => [recordKey(record), record])), []);
  const restoreState = useCallback((next: AtlasState, automatic = false) => {
    if (!next || typeof next !== "object") return;
    const record = recordIndex.get(next.selectedKey) ?? recordIndex.get(firstKey)!;
    setState({ selectedKey: recordKey(record), view: next.view === "table" ? "table" : "map" });
    setSearchQuery("");
    setPage(0);
    if (!automatic) replaceExperimentQuery("nuclide", nuclideLabel(record[0], record[1]));
  }, [firstKey, recordIndex]);

  useEffect(() => {
    if (!requestedRouteRecord) return;
    const timer = window.setTimeout(() => {
      setState((current) => ({ ...current, selectedKey: recordKey(requestedRouteRecord) }));
      setSearchQuery(nuclideLabel(requestedRouteRecord[0], requestedRouteRecord[1]));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [requestedRouteRecord]);

  const selectRecord = useCallback((record: MapRadionuclideRecord) => {
    setState((current) => ({ ...current, selectedKey: recordKey(record) }));
    replaceExperimentQuery("nuclide", nuclideLabel(record[0], record[1]));
  }, []);

  const selected = recordIndex.get(state.selectedKey) ?? MAP_RADIONUCLIDES[0];
  const parents = MAP_RADIONUCLIDES.filter(record => !record[6] && record[3] === selected[0] && record[4] === selected[1] && record[5] === selected[2]);
  const daughter = selected[6] ? undefined : recordIndex.get(`${selected[3]}-${selected[4]}-${selected[5]}`);
  const source = sourceForNuclide(selected);
  const selectedCode = `${selected[0]}-${selected[1]}`;
  const hasMappedSource = directlyMappedSources.has(selectedCode);
  const featured = useMemo(() => {
    const preferred = new Set(["C-14", "I-131", "Cs-137", "Co-60", "Ra-226", "Rn-222", "U-238"]);
    return MAP_RADIONUCLIDES.filter((record) => preferred.has(`${record[0]}-${record[1]}`));
  }, []);
  const normalizedSearchQuery = normalizeNuclideSearch(searchQuery);
  const searchMatches = useMemo(() => searchCatalogue(MAP_RADIONUCLIDES, normalizedSearchQuery), [normalizedSearchQuery]);
  const pageCount = Math.ceil(searchMatches.length / 12);
  const visibleCandidates = normalizedSearchQuery ? searchMatches.slice(page * 12, page * 12 + 12) : featured;
  const chooseRelated = (record: MapRadionuclideRecord) => {
    setSearchQuery("");
    setPage(0);
    selectRecord(record);
  };

  return (
    <LabLayout lab={atlasLab} language={language} onLanguageChange={setLanguage}>
      <section className="atlas-workbench" aria-labelledby="atlas-workbench-title">
        <div className="visually-hidden"><span>MAP / SELECTION</span><h2 id="atlas-workbench-title">{t("核種地図", "Nuclide map")}</h2></div>
        <div className="atlas-grid" data-filtered={Boolean(normalizedSearchQuery)}>
          <div className="atlas-controls">
            <div className="atlas-search">
              <label className="panel-title" htmlFor="atlas-nuclide-search"><Icon name="search"/>{t("核種を検索", "Search nuclides")}<small>{MAP_RADIONUCLIDES.length} {t("核種", "records")}</small></label>
              <form role="search" onSubmit={(event) => {
                event.preventDefault();
                if (visibleCandidates[0] && normalizedSearchQuery) {
                selectRecord(visibleCandidates[0]);
                event.currentTarget.querySelector("input")?.blur();
              }
              }}>
                <input id="atlas-nuclide-search" type="search" value={searchQuery}
                  onChange={event => { setSearchQuery(event.target.value); setPage(0); }}
                  onKeyDown={event => {
                    if (event.nativeEvent.isComposing) return;
                    if (event.key === "Escape") { setSearchQuery(""); setPage(0); }
                    if (event.key === "ArrowDown" && visibleCandidates.length) {
                      event.preventDefault();
                      event.currentTarget.closest(".atlas-controls")?.querySelector<HTMLButtonElement>(".atlas-search-results button")?.focus();
                    }
                  }}
                  placeholder={t("例　ウラン238、¹³¹I、β⁻", "e.g. Uranium, ¹³¹I, β⁻")}
                  autoComplete="off" aria-describedby="atlas-search-status" />
                <button type="submit" disabled={!searchMatches.length}>{t("選択", "Open")}</button>
              </form>
              <p id="atlas-search-status" className="atlas-search-status" aria-live="polite">
                {normalizedSearchQuery
                  ? searchMatches.length ? t(`${searchMatches.length}件中 ${page * 12 + 1}〜${page * 12 + visibleCandidates.length}件を表示`, `${page * 12 + 1}–${page * 12 + visibleCandidates.length} of ${searchMatches.length} matches`) : t("該当する核種はありません", "No matches")
                  : translate(language, `${featured.length}件の代表核種を表示しています。`, `${featured.length} representative nuclides are shown.`)}
              </p>
            </div>
            <div key={`${page}-${normalizedSearchQuery}`} className="atlas-search-results" role="group" aria-label={t("検索結果", "Nuclide search results")}
              onKeyDown={event => {
                if (!(event.target instanceof HTMLButtonElement)) return;
                const target = event.key === "ArrowDown" ? event.target.nextElementSibling :
                  event.key === "ArrowUp" ? event.target.previousElementSibling : null;
                if (target instanceof HTMLButtonElement) { event.preventDefault(); target.focus(); }
                if (event.key === "Escape") document.getElementById("atlas-nuclide-search")?.focus();
              }}>
              {visibleCandidates.length ? visibleCandidates.map((record) => <button type="button" key={recordKey(record)} aria-pressed={recordKey(record) === state.selectedKey} onClick={() => selectRecord(record)}><strong>{nuclideLabel(record[0], record[1])}</strong><span>{decayLabel(record[9], language)} → {nuclideLabel(record[3], record[4])}{record[6] ? "m" : ""}</span></button>) : <p className="atlas-no-results">{translate(language, "一致する主分岐レコードはありません。核種記法（例: Co-60）で試してください。", "No principal-branch record matches. Try nuclide notation such as Co-60.")}</p>}
            </div>
            {pageCount > 1 && <div className="atlas-pages">
              <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>{t("前へ", "Previous")}</button>
              <span>{page + 1} / {pageCount}</span>
              <button type="button" disabled={page + 1 >= pageCount} onClick={() => setPage(page + 1)}>{t("次へ", "Next")}</button>
            </div>}
            <a className="atlas-selection" href="#atlas-inspector-title">
              <span>{t("選択中", "Selected")}</span><b>{selectedCode}</b>
              <span>{t("系譜を見る", "Family")} <Icon name="down"/></span>
            </a>
            <div className="atlas-view-toggle" role="group" aria-label={translate(language, "Atlasの表示", "Atlas view")}>
              <button type="button" aria-pressed={state.view === "map"} onClick={() => setState((current) => ({ ...current, view: "map" }))}>{translate(language, "地図", "Map")}</button>
              <button type="button" aria-pressed={state.view === "table"} onClick={() => setState((current) => ({ ...current, view: "table" }))}>{translate(language, "代表核種", "Featured")}</button>
            </div>
            <LabStateTools lab={atlasLab} language={language} state={state} onRestore={restoreState} restoreOnMount={!requestedRouteRecord} />
            <Link className="atlas-observe" href={`/labs/decay?nuclide=${encodeURIComponent(selectedCode)}`}>
                {t(`${selectedCode} の壊変を観察`, `Observe ${selectedCode} decay`)}<Icon name="next"/>
              </Link>
          </div>

          {state.view === "map" ? (
            <NuclidePlot selected={selected} language={language} onSelect={chooseRelated} />
          ) : (
            <div className="atlas-featured-list" role="group" aria-label={translate(language, "代表核種", "Featured nuclides")}>
              {featured.map((record) => <button type="button" key={recordKey(record)} aria-pressed={recordKey(record) === state.selectedKey} onClick={() => chooseRelated(record)}><strong>{nuclideLabel(record[0], record[1])}</strong><span>{decayLabel(record[9], language)} → {nuclideLabel(record[3], record[4])}{record[6] ? "m" : ""}</span></button>)}
            </div>
          )}
        </div>
      </section>

      <section className="atlas-inspector" aria-labelledby="atlas-inspector-title">
        <div className="section-heading"><div><p className="eyebrow">NUCLIDE / GENEALOGY</p><h2 id="atlas-inspector-title" tabIndex={-1}>{nuclideLabel(selected[0], selected[1])}</h2></div><p>{translate(language, "代表分岐と、同じカタログから得られる近傍の祖先を表示します。", "Inspect the principal branch and nearby ancestors available in the same catalog.")}</p></div>
        <div className="atlas-inspector-grid">
          <article className="nuclide-card current"><span>{translate(language, "親核種", "PARENT")}</span><strong>{nuclideLabel(selected[0], selected[1])}</strong><p>Z {selected[2]} / N {selected[1] - selected[2]}</p><small>T½ {halfLifeLabel(selected[7], selected[8], language)}</small></article>
          <div className="nuclide-arrow"><span>{decayLabel(selected[9], language)}</span><b>→</b><small>{(selected[10] * 100).toFixed(selected[10] < 0.9995 ? 2 : 0)}%</small></div>
          <article className="nuclide-card">
            <span>{t("代表的な娘核種", "REPRESENTATIVE DAUGHTER")}</span>
            <strong>{nuclideLabel(selected[3], selected[4])}{selected[6] ? "m" : ""}</strong>
            <p>Z {selected[5]} / N {selected[4] - selected[5]}</p>
            {daughter ? <button type="button" className="family-step" onClick={() => chooseRelated(daughter)}>
              {t("この核種をたどる →", "Follow this nuclide →")}
            </button> : <small>{selected[6] ? t("準安定状態（この表の収録範囲外）", "Metastable state outside this catalogue") : t("この表では終端", "Catalogue endpoint")}</small>}
          </article>
        </div>
        <div className="atlas-parents"><h3>{translate(language, "近傍の祖先", "Nearby ancestors")}</h3>{parents.length ? <ul>{parents.map((record) => <li key={recordKey(record)}><button type="button" onClick={() => chooseRelated(record)}>{nuclideLabel(record[0], record[1])}</button> <span>{decayLabel(record[9], language)} → {nuclideLabel(selected[0], selected[1])}</span></li>)}</ul> : <p>{translate(language, "この主分岐カタログには近傍の祖先がありません。", "No nearby parent is present in this principal-branch catalog.")}</p>}</div>
      </section>

      <section className="related-labs" aria-labelledby="related-labs-title">
        <div><p className="eyebrow">NEXT EXPERIMENT</p><h2 id="related-labs-title">{translate(language, "次の実験へ", "Next experiment")}</h2></div>
        <div className="related-lab-links">
          <Link href={`/labs/decay?nuclide=${encodeURIComponent(selectedCode)}`}>Decay Lab <span>{t(`${selectedCode}の壊変を観察`, `Observe ${selectedCode} decay`)}</span></Link>
          <Link href={hasMappedSource ? `/labs/detector?source=${source}` : "/labs/detector"}>Detector Lab <span>{hasMappedSource ? translate(language, "この核種の相対応答を比較", "compare this nuclide's relative response") : translate(language, "代表核種を選んで相対応答を比較", "choose a representative source for comparison")}</span></Link>
          <Link href={hasMappedSource ? `/labs/pulse?source=${source}` : "/labs/pulse"}>Pulse Lab <span>{hasMappedSource ? translate(language, "この核種のイベントを蓄積", "accumulate this nuclide's events") : translate(language, "代表核種を選んでイベントを蓄積", "choose a representative source to accumulate events")}</span></Link>
        </div>
      </section>
    </LabLayout>
  );
}
