/**
 * What the offline code knows about the server, kept here so the API clients
 * can ask without importing the query client (which imports them).
 */
let knownUnreachable = false;

type Listener = () => void;
const fallbackListeners = new Set<Listener>();

/** Set by the query client whenever its connection check answers. */
export function setServerKnownUnreachable(unreachable: boolean): void {
  knownUnreachable = unreachable;
}

/** True once a connection check has failed and none has passed since. */
export function isServerKnownUnreachable(): boolean {
  return knownUnreachable;
}

/**
 * Runs `listener` when a request failed for connection reasons and saved
 * data was served instead. The query client re-checks the connection then;
 * without this the swallowed error would hide the outage from it.
 */
export function subscribeOfflineFallbackUsed(listener: Listener): () => void {
  fallbackListeners.add(listener);
  return () => {
    fallbackListeners.delete(listener);
  };
}

let fallbackUses = 0;

/**
 * How often saved data stood in for the server so far. Code that needs proof
 * of the server's own answer compares it before and after its reads.
 */
export function offlineFallbackUses(): number {
  return fallbackUses;
}

export function notifyOfflineFallbackUsed(): void {
  fallbackUses += 1;
  for (const listener of [...fallbackListeners]) listener();
}
