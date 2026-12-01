import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createConfirmQueue } from '@/lib/confirmQueue';

const TIMEOUT = 120_000;
const LOCK = 500;

function setup() {
  const respond = vi.fn();
  const shown: (string | null)[] = [];
  const queue = createConfirmQueue<string>({
    timeoutMs: TIMEOUT,
    lockMs: LOCK,
    respond,
    onChange: (current) => shown.push(current?.id ?? null),
  });
  const current = () => shown[shown.length - 1] ?? null;
  return { queue, respond, current };
}

describe('confirm queue', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows requests one at a time and answers the one on screen', () => {
    const { queue, respond, current } = setup();
    queue.add('a', 'pause A');
    queue.add('b', 'pause B');
    expect(current()).toBe('a');
    vi.advanceTimersByTime(LOCK);
    expect(queue.answer('a', true)).toBe(true);
    expect(respond).toHaveBeenCalledWith('a', true);
    expect(current()).toBe('b');
  });

  it('ignores an answer with a stale id', () => {
    const { queue, respond, current } = setup();
    queue.add('a', 'pause A');
    queue.add('b', 'delete B');
    vi.advanceTimersByTime(LOCK);
    queue.answer('a', false);
    vi.advanceTimersByTime(LOCK);
    // A second click still carrying the id of the request that was rendered before.
    expect(queue.answer('a', true)).toBe(false);
    // An id that is queued but not on screen cannot be answered either.
    queue.add('c', 'trigger C');
    expect(queue.answer('c', true)).toBe(false);
    expect(respond).toHaveBeenCalledTimes(1);
    expect(current()).toBe('b');
  });

  it('cannot approve a request that timed out, and never answers it for the plugin', () => {
    const { queue, respond, current } = setup();
    queue.add('a', 'pause A');
    vi.advanceTimersByTime(TIMEOUT - 1000);
    queue.add('b', 'delete B');
    vi.advanceTimersByTime(1000);
    expect(current()).toBe('b');
    expect(queue.answer('a', true)).toBe(false);
    expect(respond).not.toHaveBeenCalled();
    expect(queue.size()).toBe(1);
  });

  it('locks answers right after the request on screen changes', () => {
    const { queue, respond } = setup();
    queue.add('a', 'pause A');
    queue.add('b', 'delete B');
    expect(queue.answer('a', true)).toBe(false);
    vi.advanceTimersByTime(LOCK);
    expect(queue.answer('a', true)).toBe(true);
    // B appeared with the answer to A; an immediate click on it is ignored.
    expect(queue.answer('b', true)).toBe(false);
    vi.advanceTimersByTime(LOCK - 1);
    expect(queue.answer('b', true)).toBe(false);
    vi.advanceTimersByTime(1);
    expect(queue.answer('b', true)).toBe(true);
    expect(respond.mock.calls).toEqual([
      ['a', true],
      ['b', true],
    ]);
  });

  it('clears the timeout of an answered request', () => {
    const { queue, current } = setup();
    queue.add('a', 'pause A');
    vi.advanceTimersByTime(LOCK);
    queue.answer('a', true);
    expect(vi.getTimerCount()).toBe(0);
    expect(current()).toBeNull();
  });
});
