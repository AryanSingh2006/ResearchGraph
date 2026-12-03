import { useMemo, useState } from 'react';
import {
  Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import type { Card, RunSummary } from '../api/types';
import { Select } from '../components/ui';
import { metricAcrossRuns, metricNames, reportedVsObtained, varyingParams } from './charts';

export default function ResultCharts({ card, runs }: { card: Card | null; runs: RunSummary[] }) {
  const pairs = reportedVsObtained(card);
  const metrics = useMemo(() => metricNames(runs), [runs]);
  const params = useMemo(() => varyingParams(runs), [runs]);
  const [metric, setMetric] = useState<string>('');
  const [param, setParam] = useState<string>('');
  const chosenMetric = metric || (metrics.includes('test_accuracy') ? 'test_accuracy' : metrics[0]);
  const chosenParam = param || params[0] || '';
  const points = chosenMetric ? metricAcrossRuns(runs, chosenMetric, chosenParam || null) : [];

  if (pairs.length === 0 && points.length < 2) {
    return null;
  }
  return (
    <section className="rg-chart space-y-5 rounded-xl border border-border bg-surface p-3.5 shadow-xs">
      {pairs.length > 0 && (
        <div>
          <h3 className="mb-2 text-sm font-semibold text-fg">Reported vs obtained</h3>
          <div className="h-56 w-full">
            <ResponsiveContainer>
              <BarChart data={pairs} margin={{ left: -10, right: 10 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="metric" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="reported" name="Reported" fill="var(--rg-chart-2)" radius={[4, 4, 0, 0]} />
                <Bar dataKey="obtained" name="Obtained" fill="var(--rg-chart-1)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
      {points.length >= 2 && (
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
            <h3 className="font-semibold text-fg">Across runs</h3>
            <Select aria-label="Metric" className="h-8! w-auto! text-[13px]" value={chosenMetric} onChange={(e) => setMetric(e.target.value)}>
              {metrics.map((m) => <option key={m} value={m}>{m}</option>)}
            </Select>
            <span className="text-fg-subtle">by</span>
            <Select aria-label="Parameter" className="h-8! w-auto! text-[13px]" value={chosenParam} onChange={(e) => setParam(e.target.value)}>
              <option value="">run number</option>
              {params.map((p) => <option key={p} value={p}>{p}</option>)}
            </Select>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer>
              <LineChart data={points} margin={{ left: -10, right: 10 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="x" type="number" domain={['dataMin', 'dataMax']} tick={{ fontSize: 11 }}
                  label={{ value: chosenParam || 'run', position: 'insideBottom', offset: -2, fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} domain={['auto', 'auto']} />
                <Tooltip />
                <Line dataKey="y" name={chosenMetric} stroke="var(--rg-chart-1)" strokeWidth={2}
                  dot={{ r: 4, fill: 'var(--rg-surface)', strokeWidth: 2 }} activeDot={{ r: 5 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </section>
  );
}
