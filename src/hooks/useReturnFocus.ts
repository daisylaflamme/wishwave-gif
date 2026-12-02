import { useCallback, useRef } from "react";

/**
 * Remembers which element had focus when a dialog opened and returns focus there
 * when it closes. Radix only does this for dialogs opened with its own Trigger;
 * our dialogs are mostly opened from app state (`open={...}`), where focus would
 * otherwise land on <body> and keyboard / screen-reader users lose their place.
 *
 * Pass the handlers to Radix's `onOpenAutoFocus` and `onCloseAutoFocus`.
 */
export function useReturnFocus() {
  const opener = useRef<HTMLElement | null>(null);

  // Fires just before Radix moves focus into the dialog, while the opener still has it.
  const onOpenAutoFocus = useCallback(() => {
    const el = typeof document !== "undefined" ? document.activeElement : null;
    opener.current = el instanceof HTMLElement && el !== document.body ? el : null;
  }, []);

  const onCloseAutoFocus = useCallback((event: Event) => {
    const el = opener.current;
    opener.current = null;
    if (event.defaultPrevented) return;
    if (el && el.isConnected) {
      event.preventDefault();
      el.focus();
    }
  }, []);

  return { onOpenAutoFocus, onCloseAutoFocus };
}
