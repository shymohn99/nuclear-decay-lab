"use client";

import { useEffect, useState } from "react";
import { Icon } from "../../components/LabTools";
import type { Language } from "../../lib/labs";

const sections = [
  ["particle-view", "atoms", "粒子", "Particles"],
  ["reaction", "reaction", "壊変式", "Equation"],
  ["observation", "chart", "グラフ", "Graph"],
  ["genealogy", "family", "系譜", "Family"],
  ["detector-lab", "signal", "検出", "Detector"],
] as const;

export default function SectionNav({language}: {language: Language}) {
  const [current, setCurrent] = useState<string>(sections[0][0]);
  useEffect(() => {
    const panels = sections.map(([id]) => document.getElementById(id));
    let pending = 0;
    const read = () => {
      pending = 0;
      const active = panels.filter(panel => panel && panel.getBoundingClientRect().top <= Math.min(170, innerHeight * .33)).at(-1);
      setCurrent(active?.id ?? sections[0][0]);
    };
    function scroll() { if (!pending) pending = requestAnimationFrame(read); }
    scroll();
    window.addEventListener("scroll", scroll, { passive: true });
    window.addEventListener("resize", scroll);
    return () => {
      cancelAnimationFrame(pending);
      window.removeEventListener("scroll", scroll);
      window.removeEventListener("resize", scroll);
    };
  }, []);
  return (
    <nav className="decay-index" aria-label={language === "ja" ? "実験の各項目" : "Experiment sections"}>
      {sections.map(([id, icon, ja, en]) =>
        <a key={id} href={"#" + id} aria-current={current === id ? "location" : undefined}>
          <Icon name={icon}/>{language === "ja" ? ja : en}
        </a>
      )}
    </nav>
  );
}
