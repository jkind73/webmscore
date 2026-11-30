import * as pdfjsLib from 'pdfjs-dist'

pdfjsLib.GlobalWorkerOptions.workerSrc = './pdfjs/pdf.worker.min.mjs'

export interface PdfSession {
  doc: pdfjsLib.PDFDocumentProxy
  pages: number
  cache: Map<string, string>
}

export async function openPdfSession(data: Uint8Array): Promise<PdfSession> {
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(data) })
  const doc = await loadingTask.promise
  return {
    doc,
    pages: doc.numPages,
    cache: new Map(),
  }
}

export async function renderPdfPageDataUrl(
  session: PdfSession,
  pageIndex: number,
  scale = 2.0,
): Promise<{ dataUrl: string; width: number; height: number }> {
  const key = `${pageIndex}:${scale}`
  const page = await session.doc.getPage(pageIndex + 1)
  const viewport = page.getViewport({ scale })

  const cached = session.cache.get(key)
  if (cached) {
    return { dataUrl: cached, width: viewport.width, height: viewport.height }
  }

  const canvas = document.createElement('canvas')
  canvas.width = Math.floor(viewport.width)
  canvas.height = Math.floor(viewport.height)
  const ctx = canvas.getContext('2d')!

  await page.render({ canvasContext: ctx, viewport }).promise
  const dataUrl = canvas.toDataURL('image/png')
  session.cache.set(key, dataUrl)
  return { dataUrl, width: viewport.width, height: viewport.height }
}
