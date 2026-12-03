import { MAX_REQUEST_DELAY, REQUEST_DELAY_STORAGE_KEY } from "./constants";

let cachedDelay: number | undefined;

export function normalizeRequestDelay(value: unknown): number {
  const ms = Number(value);

  if (!Number.isFinite(ms) || ms <= 0) {
    return 0;
  }

  return Math.min(Math.round(ms), MAX_REQUEST_DELAY);
}

function readStoredDelay(): number {
  try {
    return normalizeRequestDelay(
      sessionStorage.getItem(REQUEST_DELAY_STORAGE_KEY)
    );
  } catch {
    return 0;
  }
}

function writeStoredDelay(delay: number): void {
  try {
    if (delay === 0) {
      sessionStorage.removeItem(REQUEST_DELAY_STORAGE_KEY);
    } else {
      sessionStorage.setItem(REQUEST_DELAY_STORAGE_KEY, String(delay));
    }
  } catch {
    // sessionStorage can be blocked (e.g. sandboxed iframes); keep the in-memory value.
  }
}

/**
 * Artificial delay in milliseconds applied before every real network request.
 * Kept in sessionStorage so it survives page reloads in the same tab.
 */
export function getRequestDelay(): number {
  cachedDelay ??= readStoredDelay();

  return cachedDelay;
}

export function setRequestDelay(value: unknown): number {
  cachedDelay = normalizeRequestDelay(value);
  writeStoredDelay(cachedDelay);

  return cachedDelay;
}
