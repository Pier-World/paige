/**
 * Recover from stale cached HTML referencing removed Vite chunks (SPA fallback
 * returns index.html as text/html for missing /assets/* — pair with Netlify
 * Cache-Control on index vs hashed assets).
 */
const CHUNK_RELOAD_SESSION_KEY = '__pier_chunk_reload_attempted';

export function isChunkLoadError(error: unknown): boolean {
  if (error == null) return false;
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && 'message' in error && typeof (error as { message: unknown }).message === 'string'
        ? (error as { message: string }).message
        : String(error);
  return (
    message.includes('Failed to fetch dynamically imported module') ||
    message.includes('Importing a module script failed') ||
    // Safari, when the SPA fallback answers a removed chunk with index.html
    message.includes('is not a valid JavaScript MIME type') ||
    message.includes('error loading dynamically imported module') ||
    message.includes('Unable to preload CSS')
  );
}

/**
 * Records that this tab is about to reload for a stale chunk. Returns false when it already did,
 * or when storage is blocked and a repeat could not be detected: the caller then surfaces the
 * error instead of reloading forever.
 */
function claimChunkReload(): boolean {
  try {
    if (sessionStorage.getItem(CHUNK_RELOAD_SESSION_KEY)) return false;
    sessionStorage.setItem(CHUNK_RELOAD_SESSION_KEY, '1');
    return true;
  } catch {
    return false;
  }
}

export function importWithChunkReloadOnce<T>(importer: () => Promise<T>): Promise<T> {
  return importer()
    .then((mod) => {
      try {
        sessionStorage.removeItem(CHUNK_RELOAD_SESSION_KEY);
      } catch {
        // ignore private mode / blocked storage
      }
      return mod;
    })
    .catch((error: unknown) => {
      if (!isChunkLoadError(error) || !claimChunkReload()) {
        throw error;
      }
      window.location.reload();
      return new Promise(() => {});
    });
}
