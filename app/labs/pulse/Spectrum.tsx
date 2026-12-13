"use client";

import { useState, type PointerEvent } from "react";
import { translate } from "../../lib/experiment";
import type { Language } from "../../lib/labs";
import type { PulseSource } from "../../lib/nuclear-models";

export default function Spectrum({ bins, source, language, maxEnergy }: {
  bins: number[]; source: PulseSource; language: Language; maxEnergy: number;
}) {
  const t = (ja: string, en: string) => translate(language, ja, en);
  const [selectedBin, setBin] = useState<number | null>(null);
  const peakBin = bins.indexOf(Math.max(...bins));
  const upper = Math.max(4, Math.ceil(bins[peakBin] / 4) * 4);
  const count = bins.reduce((a, b) => a + b, 0);
  const inspected = selectedBin ?? (count ? peakBin : Math.floor(source.peaks[0].energyKeV / maxEnergy * bins.length));
  const unit = maxEnergy / bins.length;
  const step = 648 / bins.length;
  const label = `${(inspected * unit).toFixed(1)}–${((inspected + 1) * unit).toFixed(1)} keV`;
  const value = `${bins[inspected]} ${t("件", "events")}`;
  function inspect(event: PointerEvent<SVGSVGElement>) {
    const ctm = event.currentTarget.getScreenCTM();
    if (!ctm) return;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(ctm.inverse());
    setBin(Math.min(bins.length - 1, Math.max(0, Math.floor((point.x - 50) / step))));
  }
  return (
    <figure className="pulse-spectrum">
      <div className="bin-readout">
        <span>{selectedBin === null && count ? t("最多の区間", "Busiest bin") : t("選択区間", "Energy bin")}</span>
        <strong>{label}</strong><b>{value}</b>
      </div>
      <svg viewBox="0 0 730 300" role="img" aria-labelledby="spectrum-title spectrum-desc"
        onPointerDown={inspect} onPointerMove={e => { if (e.buttons === 1) inspect(e); }}>
        <title id="spectrum-title">{t("パルススペクトル", "Pulse spectrum")}</title>
        <desc id="spectrum-desc">{t("横軸はエネルギー、縦軸はイベント数。破線は代表エネルギーです。", "Energy runs horizontally and event count vertically. Dashed lines mark reference energies.")}</desc>
        {[0, 1, 2, 3, 4].map(i => <g key={i}>
          <path className="plot-grid" d={`M50 ${252 - i * 53}h648`}/>
          <text x="43" textAnchor="end" y={258 - i * 53}>{upper * i / 4}</text>
          <text x={50 + 162 * i} y="280" textAnchor={i === 4 ? "end" : "middle"}>{maxEnergy * i / 4}{i === 4 ? " keV" : ""}</text>
        </g>)}
        <path d="M50 252H698M50 40V252" className="pulse-axis"/>
        {source.peaks.map(({energyKeV}) => {
          const x = 50 + energyKeV / maxEnergy * 648;
          return <g key={energyKeV} className="peak-marker">
            <text x={x} y="24" textAnchor="middle">{Math.round(energyKeV)}</text>
            <path d={`M${x} 31V252`} stroke="#ffd692" strokeDasharray="5 5"/>
          </g>;
        })}
        {bins.map((n, i) => {
          const height = n * 212 / upper;
          return <rect key={i} className="pulse-bin" x={50 + i * step} y={252 - height} width={step - .8} height={height} />;
        })}
        <rect x={50 + inspected * step} y="39" width={step} height="213" stroke="#acdcff" fill="#bcddff33"/>
      </svg>
      <div className="bin-scrubber">
        <input type="range" min={0} max={bins.length - 1} step={1} value={inspected}
          aria-label={t("エネルギー区間", "Energy bin")} aria-valuetext={label + " " + value}
          onChange={e => setBin(Number(e.target.value))} />
        <button type="button" disabled={selectedBin === null} onClick={() => setBin(null)}>{t("自動", "Auto")}</button>
      </div>
      <figcaption>{t("棒を押すと区間別の件数を確認できます。破線は代表エネルギー。背景は一様分布、ピーク幅は正規分布で近似しています。", "Select a bar for its count. Dashed lines mark reference energies. Background is uniform and peaks use simplified normal distributions.")}</figcaption>
    </figure>
  );
}
