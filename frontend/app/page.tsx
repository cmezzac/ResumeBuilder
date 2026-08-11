import UploadArea from "@/components/UploadArea";

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4">
      <div className="mb-10 text-center">
        <h1 className="text-3xl font-bold tracking-tight text-neutral-900">
          Edit your document, not the code.
        </h1>
        <p className="mt-3 text-neutral-500">
          Upload a LaTeX document, edit it visually, and download a polished PDF —
          no LaTeX knowledge required.
        </p>
      </div>
      <UploadArea />
      <p className="mt-8 text-xs text-neutral-400">
        Your formatting, packages, and layout are preserved exactly as uploaded.
      </p>
    </div>
  );
}
