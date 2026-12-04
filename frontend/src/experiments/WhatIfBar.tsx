import { type FormEvent, useState } from 'react';
import type { Json, ParamSpec } from '../api/types';
import { SparkleIcon } from '../components/icons';
import { Button, ErrorText, inputClass } from '../components/ui';
import { changedParams, checkParams, initialValues } from './whatIf';

interface Props {
  specs: ParamSpec[];
  base: Json;
  /** Values to load, e.g. from a suggestion; applied on top of base. */
  preset?: Json;
  busy: boolean;
  error: unknown;
  onRun: (params: Json) => void;
}

export default function WhatIfBar({ specs, base, preset, busy, error, onRun }: Props) {
  const [values, setValues] = useState(() => initialValues(specs, { ...base, ...preset }));
  const errors = checkParams(specs, values);
  const changes = changedParams(specs, base, values);
  const nothingChanged = Object.keys(changes).length === 0;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (Object.keys(errors).length === 0 && !nothingChanged) onRun(changes);
  };

  return (
    <form noValidate onSubmit={submit} className="rounded-xl border border-border bg-surface p-4" aria-label="What if">
      <h2 className="flex items-center gap-2 text-title-sm text-fg"><SparkleIcon size={16} className="text-fg-subtle" />What if…</h2>
      <p className="mt-1 text-body-sm text-fg-subtle">Change a value and run the same script again.</p>
      <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3">
        {specs.map((s) => {
          const changed = s.name in changes;
          // "any" for decimals: with a fixed step the browser refuses values like 0.1 and blocks the submit
          const step = s.kind === 'INT' ? 1 : 'any';
          return (
            <label key={s.name} className="min-w-0">
              <span className={`mb-1.5 block truncate font-mono text-mono-sm ${changed ? 'text-accent-text' : 'text-fg-muted'}`} title={s.description ?? undefined}>
                {s.name}{changed && ' *'}
              </span>
              <input
                type="number"
                aria-label={s.name}
                step={step}
                min={s.min}
                max={s.max}
                value={values[s.name] ?? ''}
                onChange={(e) => setValues({ ...values, [s.name]: e.target.value })}
                aria-invalid={!!errors[s.name] || undefined}
                className={`${inputClass} h-9 font-mono text-mono tabular-nums ${changed ? 'border-accent/50' : ''}`}
              />
              <span className={`mt-1.5 block text-caption ${errors[s.name] ? 'text-error-text' : 'text-fg-subtle'}`}>
                {errors[s.name] ?? `${s.min} to ${s.max}`}
              </span>
            </label>
          );
        })}
      </div>
      <ErrorText error={error} />
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={busy || nothingChanged || Object.keys(errors).length > 0}>
          {busy ? 'Starting…' : 'Run with these values'}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setValues(initialValues(specs, base))}>Reset</Button>
        <span className="text-caption text-fg-subtle">
          {nothingChanged ? 'Change a value to try it.' : 'Runs without a new approval, the script stays the same.'}
        </span>
      </div>
    </form>
  );
}
