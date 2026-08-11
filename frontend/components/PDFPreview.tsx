"use client";

// Renders the compiled PDF for the current document. Re-fetches whenever
// `version` changes; keeps the previous PDF visible while recompiling.

import { useEffect, useRef, useState } from "react";
import type { CompileError } from "@/lib/types";

interface Props {
  docId: string;
  version: number;
}

export default function PDFPreview({ docId, version }: Props) {
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<CompileError | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const urlRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    (async () => {
      try {
        const res = await fetch(`/api/documents/${docId}/pdf?v=${version}`);
        if (cancelled) return;
        if (!res.ok) {
          let err: CompileError = { error: "We couldn't generate the PDF." };
          try {
            err = await res.json();
          } catch {
            /* keep default */
          }
          setError(err);
          setLoading(false);
          return;
        }
        const blob = await res.blob();
        if (cancelled) return;
        const url = URL.createObjectURL(blob);
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        urlRef.current = url;
        setPdfUrl(url);
        setError(null);
        setLoading(false);
      } catch {
        if (!cancelled) {
          setError({ error: "Could not reach the server." });
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [docId, version]);

  useEffect(() => {
    return () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    };
  }, []);

  return (
    <div className="relative h-full w-full bg-neutral-200">
      {pdfUrl && !error && (
        <iframe
          src={`${pdfUrl}#toolbar=0&navpanes=0`}
          title="PDF preview"
          className="h-full w-full border-0"
        />
      )}

      {error && (
        <div className="flex h-full items-center justify-center p-8">
          <div className="max-w-md rounded-xl border border-neutral-300 bg-white p-6 shadow-sm">
            <h3 className="text-base font-semibold text-neutral-900">
              We couldn&apos;t generate the PDF.
            </h3>
            <p className="mt-2 text-sm text-neutral-600">
              There appears to be an issue with the uploaded LaTeX document.
            </p>
            <button
              type="button"
              onClick={() => setShowDetails((s) => !s)}
              className="mt-4 rounded-md border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-50"
            >
              {showDetails ? "Hide Details" : "View Details"}
            </button>
            {showDetails && (
              <pre className="mt-3 max-h-64 overflow-auto rounded-md bg-neutral-900 p-3 text-xs leading-relaxed text-neutral-100">
                {(error.errors ?? [error.error]).join("\n")}
              </pre>
            )}
          </div>
        </div>
      )}

      {loading && (
        <div className="absolute inset-x-0 top-0 z-10 flex items-center gap-2 bg-white/90 px-4 py-2 text-sm text-neutral-500 shadow-sm">
          <span className="h-3 w-3 animate-spin rounded-full border-2 border-neutral-300 border-t-neutral-600" />
          Updating preview…
        </div>
      )}
    </div>
  );
}
