"use client";

import { useRef, useState, type ReactNode } from "react";
import { translate } from "../lib/experiment";
import type { Language } from "../lib/labs";

const paths = {
  adjust: "M3 7h4m4 0h10M3 17h9m4 0h5M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0ZM17 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Z",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9.1 9a3 3 0 1 1 4.2 2.7c-1 .5-1.3 1-1.3 2.3m0 3v.2",
  close: "m6 6 12 12M18 6 6 18",
  down: "m6 9 6 6 6-6",
  back: "M5 12h14M12 5l-7 7 7 7",
  next: "M5 12h14m-7-7 7 7-7 7",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6",
  atoms: "M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0ZM18 3c6 3-9 21-13 17S12 1 18 3ZM5 4c5-5 19 13 14 16S0 7 5 4Z",
  chart: "M3 3v17h18M6 6c4 0 5 10 14 10",
  family: "M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4m-6 4v-4h12v4",
  signal: "M2 12h5l3-9 4 18 3-9h5",
  reaction: "M3 8h17l-4-4M21 16H4l4 4",
  grid: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
  play: "M6 4l13 8-13 8Z",
  pause: "M8 5v14m8-14v14",
  reset: "M4 10a8 8 0 1 1 1 6M4 4v6h6",
} as const;

export function Icon({ name }: { name: keyof typeof paths }) {
  return <svg className="lab-icon" width="18" height="18" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth={name === "pause" ? 3 : 1.7}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}

type WorkbenchProps = {
  type: "pulse" | "detector";
  language: Language;
  summary: string;
  notice: string;
  settings: ReactNode;
  children: ReactNode;
};

// Keep one copy of the form mounted across screen sizes so focus and inputs survive resizing.
export function Workbench({ type, language, summary, notice, settings, children }: WorkbenchProps) {
  const [expanded, setExpanded] = useState(false);
  const switcher = useRef<HTMLButtonElement>(null);
  const t = (ja: string, en: string) => translate(language, ja, en);
  const close = () => {
    setExpanded(false);
    switcher.current?.focus({ preventScroll: true });
    switcher.current?.scrollIntoView({ block: "start" });
  };
  return <div className={type + "-workbench-grid instrument-grid"} data-expanded={expanded}
    onKeyDown={event => {
      if (event.key === "Escape" && expanded && switcher.current?.offsetWidth) close();
    }}>
    <button ref={switcher} type="button" className="settings-toggle" aria-expanded={expanded}
      aria-controls={type + "-settings"} onClick={() => expanded ? close() : setExpanded(true)}>
      <span>{summary}</span>
      <strong><Icon name={expanded ? "back" : "adjust"} />{expanded ? t("結果に戻る", "Results") : t("条件を変更", "Settings")}</strong>
    </button>
    <form id={type + "-settings"} className={type + "-form settings-pane"} onSubmit={event => event.preventDefault()}>
      <div className="panel-title"><Icon name="adjust"/>{t("実験条件", "Settings")}</div>
      {settings}
      <button type="button" className="settings-done" onClick={close}>{t("結果を見る", "Show results")}<Icon name="next" /></button>
    </form>
    <div className={type + "-console console-pane"}>
      {children}
      <p className="workbench-notice">{notice}</p>
    </div>
  </div>;
}
