type DetectorGraphicProps = {
  label?: string;
  distanceCm: number;
  thicknessMm: number;
  hasShield: boolean;
  transmission: number;
};

export function DetectorGraphic({label, distanceCm, thicknessMm, hasShield, transmission}: DetectorGraphicProps) {
  const sourceX = 55 + (100 - distanceCm) * 2.25;
  return (
    <svg viewBox="0 0 610 146" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>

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
          <path className="signal-ray" opacity={transmission} d={`M331 ${64+i*15} L473 ${64+i*22}`} strokeWidth="2"/>
        </g>)}
      </g>
      {hasShield && <g transform={`translate(${330-(4+thicknessMm*.65)},14)`}>
        <rect width={8+thicknessMm*1.3} height="101" rx="2" fill="#324561" stroke="#acc1e6"/>
        <rect width={8+thicknessMm*1.3} height="101" fill="url(#screen-hatch)"/>
      </g>}
      <g fill="url(#sensor-metal)" stroke="#87a6d9" strokeWidth="1.4">
        <path d="M476 37h47l14-12h44q6 0 6 6v66q0 6-6 6h-44l-14-12h-47Z"/>
        <rect x="471" y="33" rx="3" width="10" height="62" fill="#628fff"/>
        <rect x="538" y="43" width="39" height="42" rx="4" fill="#071426"/>
        <path d="m541 66 8 0 5-13 6 22 5-9h9" stroke="#69ece0" strokeWidth="2" fill="none"/>
      </g>
      <path d={`M${sourceX} 124v12m0-6H471m0-6v12`} stroke="#6982a5" fill="none"/>
    </svg>
  );
}
