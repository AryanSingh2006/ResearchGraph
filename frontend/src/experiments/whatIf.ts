import type { Json, ParamSpec } from '../api/types';

/** Same rules as the backend schema check, so a bad value is caught before the request. */
export function checkParams(specs: ParamSpec[], values: Record<string, string>): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const spec of specs) {
    const raw = values[spec.name];
    if (raw === undefined || raw.trim() === '') {
      errors[spec.name] = 'needs a value';
      continue;
    }
    const value = Number(raw);
    if (Number.isNaN(value)) {
      errors[spec.name] = 'must be a number';
    } else if (spec.kind === 'INT' && !Number.isInteger(value)) {
      errors[spec.name] = 'must be a whole number';
    } else if (value < spec.min || value > spec.max) {
      errors[spec.name] = `must be from ${spec.min} to ${spec.max}`;
    }
  }
  return errors;
}

/** Only the parameters the user changed are sent; the backend keeps the rest of the approved run. */
export function changedParams(specs: ParamSpec[], base: Json, values: Record<string, string>): Json {
  const changed: Json = {};
  for (const spec of specs) {
    const value = Number(values[spec.name]);
    const before = base[spec.name] ?? spec.defaultValue;
    if (!Number.isNaN(value) && value !== before) {
      changed[spec.name] = value;
    }
  }
  return changed;
}

export function initialValues(specs: ParamSpec[], base: Json): Record<string, string> {
  return Object.fromEntries(specs.map((s) => [s.name, String(base[s.name] ?? s.defaultValue)]));
}
