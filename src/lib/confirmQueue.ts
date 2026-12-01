// Write tool confirmations shown one at a time in the app. An answer is bound to the request
// the user saw: it carries that request's id and is ignored once the request is gone or no longer
// on screen, and answers are locked for a moment after a new request appears, so a click meant
// for one request can never approve another.

export interface ConfirmQueueOptions<T> {
  /** The plugin declines unanswered requests after this long; the dialog goes away then too. */
  timeoutMs: number;
  /** Answers are ignored this long after a request is shown. */
  lockMs: number;
  /** Sends the answer to the plugin. */
  respond(id: string, approved: boolean): void;
  /** Called with the request to show, or null when none is left. */
  onChange(current: { id: string; value: T } | null): void;
  now?: () => number;
}

interface Entry<T> {
  id: string;
  value: T;
  timer: ReturnType<typeof setTimeout>;
}

export function createConfirmQueue<T>(options: ConfirmQueueOptions<T>) {
  const now = options.now ?? (() => Date.now());
  const entries: Entry<T>[] = [];
  let shownId: string | null = null;
  let shownAt = 0;

  function changed() {
    const head = entries[0] ?? null;
    if ((head?.id ?? null) !== shownId) {
      shownId = head?.id ?? null;
      shownAt = now();
    }
    options.onChange(head && { id: head.id, value: head.value });
  }

  function remove(id: string) {
    const index = entries.findIndex((e) => e.id === id);
    if (index < 0) return null;
    const [entry] = entries.splice(index, 1);
    clearTimeout(entry.timer);
    return entry;
  }

  function add(id: string, value: T) {
    // No answer is sent on timeout: the plugin has already declined the call.
    const timer = setTimeout(() => {
      if (remove(id)) changed();
    }, options.timeoutMs);
    entries.push({ id, value, timer });
    changed();
  }

  /**
   * Answers the request with `id` if it is the one on screen. Returns false, and does nothing,
   * for a request that timed out, was answered already or is not shown, and during the lock after
   * the request appeared (the dialog stays open, the user can answer again).
   */
  function answer(id: string, approved: boolean): boolean {
    if (id !== shownId || entries[0]?.id !== id) return false;
    if (now() - shownAt < options.lockMs) return false;
    remove(id);
    options.respond(id, approved);
    changed();
    return true;
  }

  return { add, answer, size: () => entries.length };
}
