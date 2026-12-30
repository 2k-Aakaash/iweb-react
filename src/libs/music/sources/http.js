// JSON from a provider's API, with a timeout, cancellation, and errors the app can explain.
import { SourceError } from './sourceTypes.js';

const TIMEOUT_MS = 12000;

export const isAbort = (error) => error?.name === 'AbortError';

/** Rejects with an AbortError when `signal` aborts, otherwise with a SourceError. */
export async function fetchJson(url, { signal, timeout = TIMEOUT_MS } = {}) {
  signal?.throwIfAborted();
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal?.addEventListener('abort', cancel, { once: true });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeout);
  try {
    const response = await fetch(url, { signal: controller.signal, credentials: 'omit' });
    if (response.status === 404) throw new SourceError('gone');
    if (response.status === 429) throw new SourceError('busy');
    if (!response.ok) throw new SourceError('service', `HTTP ${response.status}`);
    const text = await response.text();
    try {
      return JSON.parse(text);
    } catch {
      throw new SourceError('service', 'Not JSON');
    }
  } catch (error) {
    if (error instanceof SourceError) throw error;
    if (timedOut) throw new SourceError('timeout');
    if (signal?.aborted) throw signal.reason;
    throw new SourceError(globalThis.navigator?.onLine === false ? 'offline' : 'network', error?.message);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}
