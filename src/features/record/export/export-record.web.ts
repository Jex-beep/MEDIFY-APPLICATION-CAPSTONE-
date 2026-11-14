import type { ReportModel } from '@/domain/record-report';
import { triggerDownload } from '@/lib/download-file';

import type { ExportResult } from './export-record';
import { PdfLoadError } from './pdf-load-error';

/** The frame must load within this long, and is removed after this long at the latest. */
const TIMEOUT_MS = 60_000;

/**
 * Web (it-6 D8, C40): expo-print would print the app page, so the report is printed from a
 * hidden, sandboxed frame instead. No allow-scripts: nothing in the report can run, and the
 * report's CSP forbids every network request. The user picks "Save as PDF" in the browser's
 * print window; the browser never says whether they did, so neither does Medify.
 */
export function exportRecord(html: string, fileName: string): Promise<ExportResult> {
  return new Promise((resolve, reject) => {
    const doc = globalThis.document;
    if (!doc?.body) {
      reject(new Error('No document to print from'));
      return;
    }
    const frame = doc.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-same-origin allow-modals');
    frame.setAttribute('aria-hidden', 'true');
    frame.setAttribute('tabindex', '-1');
    frame.title = fileName;
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';

    // Some browsers name the saved PDF after the top page's title: lend it the file name
    // while the print window is open, and always give it back.
    const pageTitle = doc.title;
    const restoreTitle = () => {
      doc.title = pageTitle;
    };
    let isLoaded = false;
    const cleanup = () => {
      clearTimeout(timer);
      restoreTitle();
      frame.remove();
    };
    // Never stuck busy: a frame that does not load in time fails the export; one that does is
    // removed after printing, or at this same deadline at the latest.
    const timer = setTimeout(() => {
      cleanup();
      if (!isLoaded) reject(new Error('The print frame did not load'));
    }, TIMEOUT_MS);

    frame.onload = () => {
      isLoaded = true;
      const win = frame.contentWindow;
      if (!win) {
        cleanup();
        reject(new Error('The print frame did not load'));
        return;
      }
      win.addEventListener('afterprint', cleanup, { once: true });
      try {
        doc.title = fileName.replace(/\.pdf$/, '');
        win.focus();
        win.print();
        restoreTitle();
        resolve({ kind: 'printed' });
      } catch (error) {
        cleanup();
        reject(error);
      }
    };
    frame.srcdoc = html;
    doc.body.appendChild(frame);
  });
}

type PdfRendererModule = typeof import('../pdf/render-record-pdf');

/** The only reference to the PDF maker: an async import, so Metro puts it in its own chunk. */
const loadPdfRenderer = (): Promise<PdfRendererModule> => import('../pdf/render-record-pdf');

/**
 * Web "Download PDF" (extra D-E): the PDF maker is loaded on first use (a separate chunk, so
 * it never weighs down the app), makes the PDF in the page, and the browser saves it straight
 * to the downloads. Nothing is sent anywhere.
 */
export async function downloadRecord(
  model: ReportModel,
  fileName: string,
  load: () => Promise<PdfRendererModule> = loadPdfRenderer,
): Promise<ExportResult> {
  let renderer: PdfRendererModule;
  try {
    renderer = await load();
  } catch {
    throw new PdfLoadError();
  }
  const bytes = await renderer.renderRecordPdf(model);
  triggerDownload(bytes, fileName);
  return { kind: 'downloaded', fileName };
}

/** Local files cannot be shared on the web (expo-sharing, SDK 58). */
export async function shareRecord(): Promise<boolean> {
  return false;
}
