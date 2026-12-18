/**
 * Review20 pass2 (CSP): print documents written into window.open('')
 * inherit the opener's Content-Security-Policy, so inline <script> and
 * onclick/onload attributes inside them are blocked on Vercel — the
 * auto-print never fired and the print/close buttons were dead. The
 * opener wires everything itself instead: it can reach the same-origin
 * print window's document and attach real listeners / call print().
 * Print HTML therefore carries only data-print-action markers, never
 * inline handlers (also keeps saved .html reprints working, since
 * reprintRegisteredFile wires the window the same way).
 */
export interface PrintWindowLike {
  document: {
    readyState?: string;
    body?: { dataset?: Record<string, string> } | null;
    querySelectorAll: (selector: string) => ArrayLike<{
      dataset?: Record<string, string>;
      classList?: { contains: (name: string) => boolean };
      addEventListener: (type: string, listener: () => void) => void;
    }>;
  };
  focus?: () => void;
  print: () => void;
  close: () => void;
  addEventListener?: (type: string, listener: () => void) => void;
}

export interface WirePrintWindowOptions {
  /** Call print() once the document has loaded (default true). */
  autoPrint?: boolean;
  /** Close the window after printing. Defaults to the document's
   *  data-print-close-after="true" body marker when present. */
  closeAfterPrint?: boolean;
  /** Render/font settle delay before printing (default 350ms). */
  delayMs?: number;
}

export function wirePrintWindow(
  printWindow: PrintWindowLike | null | undefined,
  options: WirePrintWindowOptions = {},
): void {
  if (!printWindow) return;
  const delayMs = options.delayMs ?? 350;
  try {
    const buttons = printWindow.document.querySelectorAll(
      '[data-print-action], .btn-print, .btn-close',
    );
    for (let i = 0; i < buttons.length; i += 1) {
      const button = buttons[i];
      const action =
        button.dataset?.printAction ||
        (button.classList?.contains('btn-close') ? 'close' : 'print');
      button.addEventListener('click', () => {
        try {
          if (action === 'close') printWindow.close();
          else {
            printWindow.focus?.();
            printWindow.print();
          }
        } catch {
          // A closed/blocked print window must not break the caller.
        }
      });
    }

    const closeAfterPrint =
      options.closeAfterPrint ??
      printWindow.document.body?.dataset?.printCloseAfter === 'true';
    if (closeAfterPrint && printWindow.addEventListener) {
      printWindow.addEventListener('afterprint', () => {
        try {
          printWindow.close();
        } catch {
          // already gone
        }
      });
    }

    const autoPrint =
      options.autoPrint ??
      printWindow.document.body?.dataset?.printAuto !== 'false';
    if (!autoPrint) return;
    let printed = false;
    const doPrint = () => {
      if (printed) return;
      printed = true;
      try {
        printWindow.focus?.();
        printWindow.print();
      } catch {
        // popup was closed before the timer fired
      }
    };
    const schedule = () => setTimeout(doPrint, delayMs);
    if (printWindow.document.readyState === 'complete') {
      schedule();
    } else if (printWindow.addEventListener) {
      printWindow.addEventListener('load', schedule);
      // Safety net: a font/image that never finishes must not swallow
      // the auto-print entirely.
      setTimeout(doPrint, delayMs + 3000);
    } else {
      schedule();
    }
  } catch {
    // Cross-origin or already-closed window: leave the document as-is;
    // the user can still print manually with Ctrl+P.
  }
}
