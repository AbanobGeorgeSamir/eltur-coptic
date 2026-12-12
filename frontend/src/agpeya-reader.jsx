import * as pdfjsLib from 'pdfjs-dist';
import { EventBus, PDFLinkService, PDFViewer } from 'pdfjs-dist/web/pdf_viewer.mjs';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import './agpeya-reader.css';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const pageInput = document.querySelector('#pageNumber');
const pageCountLabel = document.querySelector('#pageCount');
const loadingStatus = document.querySelector('#loadingStatus');
const errorStatus = document.querySelector('#errorStatus');
const viewerContainer = document.querySelector('#viewerContainer');

function reportViewerError(error) {
  if (loadingStatus) loadingStatus.hidden = true;
  if (errorStatus) {
    errorStatus.textContent = 'تعذر عرض الكتاب. يمكنك تنزيل ملف الأجبية من الزر أعلى الصفحة.';
    errorStatus.hidden = false;
  }
  if (import.meta.env?.DEV) {
    console.error('Agpeya PDF viewer error:', error);
  }
}

const eventBus = new EventBus();
const linkService = new PDFLinkService({ eventBus });
const pdfViewer = new PDFViewer({
  container: viewerContainer,
  viewer: document.querySelector('#viewer'),
  eventBus,
  linkService,
});

linkService.setViewer(pdfViewer);

let pendingPage = null;

const parseHashPage = () => {
  const hashPage = Number(new URLSearchParams(window.location.hash.slice(1)).get('page'));
  return Number.isInteger(hashPage) && hashPage > 0 ? hashPage : null;
};

eventBus.on('pagesinit', () => {
  pdfViewer.currentScaleValue = 'page-width';

  const targetPage = pendingPage ?? parseHashPage();
  pendingPage = null;

  if (Number.isInteger(targetPage) && targetPage > 0 && targetPage <= pdfViewer.pagesCount) {
    pdfViewer.currentPageNumber = targetPage;
  }

  if (window.parent !== window) {
    window.parent.postMessage({ type: 'readerReady' }, window.location.origin);
  }
});

eventBus.on('pagechanging', ({ pageNumber }) => {
  if (pageInput) pageInput.value = String(pageNumber);
  if (pdfViewer.pagesCount > 0 && pageCountLabel) {
    pageCountLabel.setAttribute('aria-label', `الصفحة ${pageNumber} من ${pdfViewer.pagesCount}`);
  }
});

pageInput?.addEventListener('change', () => {
  const requestedPage = Number(pageInput.value);
  if (Number.isInteger(requestedPage) && requestedPage > 0 && requestedPage <= pdfViewer.pagesCount) {
    pdfViewer.currentPageNumber = requestedPage;
  } else {
    pageInput.value = String(pdfViewer.currentPageNumber);
  }
});

document.querySelector('#zoomOut')?.addEventListener('click', () => {
  if (!pdfViewer.pagesCount) return;
  pdfViewer.currentScale = Math.max(0.5, pdfViewer.currentScale / 1.15);
});

document.querySelector('#zoomIn')?.addEventListener('click', () => {
  if (!pdfViewer.pagesCount) return;
  pdfViewer.currentScale = Math.min(3, pdfViewer.currentScale * 1.15);
});

document.querySelector('#fitWidth')?.addEventListener('click', () => {
  if (!pdfViewer.pagesCount) return;
  pdfViewer.currentScaleValue = 'page-width';
});

const loadingTask = pdfjsLib.getDocument({ url: '/agpeya.pdf' });
loadingTask.promise.then((pdfDocument) => {
  const hashPage = parseHashPage();
  if (pendingPage === null && hashPage && hashPage <= pdfDocument.numPages) {
    pendingPage = hashPage;
  }
  linkService.setDocument(pdfDocument);
  pdfViewer.setDocument(pdfDocument);
  if (pdfViewer.pagesCount > 0 && hashPage && hashPage <= pdfViewer.pagesCount) {
    pdfViewer.currentPageNumber = hashPage;
  }
  const initialPage = pendingPage ?? (hashPage && hashPage <= pdfDocument.numPages ? hashPage : 1);
  pageCountLabel?.replaceChildren(
    Object.assign(document.createElement('span'), {
      className: 'sr-only',
      textContent: 'عدد صفحات الكتاب ',
    }),
    document.createTextNode(`/ ${pdfDocument.numPages}`),
  );
  pageCountLabel?.setAttribute('aria-label', `الصفحة ${initialPage} من ${pdfDocument.numPages}`);
  if (loadingStatus) loadingStatus.hidden = true;
}).catch(reportViewerError);

const applyReaderTheme = (theme) => {
  const next = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  document.documentElement.style.colorScheme = next;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', next === 'light' ? '#f5f7fb' : '#020617');
};

window.addEventListener('message', (event) => {
  if (event.origin !== window.location.origin || event.source !== window.parent) return;
  if (event.data?.type === 'setTheme') {
    applyReaderTheme(event.data.theme);
    return;
  }
  if (event.data?.type === 'goToPage') {
    const requestedPage = Number(event.data.page);
    if (!Number.isInteger(requestedPage) || requestedPage <= 0) return;
    if (pdfViewer.pagesCount === 0) {
      pendingPage = requestedPage;
      return;
    }
    if (requestedPage <= pdfViewer.pagesCount) {
      pdfViewer.currentPageNumber = requestedPage;
    }
  }
});

window.addEventListener('storage', (event) => {
  if (event.key !== 'eltor-coptic-theme') return;
  const resolved = event.newValue === 'light' || event.newValue === 'dark'
    ? event.newValue
    : (window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
  applyReaderTheme(resolved);
});

window.addEventListener('pagehide', () => loadingTask.destroy(), { once: true });
