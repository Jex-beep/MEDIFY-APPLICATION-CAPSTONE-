/** The PDF maker could not be loaded (usually: offline before the first download). */
export class PdfLoadError extends Error {
  constructor(message = 'The PDF maker could not be loaded') {
    super(message);
    this.name = 'PdfLoadError';
  }
}
