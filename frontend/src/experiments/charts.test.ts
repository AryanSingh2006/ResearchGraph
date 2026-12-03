import { describe, expect, it } from 'vitest';
import { run } from '../test/fixtures';
import { parseMetrics } from './CreateExperimentDialog';
import { metricAcrossRuns, metricNames, reportedVsObtained, varyingParams } from './charts';

const runs = [
  run('a', { dropout: 0.5, seed: 0 }, { test_accuracy: 0.83, test_loss: 1.0, train_size: 80, seconds: 1.2 }),
  run('b', { dropout: 0.0, seed: 0 }, { test_accuracy: 0.82, test_loss: 1.7, train_size: 80 }),
  run('c', { dropout: 0.2, seed: 0 }, null, 'FAILED'),
];

describe('chart data', () => {
  it('pairs reported and obtained numbers from the card', () => {
    expect(reportedVsObtained({ metrics: [{ metric: 'acc', reported: 0.9, obtained: 0.8, difference: -0.1, relativeDifference: -0.11, withinTolerance: false }] }))
      .toEqual([{ metric: 'acc', reported: 0.9, obtained: 0.8 }]);
    expect(reportedVsObtained(null)).toEqual([]);
  });

  it('lists metrics worth plotting and parameters that changed', () => {
    expect(metricNames(runs)).toEqual(['test_accuracy', 'test_loss']);
    expect(varyingParams(runs)).toEqual(['dropout']);
  });

  it('plots successful runs against a parameter, sorted by it', () => {
    expect(metricAcrossRuns(runs, 'test_accuracy', 'dropout')).toEqual([
      { x: 0, y: 0.82, run: 'run 2' }, { x: 0.5, y: 0.83, run: 'run 1' },
    ]);
    expect(metricAcrossRuns(runs, 'test_accuracy', null).map((p) => p.x)).toEqual([1, 2]);
  });

  it('reads reported metrics typed as name=value', () => {
    expect(parseMetrics('test_accuracy=0.83, gap = 0.15')).toEqual({ test_accuracy: 0.83, gap: 0.15 });
    expect(parseMetrics('')).toEqual({});
    expect(parseMetrics('accuracy high')).toBe('"accuracy high" should look like name=number');
  });
});
