import { useState, type ReactNode } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { format } from 'date-fns';
import { Table2 } from 'lucide-react';
import { compact } from '@/lib/format';

export interface SeriesDef {
  key: string;
  label: string;
  /** CSS variable holding the colour, e.g. var(--series-1) */
  color: string;
}

const axisTick = { fill: 'var(--muted)', fontSize: 12 };

function ChartFrame({ title, table, children }: { title: string; table: ReactNode; children: ReactNode }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <figure className="panel p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <figcaption className="text-sm font-semibold">{title}</figcaption>
        <button className="btn-ghost px-2 py-1 text-xs" onClick={() => setAsTable((t) => !t)} aria-pressed={asTable}>
          <Table2 className="h-3.5 w-3.5" /> {asTable ? 'Chart' : 'Table'}
        </button>
      </div>
      {asTable ? <div className="max-h-72 overflow-auto">{table}</div> : children}
    </figure>
  );
}

function TrendTooltip({ active, payload, label, series }: { active?: boolean; payload?: { dataKey: string; value: number }[]; label?: string; series: SeriesDef[] }) {
  if (!active || !payload?.length || !label) return null;
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-semibold text-ink">{format(new Date(label), 'EEE, MMM d')}</p>
      {series.map((s) => {
        const v = payload.find((p) => p.dataKey === s.key)?.value ?? 0;
        return (
          <p key={s.key} className="flex items-center gap-2 text-muted">
            <span className="h-0.5 w-3 rounded" style={{ background: s.color }} aria-hidden />
            {s.label}: <span className="font-semibold text-ink tabular-nums">{v.toLocaleString()}</span>
          </p>
        );
      })}
    </div>
  );
}

/** Daily trend: thin 2px lines, a crosshair tooltip, a legend for 2+ series, and a table view. */
export function TrendChart<T extends { date: string }>({ title, data, series }: { title: string; data: T[]; series: SeriesDef[] }) {
  const table = (
    <table className="w-full text-sm">
      <thead className="sticky top-0 bg-surface text-left text-muted">
        <tr>
          <th className="py-1.5 font-medium">Date</th>
          {series.map((s) => <th key={s.key} className="py-1.5 text-right font-medium">{s.label}</th>)}
        </tr>
      </thead>
      <tbody>
        {data.map((d) => (
          <tr key={d.date} className="border-t border-line">
            <td className="py-1.5">{format(new Date(d.date), 'MMM d, yyyy')}</td>
            {series.map((s) => <td key={s.key} className="py-1.5 text-right tabular-nums">{Number((d as Record<string, unknown>)[s.key] ?? 0).toLocaleString()}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
  return (
    <ChartFrame title={title} table={table}>
      {series.length > 1 && (
        <ul className="mb-3 flex flex-wrap gap-4 text-xs text-muted" aria-label="Legend">
          {series.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <span className="h-0.5 w-4 rounded" style={{ background: s.color }} aria-hidden /> {s.label}
            </li>
          ))}
        </ul>
      )}
      <div className="h-64" role="img" aria-label={`${title} line chart`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 6, right: 8, left: -12, bottom: 0 }}>
            <CartesianGrid stroke="var(--line)" strokeDasharray="0" vertical={false} />
            <XAxis
              dataKey="date"
              tick={axisTick}
              tickLine={false}
              axisLine={{ stroke: 'var(--line)' }}
              tickFormatter={(d: string) => format(new Date(d), data.length > 31 ? 'MMM d' : 'd MMM')}
              minTickGap={24}
            />
            <YAxis tick={axisTick} tickLine={false} axisLine={false} tickFormatter={(v: number) => compact(v)} allowDecimals={false} width={44} />
            <Tooltip content={<TrendTooltip series={series} />} cursor={{ stroke: 'var(--faint)', strokeWidth: 1 }} />
            {series.map((s) => (
              <Line key={s.key} type="monotone" dataKey={s.key} stroke={s.color} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: 'var(--surface)', strokeWidth: 2 }} isAnimationActive={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </ChartFrame>
  );
}

/**
 * Ranked horizontal bars for one measure (referrers, devices). Single hue — the bar length
 * carries the value; labels and values stay in text colours.
 */
export function BarList({ title, rows, unit = 'views', empty = 'No data in this period yet.' }: { title: string; rows: { label: string; value: number }[]; unit?: string; empty?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  const total = rows.reduce((a, r) => a + r.value, 0);
  const table = (
    <table className="w-full text-sm">
      <thead className="text-left text-muted"><tr><th className="py-1.5 font-medium">Source</th><th className="py-1.5 text-right font-medium">{unit}</th><th className="py-1.5 text-right font-medium">Share</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.label} className="border-t border-line"><td className="py-1.5">{r.label}</td><td className="py-1.5 text-right tabular-nums">{r.value.toLocaleString()}</td><td className="py-1.5 text-right tabular-nums">{total ? Math.round((r.value / total) * 100) : 0}%</td></tr>)}</tbody>
    </table>
  );
  return (
    <ChartFrame title={title} table={table}>
      {rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">{empty}</p>
      ) : (
        <ul className="space-y-3">
          {rows.map((r) => (
            <li key={r.label} title={`${r.label}: ${r.value.toLocaleString()} ${unit}`}>
              <div className="mb-1 flex justify-between gap-3 text-sm">
                <span className="truncate">{r.label}</span>
                <span className="tabular-nums text-muted">
                  {r.value.toLocaleString()} <span className="text-faint">({total ? Math.round((r.value / total) * 100) : 0}%)</span>
                </span>
              </div>
              <div className="h-2 rounded-full bg-sunken">
                <div className="h-2 rounded-full" style={{ width: `${(r.value / max) * 100}%`, background: 'var(--series-1)' }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </ChartFrame>
  );
}

export function StatTile({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="panel p-5">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 font-serif text-3xl font-semibold tabular-nums">{typeof value === 'number' ? value.toLocaleString() : value}</p>
      {hint && <p className="mt-1 text-xs text-faint">{hint}</p>}
    </div>
  );
}
