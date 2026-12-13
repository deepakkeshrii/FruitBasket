'use client';

/**
 * Minimal single-series bar chart in SVG (no chart library). Renders a visually-hidden data table
 * alongside for screen readers. Values are drawn on hover via <title>.
 */
export function BarChart({
  data,
  label,
  format = (n) => String(n),
  height = 220,
}: {
  data: { label: string; value: number }[];
  label: string;
  format?: (n: number) => string;
  height?: number;
}) {
  const width = 720;
  const pad = { top: 12, right: 8, bottom: 28, left: 56 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const max = Math.max(1, ...data.map((d) => d.value));
  const niceMax = (() => {
    const p = 10 ** Math.floor(Math.log10(max));
    return Math.ceil(max / p) * p;
  })();
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * niceMax);
  const bw = innerW / Math.max(1, data.length);
  const labelEvery = Math.ceil(data.length / 10);

  return (
    <figure className="m-0">
      <svg className="fb-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
        {ticks.map((t) => {
          const y = pad.top + innerH - (t / niceMax) * innerH;
          return (
            <g key={t}>
              <line className="grid" x1={pad.left} x2={width - pad.right} y1={y} y2={y} />
              <text className="axis" x={pad.left - 8} y={y + 4} textAnchor="end">
                {format(t)}
              </text>
            </g>
          );
        })}
        {data.map((d, i) => {
          const h = (d.value / niceMax) * innerH;
          const x = pad.left + i * bw + bw * 0.15;
          return (
            <g key={d.label}>
              <rect className="bar" x={x} y={pad.top + innerH - h} width={bw * 0.7} height={Math.max(h, d.value > 0 ? 2 : 0)} rx={3}>
                <title>{`${d.label}: ${format(d.value)}`}</title>
              </rect>
              {i % labelEvery === 0 && (
                <text className="axis" x={x + bw * 0.35} y={height - 8} textAnchor="middle">
                  {d.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <table className="visually-hidden">
        <caption>{label}</caption>
        <tbody>
          {data.map((d) => (
            <tr key={d.label}>
              <th scope="row">{d.label}</th>
              <td>{format(d.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
