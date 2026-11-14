/** How long the file's blob URL lives; revoking at once can cancel the download in some browsers. */
export const REVOKE_MS = 30_000;

export interface DownloadEnv {
  document: Pick<Document, 'body' | 'createElement'>;
  url: Pick<typeof URL, 'createObjectURL' | 'revokeObjectURL'>;
  setTimeout: (callback: () => void, ms: number) => unknown;
}

function defaultEnv(): DownloadEnv {
  return { document: globalThis.document, url: globalThis.URL, setTimeout: (callback, ms) => globalThis.setTimeout(callback, ms) };
}

/**
 * Hands the browser a file to save under `fileName` (a PDF by default, or the calendar text),
 * through a hidden download link. Nothing leaves the device: the link points at an in-memory
 * blob.
 */
export function triggerDownload(
  data: Uint8Array | string,
  fileName: string,
  mimeType = 'application/pdf',
  env: DownloadEnv = defaultEnv(),
): void {
  const body = env.document?.body;
  if (!body) throw new Error('No page to download from');
  const part = typeof data === 'string' ? data : new Uint8Array(data);
  const blob = new Blob([part], { type: mimeType });
  const url = env.url.createObjectURL(blob);
  const link = env.document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  link.style.display = 'none';
  body.appendChild(link);
  try {
    link.click();
  } catch (error) {
    env.url.revokeObjectURL(url);
    throw error;
  } finally {
    link.remove();
  }
  env.setTimeout(() => env.url.revokeObjectURL(url), REVOKE_MS);
}
