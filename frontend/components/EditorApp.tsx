"use client";

// Editor page: top bar + visual editor (left) + PDF preview (right).
// Owns the document state, the debounced save queue, and download.

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { fetchDocument, saveUpdates } from "@/lib/api";
import type { BlockUpdate, ClientBlock, DocumentState, ItemUpdate } from "@/lib/types";
import Editor from "./Editor";
import PDFPreview from "./PDFPreview";

const SAVE_DEBOUNCE_MS = 500;

interface Props {
  docId: string;
}

export default function EditorApp({ docId }: Props) {
  const [doc, setDoc] = useState<DocumentState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [previewVersion, setPreviewVersion] = useState(1);
  const [downloading, setDownloading] = useState(false);
  const [focusTarget, setFocusTarget] = useState<{ listId: string; index: number } | null>(null);

  const pending = useRef<Map<string, BlockUpdate>>(new Map());
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushChain = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    fetchDocument(docId)
      .then(setDoc)
      .catch((err: Error) => setLoadError(err.message));
  }, [docId]);

  const flushNow = useCallback((): Promise<void> => {
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    flushChain.current = flushChain.current.then(async () => {
      if (pending.current.size === 0) return;
      const updates = Array.from(pending.current.values());
      pending.current = new Map();
      setSaving(true);
      try {
        const fresh = await saveUpdates(docId, updates);
        // Structural ids may have shifted; adopt the server's view. Focused
        // text fields protect themselves from being clobbered.
        setDoc(fresh);
        setSaveError(null);
        setPreviewVersion((v) => v + 1);
      } catch (err) {
        setSaveError((err as Error).message);
      } finally {
        setSaving(false);
      }
    });
    return flushChain.current;
  }, [docId]);

  const scheduleFlush = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void flushNow(), SAVE_DEBOUNCE_MS);
  }, [flushNow]);

  const queueUpdate = useCallback(
    (update: BlockUpdate, immediate = false) => {
      const existing = pending.current.get(update.id);
      pending.current.set(update.id, { ...existing, ...update });
      if (immediate) void flushNow();
      else scheduleFlush();
    },
    [flushNow, scheduleFlush],
  );

  // ----- Edit handlers -------------------------------------------------

  const editBlockText = useCallback(
    (blockId: string, text: string) => {
      setDoc((d) => {
        if (!d) return d;
        return {
          ...d,
          blocks: d.blocks.map((b) =>
            b.id === blockId && (b.kind === "paragraph" || b.kind === "section" || b.kind === "subsection" || b.kind === "subsubsection")
              ? { ...b, text }
              : b,
          ),
        };
      });
      queueUpdate({ id: blockId, text });
    },
    [queueUpdate],
  );

  const editCommandArg = useCallback(
    (blockId: string, argId: string, text: string) => {
      setDoc((d) => {
        if (!d) return d;
        return {
          ...d,
          blocks: d.blocks.map((b) =>
            b.id === blockId && b.kind === "command"
              ? { ...b, args: b.args.map((a) => (a.id === argId ? { ...a, text } : a)) }
              : b,
          ),
        };
      });
      const existing = pending.current.get(blockId);
      const args = existing?.args ? [...existing.args.filter((a) => a.id !== argId)] : [];
      args.push({ id: argId, text });
      queueUpdate({ id: blockId, args });
    },
    [queueUpdate],
  );

  /** Apply a list mutation locally, then queue the full item list. */
  const mutateList = useCallback(
    (
      blockId: string,
      mutate: (items: ItemUpdate[]) => ItemUpdate[],
      opts: { immediate?: boolean; focusIndex?: number | null } = {},
    ) => {
      setDoc((d) => {
        if (!d) return d;
        const blocks = d.blocks.map((b) => {
          if (b.id !== blockId || b.kind !== "list") return b;
          const current: ItemUpdate[] = b.items.map((it) => ({ id: it.id, text: it.text }));
          const next = mutate(current);
          queueUpdate({ id: blockId, items: next }, opts.immediate ?? false);
          return {
            ...b,
            items: next.map((it, k) => ({ id: it.id ?? "", text: it.text })),
          };
        });
        return { ...d, blocks };
      });
      if (opts.focusIndex !== undefined) {
        setFocusTarget(opts.focusIndex === null ? null : { listId: blockId, index: opts.focusIndex });
      }
    },
    [queueUpdate],
  );

  const listHandlers = {
    editItem: (blockId: string, index: number, text: string) =>
      mutateList(blockId, (items) => items.map((it, k) => (k === index ? { ...it, text } : it))),
    addItem: (blockId: string, afterIndex: number | null) =>
      mutateList(
        blockId,
        (items) => {
          const next = [...items];
          const at = afterIndex === null ? next.length : afterIndex + 1;
          next.splice(at, 0, { text: "" });
          return next;
        },
        {
          immediate: true,
          focusIndex: afterIndex === null ? undefined : afterIndex + 1,
        },
      ),
    deleteItem: (blockId: string, index: number) =>
      mutateList(blockId, (items) => items.filter((_, k) => k !== index), {
        immediate: true,
        focusIndex: index > 0 ? index - 1 : null,
      }),
    reorder: (blockId: string, from: number, to: number) =>
      mutateList(
        blockId,
        (items) => {
          const next = [...items];
          const [moved] = next.splice(from, 1);
          next.splice(to, 0, moved);
          return next;
        },
        { immediate: true },
      ),
  };

  // Focus target for a just-added bullet: handled via Editor props. When
  // items.length for the target list changes again, clear it.
  useEffect(() => {
    if (!focusTarget) return;
    const t = setTimeout(() => setFocusTarget(null), 1500);
    return () => clearTimeout(t);
  }, [focusTarget]);

  // ----- Download ------------------------------------------------------

  const download = useCallback(async () => {
    setDownloading(true);
    try {
      await flushNow();
      const res = await fetch(`/api/documents/${docId}/pdf?download=1`);
      if (!res.ok) {
        // Compile failed: surface it in the preview pane by bumping version.
        setPreviewVersion((v) => v + 1);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = (doc?.fileName ?? "document.tex").replace(/\.tex$/i, "") + ".pdf";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setDownloading(false);
    }
  }, [docId, doc?.fileName, flushNow]);

  const downloadTex = useCallback(async () => {
    await flushNow();
    const res = await fetch(`/api/documents/${docId}/source?download=1`);
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = doc?.fileName ?? "document.tex";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, [docId, doc?.fileName, flushNow]);

  // ----- Render --------------------------------------------------------

  if (loadError) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4">
        <p className="text-neutral-600">{loadError}</p>
        <Link href="/" className="text-sm font-medium text-blue-600 hover:underline">
          ← Upload a document
        </Link>
      </div>
    );
  }

  if (!doc) {
    return (
      <div className="flex min-h-screen items-center justify-center text-neutral-400">
        Loading document…
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col">
      {/* Top bar */}
      <header className="flex shrink-0 items-center justify-between border-b border-neutral-200 bg-white px-4 py-2.5">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="rounded-md px-2 py-1 text-sm font-semibold tracking-tight text-neutral-900 transition-colors hover:bg-neutral-100"
            title="Upload another document"
          >
            ⬒ LaTeX Editor
          </Link>
          <span className="text-sm text-neutral-500">{doc.fileName}</span>
          <span className="w-20 text-xs text-neutral-400">
            {saving ? "Saving…" : saveError ? "" : "Saved"}
          </span>
          {saveError && (
            <span className="text-xs text-red-500" title={saveError}>
              Couldn&apos;t save changes
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void downloadTex()}
            title="Download the updated LaTeX source"
            className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-100"
          >
            Download .tex
          </button>
          <button
            type="button"
            onClick={() => void download()}
            disabled={downloading}
            className="rounded-lg bg-neutral-900 px-4 py-1.5 text-sm font-medium text-white transition-colors hover:bg-neutral-700 disabled:opacity-50"
          >
            {downloading ? "Preparing…" : "Download PDF"}
          </button>
        </div>
      </header>

      {/* Editor | Preview */}
      <div className="flex min-h-0 flex-1">
        <main className="w-1/2 overflow-y-auto border-r border-neutral-200 bg-white">
          <div className="mx-auto max-w-2xl px-8 py-8">
            <Editor
              blocks={doc.blocks}
              focusTarget={focusTarget}
              onEditText={editBlockText}
              onEditArg={editCommandArg}
              listHandlers={listHandlers}
            />
          </div>
        </main>
        <aside className="w-1/2">
          <PDFPreview docId={docId} version={previewVersion} />
        </aside>
      </div>
    </div>
  );
}

export type { ClientBlock };
