"use client";

import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { uploadDocument } from "@/lib/api";

export default function UploadArea() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFile = useCallback(
    async (file: File) => {
      setError(null);
      if (!file.name.toLowerCase().endsWith(".tex")) {
        setError("Please choose a .tex file.");
        return;
      }
      setUploading(true);
      try {
        const content = await file.text();
        const doc = await uploadDocument(file.name, content);
        router.push(`/editor/${doc.documentId}`);
      } catch (err) {
        setError((err as Error).message);
        setUploading(false);
      }
    },
    [router],
  );

  return (
    <div className="w-full max-w-xl">
      <div
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") inputRef.current?.click();
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const file = e.dataTransfer.files[0];
          if (file) void handleFile(file);
        }}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-8 py-16 text-center transition-colors ${
          dragging
            ? "border-blue-400 bg-blue-50"
            : "border-neutral-300 bg-white hover:border-neutral-400"
        }`}
      >
        {uploading ? (
          <>
            <span className="h-6 w-6 animate-spin rounded-full border-2 border-neutral-300 border-t-neutral-600" />
            <p className="mt-4 text-neutral-600">Reading your document…</p>
          </>
        ) : (
          <>
            <p className="text-lg font-medium text-neutral-800">
              Upload your LaTeX document
            </p>
            <p className="mt-2 text-sm text-neutral-500">
              Drag and drop your <span className="font-mono">.tex</span> file
            </p>
            <p className="my-3 text-xs uppercase tracking-wide text-neutral-400">or</p>
            <span className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-neutral-700">
              Choose File
            </span>
          </>
        )}
        <input
          ref={inputRef}
          type="file"
          accept=".tex"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleFile(file);
            e.target.value = "";
          }}
        />
      </div>
      {error && <p className="mt-4 text-center text-sm text-red-500">{error}</p>}
    </div>
  );
}
