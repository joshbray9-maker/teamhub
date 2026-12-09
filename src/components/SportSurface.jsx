// A playing surface drawn as a chart background (SVG, inside a parent <svg>): hockey rink,
// basketball court, soccer / rugby / football field. The centre line sits at `cx` (the team mean
// in the team overview); hockey's blue lines sit `sd` px either side (±1 SD). Markings are muted
// so the data on top stays readable. Any other sport gets a plain panel.
const W_LINE = 'rgb(255 255 255 / .8)';

export function Surface({ sport, x0, y0, x1, y1, cx, sd, id = 'srf' }) {
  const w = x1 - x0, h = y1 - y0, cy = y0 + h / 2;
  const clip = `${id}-clip`;
  const stripes = (a, b, n = 12) => Array.from({ length: n }, (_, i) => <rect key={i} x={x0 + (i * w) / n} y={y0} width={w / n + 0.5} height={h} fill={i % 2 ? a : b} />);
  const L = (x) => <line key={x} x1={x} x2={x} y1={y0} y2={y1} />;
  let body, rx = 6;
  if (sport === 'hockey') {
    rx = Math.min(46, h / 3);
    const cr = Math.min(h * 0.17, w * 0.07), gl = w * 0.055, fx = w * 0.16;
    body = <>
      <rect x={x0} y={y0} width={w} height={h} fill="#f3f7fa" />
      <g stroke="#c8102e" strokeOpacity=".45" fill="none" strokeWidth="2">
        {L(x0 + gl)}{L(x1 - gl)}
        {[x0 + fx, x1 - fx].flatMap((x) => [cy - h * 0.25, cy + h * 0.25].map((y) => <circle key={`${x}${y}`} cx={x} cy={y} r={cr} />))}
      </g>
      {[[x0 + gl, 1], [x1 - gl, -1]].map(([x, s]) => <path key={x} d={`M${x},${cy - cr * 0.45} A${cr * 0.45},${cr * 0.45} 0 0 ${s > 0 ? 1 : 0} ${x},${cy + cr * 0.45}`} fill="#9ccbf0" fillOpacity=".5" stroke="#c8102e" strokeOpacity=".45" />)}
      <g stroke="#2457c5" strokeOpacity=".45" strokeWidth="7">{L(cx - sd)}{L(cx + sd)}</g>
      <line x1={cx} x2={cx} y1={y0} y2={y1} stroke="#c8102e" strokeOpacity=".5" strokeWidth="7" />
      <circle cx={cx} cy={cy} r={cr} fill="none" stroke="#2457c5" strokeOpacity=".45" strokeWidth="2" />
    </>;
  } else if (sport === 'basketball') {
    const kw = w * 0.19, kh = Math.min(h * 0.42, 150), cr = Math.min(h * 0.15, kh * 0.45), ar = Math.min(h * 0.46, w * 0.3);
    body = <>
      <rect x={x0} y={y0} width={w} height={h} fill="#dcaa72" />
      <g stroke="#c9925a" strokeOpacity=".55">{Array.from({ length: Math.floor(w / 16) }, (_, i) => <line key={i} x1={x0 + i * 16} x2={x0 + i * 16} y1={y0} y2={y1} />)}</g>
      {[x0, x1 - kw].map((x) => <rect key={x} x={x} y={cy - kh / 2} width={kw} height={kh} fill="#a8622c" fillOpacity=".35" />)}
      <g stroke={W_LINE} strokeWidth="2.2" fill="none">
        {L(cx)}<circle cx={cx} cy={cy} r={cr} />
        {[x0, x1 - kw].map((x) => <rect key={x} x={x} y={cy - kh / 2} width={kw} height={kh} />)}
        <circle cx={x0 + kw} cy={cy} r={cr} /><circle cx={x1 - kw} cy={cy} r={cr} />
        <path d={`M${x0},${cy - ar} A${ar},${ar} 0 0 1 ${x0},${cy + ar}`} /><path d={`M${x1},${cy - ar} A${ar},${ar} 0 0 0 ${x1},${cy + ar}`} />
      </g>
    </>;
  } else if (sport === 'soccer' || sport === 'rugby' || sport === 'football') {
    const grass = stripes('#3e8a49', '#45944f', sport === 'football' ? 20 : 12);
    let marks;
    if (sport === 'soccer') {
      const pw = w * 0.15, ph = Math.min(h * 0.62, 220), gw = w * 0.05, gh = ph * 0.45, cr = Math.min(h * 0.17, w * 0.08);
      marks = <>{L(cx)}<circle cx={cx} cy={cy} r={cr} />
        {[[x0, pw, ph], [x1 - pw, pw, ph], [x0, gw, gh], [x1 - gw, gw, gh]].map(([x, bw, bh], i) => <rect key={i} x={x} y={cy - bh / 2} width={bw} height={bh} />)}</>;
    } else if (sport === 'rugby') {
      const tl = w * 0.07, f = (w - 2 * tl) / 100; // in-goal, then 100 m between the try lines
      marks = <>{L(x0 + tl)}{L(x1 - tl)}{L(cx)}{L(x0 + tl + 22 * f)}{L(x1 - tl - 22 * f)}
        <g strokeDasharray="8 7">{L(cx - 10 * f)}{L(cx + 10 * f)}</g></>;
    } else {
      const ez = w / 12, f = (w - 2 * ez) / 100; // end zones, then 100 yards
      marks = <>{[x0, x1 - ez].map((x) => <rect key={x} x={x} y={y0} width={ez} height={h} fill="#2f6e3a" stroke="none" />)}
        {Array.from({ length: 21 }, (_, i) => L(x0 + ez + i * 5 * f))}
        {Array.from({ length: 99 }, (_, i) => [cy - h * 0.12, cy + h * 0.12].map((y) => <line key={`${i}${y}`} x1={x0 + ez + (i + 1) * f} x2={x0 + ez + (i + 1) * f} y1={y - 3} y2={y + 3} strokeWidth="1" />))}</>;
    }
    body = <>{grass}<g stroke={W_LINE} strokeWidth="2" fill="none">{marks}</g></>;
  } else {
    body = <rect x={x0} y={y0} width={w} height={h} fill="var(--surface2, #f1f3f6)" />;
  }
  return <g className="srf" aria-hidden="true">
    <defs><clipPath id={clip}><rect x={x0} y={y0} width={w} height={h} rx={rx} /></clipPath></defs>
    <g clipPath={`url(#${clip})`}>{body}</g>
    <rect x={x0} y={y0} width={w} height={h} rx={rx} fill="none" stroke={sport === 'hockey' ? '#8a96a3' : 'rgb(0 0 0 / .25)'} strokeWidth={sport === 'hockey' ? 3 : 1.5} />
  </g>;
}
