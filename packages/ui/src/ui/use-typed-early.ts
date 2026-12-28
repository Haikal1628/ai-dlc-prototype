import { type Ref, useEffect, useImperativeHandle, useRef } from "react";

type Field = HTMLInputElement | HTMLTextAreaElement;
/** Only fields that hold what was typed as it was typed; a color or a date changes its own value. */
const TEXT = new Set(["text", "search", "email", "password", "tel", "url", "textarea"]);
/** The browser may drop a line break or an outer space from the value it was given: that is no typing. */
const plain = (s: string) => s.replace(/[\r\n]+/g, "").trim();

/**
 * Text typed (or filled in by a password manager) before the page was ready. The server's HTML shows the field first;
 * React takes it over later, keeps the text but tells nobody, and its next render writes the form's empty value over
 * it. So a field that opens with other text than its form gave it reports that text once, as if typed now.
 * Returns the ref for the field; the caller's own ref still gets it.
 */
export function useTypedEarly<E extends Field>(outer: Ref<E> | undefined): Ref<E> {
  const field = useRef<E>(null);
  useImperativeHandle(outer, () => field.current!, []);
  // Not a layout effect: a form's own layout effects may still set its opening values.
  useEffect(() => {
    const el = field.current;
    if (!el || !TEXT.has(el.type) || el.readOnly || plain(el.value) === plain(el.defaultValue)) return;
    const text = el.value, start = el.selectionStart, end = el.selectionEnd;
    // React hears a change only when the text differs from what it saw last: show it the old text, then the typed one.
    el.value = el.defaultValue;
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, text);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    if (start !== null && el.ownerDocument.activeElement === el) el.setSelectionRange(start, end);
  }, []);
  return field;
}
