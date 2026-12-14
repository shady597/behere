import { useSyncExternalStore } from 'react';

function subscribeToNow(onStoreChange: () => void): () => void {
  const id = setInterval(onStoreChange, 1000);
  return () => clearInterval(id);
}

// Whole-second snapshot: changes once per second, so React can cache/compare it.
function getNowMs(): number {
  return Math.floor(Date.now() / 1000) * 1000;
}

function getServerNowMs(): number {
  return 0;
}

/** Ticking clock for countdowns, via an external store (no setState-in-effect). */
export function useNowMs(): number {
  return useSyncExternalStore(subscribeToNow, getNowMs, getServerNowMs);
}
