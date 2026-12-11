import { renderToStaticMarkup } from 'react-dom/server';
import type { Draft } from './draft';
import { Pc03PrintReport } from './Pc03PrintReport';
import { PC03_PRINT_STYLES } from './printStyles';
import type { Criterion } from './pc03.api';

// Load Paged.js in the print frame so it only transforms the report's styles.
const pagedScript = new URL('../../../../node_modules/pagedjs/dist/paged.min.js', import.meta.url);

type PagedWindow = Window & {
  PagedModule?: {
    Previewer: new () => {
      preview(
        content: DocumentFragment,
        stylesheets: Record<string, string>[],
        target: HTMLElement,
      ): Promise<{ total: number }>;
    };
  };
};

export async function openPc03PrintPreview(draft: Draft, criteria: Criterion[], pdfHash: string | null) {
  const frame = document.createElement('iframe');
  frame.title = 'Bản in PC03';
  frame.tabIndex = -1;
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;top:0;left:-10000px;width:210mm;height:297mm;border:0';
  frame.srcdoc = '<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Biên bản kiểm tra PC03</title></head><body></body></html>';

  try {
    await new Promise<void>((resolve) => {
      frame.addEventListener('load', () => resolve(), { once: true });
      document.body.append(frame);
    });
    const doc = frame.contentDocument;
    const printWindow = frame.contentWindow as PagedWindow | null;
    if (!doc || !printWindow) throw new Error('Print frame is unavailable.');

    const source = doc.createElement('template');
    source.innerHTML = renderToStaticMarkup(<Pc03PrintReport draft={draft} criteria={criteria} pdfHash={pdfHash} />);

    const script = doc.createElement('script');
    script.src = pagedScript.href;
    await new Promise<void>((resolve, reject) => {
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('Could not load the print layout.'));
      doc.head.append(script);
    });

    if (!printWindow.PagedModule) throw new Error('Paged.js is unavailable.');
    const previewer = new printWindow.PagedModule.Previewer();
    const { total } = await previewer.preview(source.content, [{ [window.location.href]: PC03_PRINT_STYLES }], doc.body);
    const pageCount = doc.querySelector('.pc03-page-count');
    if (!total || !pageCount) throw new Error('Could not determine the report page count.');
    pageCount.textContent = String(total);

    printWindow.addEventListener('afterprint', () => frame.remove(), { once: true });
    printWindow.print();
  } catch (error) {
    frame.remove();
    throw error;
  }
}
