"use client";

// A contentEditable field whose value is a LaTeX fragment. The user sees and
// edits rich text; LaTeX syntax stays hidden. Unsupported fragments render as
// protected chips and are preserved verbatim.

import { useEffect, useRef } from "react";
import { domToLatex, latexToHtml } from "@/lib/latexInline";

interface Props {
  value: string;
  onCommit: (latex: string) => void;
  multiline?: boolean;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
  /** Called on Enter in single-line mode (e.g. "add bullet below"). */
  onEnter?: () => void;
  /** Called when Backspace is pressed in an empty field. */
  onEmptyBackspace?: () => void;
}

const COMMIT_DEBOUNCE_MS = 600;

export default function InlineEditable({
  value,
  onCommit,
  multiline = false,
  placeholder = "",
  className = "",
  autoFocus = false,
  onEnter,
  onEmptyBackspace,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const lastCommitted = useRef<string>(value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Render incoming value, but never clobber the element while it has focus.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const isFocused = document.activeElement === el || el.contains(document.activeElement);
    if (!isFocused && value !== lastCommitted.current) {
      el.innerHTML = latexToHtml(value);
      lastCommitted.current = value;
    }
  }, [value]);

  // Initial render + optional autofocus.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.innerHTML = latexToHtml(lastCommitted.current);
    if (autoFocus) {
      el.focus();
      // place caret at end
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const commit = () => {
    const el = ref.current;
    if (!el) return;
    const latex = domToLatex(el);
    if (latex !== lastCommitted.current) {
      lastCommitted.current = latex;
      onCommit(latex);
    }
  };

  const scheduleCommit = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(commit, COMMIT_DEBOUNCE_MS);
  };

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  return (
    <div
      ref={ref}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-multiline={multiline}
      data-placeholder={placeholder}
      spellCheck={false}
      className={className}
      onInput={scheduleCommit}
      onBlur={() => {
        if (timer.current) clearTimeout(timer.current);
        commit();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !multiline) {
          e.preventDefault();
          if (timer.current) clearTimeout(timer.current);
          commit();
          if (onEnter) onEnter();
          else ref.current?.blur();
        }
        if (e.key === "Backspace" && onEmptyBackspace) {
          const text = ref.current?.textContent ?? "";
          if (text.length === 0) {
            e.preventDefault();
            onEmptyBackspace();
          }
        }
        if (e.key === "Escape") {
          ref.current?.blur();
        }
      }}
      onPaste={(e) => {
        // Paste as plain text only — foreign HTML would corrupt serialization.
        e.preventDefault();
        const text = e.clipboardData.getData("text/plain");
        document.execCommand("insertText", false, text);
      }}
    />
  );
}
