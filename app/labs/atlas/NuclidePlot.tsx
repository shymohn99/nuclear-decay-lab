"use client";

import { useMemo, useState, type MouseEvent } from "react";
import { MAP_RADIONUCLIDES, type MapRadionuclideRecord } from "../../radionuclides";
import type { Language } from "../../lib/labs";
import { translate } from "../../lib/experiment";

const scales = [1, 2, 4, 8];
const dots = MAP_RADIONUCLIDES.map(record => ({
  record, n: record[1] - record[2], z: record[2], key: `${record[0]}-${record[1]}`,
}));
const clamp = (v: number, hi: number) => Math.max(0, Math.min(v, hi));
const ticks = (start: number, end: number, gap: number) => {
  const values: number[] = [];
  for (let v = Math.ceil(start / gap) * gap; v <= end; v += gap) values.push(v);
  return values;
};

export default function NuclidePlot({ selected, onSelect, language }: {
  selected: MapRadionuclideRecord;
  onSelect: (record: MapRadionuclideRecord) => void;
  language: Language;
}) {
  const [level, setLevel] = useState(0);
  const [hovered, setHovered] = useState<MapRadionuclideRecord | null>(null);
  const t = (ja: string, en: string) => translate(language, ja, en);
  const zoom = scales[level];
  const nSpan = 160 / zoom, zSpan = 104 / zoom;
  const n0 = Math.round(clamp(selected[1] - selected[2] - nSpan / 2, 160 - nSpan));
  const z0 = Math.round(clamp(selected[2] - zSpan / 2, 104 - zSpan));
  const scale = 4.2 * zoom;
  const x = (n: number) => 52 + (n - n0) * scale;
  const y = (z: number) => 466 - (z - z0) * scale;
  const visible = useMemo(() => dots.filter(p =>
    p.n >= n0 && p.n <= n0 + nSpan && p.z >= z0 && p.z <= z0 + zSpan
  ), [n0, z0, nSpan, zSpan]);
  const focus = visible.find(p => p.record === hovered) ?? visible.find(p => p.record === selected)!;
  const fx = x(focus.n), fy = y(focus.z);
  const gap = [20, 10, 5, 2][level];

  function nearest(event: MouseEvent<SVGSVGElement>) {
    const matrix = event.currentTarget.getScreenCTM();
    if (!matrix) return null;
    const pt = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    let best = Math.max(12 / matrix.a, scale * .74);
    let match: MapRadionuclideRecord | null = null;
    for (const point of visible) {
      const dist = Math.hypot(x(point.n) - pt.x, y(point.z) - pt.y);
      if (dist < best) { best = dist; match = point.record; }
    }
    return match;
  }

  return (
    <figure className="atlas-map-figure">
      <div className="plot-toolbar">
        <div className="selected-coordinates" aria-live="polite">
          <strong>{selected[0]}-{selected[1]}</strong>
          <span>N {selected[1] - selected[2]} · Z {selected[2]}</span>
        </div>
        <div>
          <button type="button" aria-label={t("地図を縮小", "Zoom out")} disabled={!level} onClick={() => setLevel(level - 1)}>−</button>
          <button type="button" onClick={() => setLevel(0)} aria-label={t("全体を表示", "Fit map")}>{zoom}×</button>
          <button type="button" aria-label={t("地図を拡大", "Zoom in")} disabled={level === scales.length - 1} onClick={() => setLevel(level + 1)}>＋</button>
        </div>
      </div>
      <svg role="img" viewBox="0 0 760 520" className="atlas-map"
        aria-label={t("核種地図。横軸は中性子数、縦軸は陽子数。", "Nuclide map. Neutrons across, protons up.")}
        onMouseMove={event => setHovered(nearest(event))} onMouseLeave={() => setHovered(null)}
        onClick={event => { const point = nearest(event); if (point) { setHovered(null); onSelect(point); } }}>
        {ticks(n0, n0 + nSpan, gap).map(n => <g key={n}>
          <path d={`M${x(n)} 29V466`} className="plot-grid" />
          <text x={x(n)} y="491" textAnchor="middle">{n}</text>
        </g>)}
        {ticks(z0, z0 + zSpan, gap).map(z => <g key={z}>
          <path d={`M52 ${y(z)}H724`} className="plot-grid" />
          <text x="39" y={y(z) + 5} textAnchor="end">{z}</text>
        </g>)}
        <text x="16" y="20">Z</text><text x="735" y="511">N</text>
        <path d={`M52 ${fy}H724 M${fx} 29V466`} className="plot-guide" />
        {visible.map(p => <circle key={p.key} data-isotope={p.key} cx={x(p.n)} cy={y(p.z)}
          r={p.record === selected ? Math.max(4, scale * .35) : scale * .355}
          className={p.record === selected ? "atlas-point is-selected" : "atlas-point"} />)}
        <g pointerEvents="none">
          <circle cx={fx} cy={fy} r={Math.max(10, scale * .52)} fill="none" stroke="#c6e2ff" strokeWidth="2"/>
          <g transform={`translate(${fx > 570 ? fx - 143 : fx + 22} ${clamp(fy - 19, 430)})`}>
            <rect width="121" height="38" rx="6" fill="#244c9c" stroke="#85afff" />
            <text className="plot-tag" x="60" y="26" textAnchor="middle">{focus.key}</text>
          </g>
        </g>
      </svg>
      <figcaption>{t("点を押して核種を選択。＋でその周辺を拡大します。横軸 N は中性子数、縦軸 Z は陽子数です。", "Select a point, then use + to zoom in around it. N counts neutrons and Z counts protons.")}</figcaption>
    </figure>
  );
}
