# LaTeX Visual Editor

Turn an existing LaTeX document into an intuitive visual editing experience:

**Upload LaTeX → Edit Visually → Preview PDF → Download PDF**

You edit your document — sections, paragraphs, bullet points — like a
lightweight document editor. LaTeX stays in the background as the formatting
and PDF engine. The original source is never regenerated: edits are spliced
into the exact character ranges they belong to, so custom templates, packages,
macros, and layout are preserved byte-for-byte.

## Project structure

```
├── frontend/   Next.js + TypeScript + Tailwind (visual editor, PDF preview)
├── backend/    Express + TypeScript (parsing, editing, LaTeX compilation)
│   └── src/
│       ├── routes/documents.ts        REST API
│       └── services/
│           ├── latexParser.ts         source → editable blocks (with ranges)
│           ├── latexUpdater.ts        edits → spliced back into source
│           ├── pdfCompiler.ts         latexmk compilation (sandboxed flags)
│           └── store.ts               file-backed document workspaces
├── samples/    sample resume for trying it out
└── docker/     isolated LaTeX compile container for production
```

## Requirements

- Node.js 20+
- A LaTeX distribution providing `latexmk` and `pdflatex`
  (macOS: [MacTeX](https://www.tug.org/mactex/), Linux: TeX Live)

## Getting started

```bash
npm run install:all   # installs root, backend, and frontend deps
npm run dev           # starts backend (:4000) and frontend (:3000)
```

Open http://localhost:3000 and upload a `.tex` file
(try `samples/sample-resume.tex`).

## API

| Method | Path                       | Description                              |
| ------ | -------------------------- | ---------------------------------------- |
| POST   | `/api/documents`           | Upload `{ fileName, content }`, returns parsed blocks |
| GET    | `/api/documents/:id`       | Current parsed structure                 |
| PATCH  | `/api/documents/:id`       | Apply `{ updates: [...] }`, returns fresh structure |
| GET    | `/api/documents/:id/pdf`   | Compile & stream PDF (`?download=1` for attachment) |
| GET    | `/api/documents/:id/source`| Current LaTeX source (`?download=1` for attachment) |

The frontend proxies `/api/*` to the backend (see `frontend/next.config.ts`;
set `BACKEND_URL` to override).

## How editing preserves your LaTeX

1. The parser walks the document body and records the exact character range of
   every editable region: `\section{…}` titles, `\item` texts,
   paragraphs, and text-like arguments of custom macros
   (e.g. `\resumeItem{…}` in resume templates).
2. Unsupported content (preamble, custom environments' plumbing, math, tables,
   `\vspace`, …) is never touched.
3. Inline formatting (`\textbf`, `\textit`, escaped characters like `\%`) is
   rendered as rich text in the editor; anything that can't be safely
   round-tripped appears as a small protected chip and is written back
   verbatim.
4. Saving splices only the edited ranges into the stored source — a no-op edit
   produces a byte-identical file (`npm run test:parser` asserts this).

## Compilation security

Uploaded LaTeX is treated as untrusted:

- `-no-shell-escape` is always passed to `latexmk`
- compiles run with a stripped environment and a 45s hard timeout
  (the whole process group is killed)
- each document compiles in its own workspace under `backend/.data/`

For production deployments, compile inside the container defined in
`docker/latex/Dockerfile` with `--network=none` and memory/CPU limits — see
the comments in that file.

## Development

```bash
npm run test:parser   # parser/updater round-trip smoke test
```
