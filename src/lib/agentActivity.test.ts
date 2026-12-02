import { describe, expect, it } from 'vitest';
import type { ActivityEntry, RunningCall } from 'tauri-plugin-agent-bridge-api';
import {
  formatDuration,
  formatElapsed,
  indicatorView,
  LINGER_MS,
  progressPercent,
} from '@/lib/agentActivity';

function call(id: number, phase: RunningCall['phase'] = 'running'): RunningCall {
  return {
    id,
    tool: `tool_${id}`,
    access: 'read',
    args: '{}',
    client: 'claude-code',
    phase,
    startedMs: 0,
    progress: null,
  };
}

function entry(id: number, timestampMs: number): ActivityEntry {
  return {
    id,
    tool: `tool_${id}`,
    access: 'read',
    args: '{}',
    durationMs: 120,
    outcome: 'ok',
    error: null,
    timestampMs,
  };
}

describe('indicator view', () => {
  it('puts calls waiting for confirmation first', () => {
    const view = indicatorView(
      { running: [call(1), call(3, 'confirming'), call(2)], recent: [] },
      0,
    );
    expect(view.running.map((c) => c.id)).toEqual([3, 1, 2]);
    expect(view.finished).toBeNull();
  });

  it('shows the last finished call only while it is fresh and nothing runs', () => {
    const recent = [entry(5, 10_000), entry(4, 9_000)];
    expect(indicatorView({ running: [], recent }, 10_500).finished?.id).toBe(5);
    expect(indicatorView({ running: [], recent }, 10_000 + LINGER_MS).finished).toBeNull();
    expect(indicatorView({ running: [call(6)], recent }, 10_500).finished).toBeNull();
    expect(indicatorView({ running: [], recent: [] }, 0).finished).toBeNull();
  });
});

describe('progress and time', () => {
  it('turns progress into a clamped percentage when the total is known', () => {
    expect(progressPercent(null)).toBeNull();
    expect(progressPercent({ progress: 3, total: null, message: 'x' })).toBeNull();
    expect(progressPercent({ progress: 1, total: 3, message: null })).toBe(33);
    expect(progressPercent({ progress: 5, total: 3, message: null })).toBe(100);
  });

  it('formats elapsed time and durations', () => {
    expect(formatElapsed(-5)).toBe('0 s');
    expect(formatElapsed(12_900)).toBe('12 s');
    expect(formatElapsed(65_000)).toBe('1:05');
    expect(formatDuration(350)).toBe('350 ms');
    expect(formatDuration(1_240)).toBe('1.2 s');
    expect(formatDuration(125_000)).toBe('2:05');
  });
});
