import { Router, type Request, type Response } from "express";
import { parseLatex, toClientBlocks } from "../services/latexParser.js";
import { applyUpdates, type BlockUpdate } from "../services/latexUpdater.js";
import { compileDocument } from "../services/pdfCompiler.js";
import { createDocument, getDocument, updateSource } from "../services/store.js";

const MAX_SOURCE_BYTES = 2 * 1024 * 1024; // 2 MB

export const documentsRouter = Router();

/**
 * POST /api/documents
 * Body: { fileName: string, content: string }  (the .tex source as text)
 */
documentsRouter.post("/", async (req: Request, res: Response) => {
  const { fileName, content } = req.body ?? {};
  if (typeof fileName !== "string" || typeof content !== "string") {
    res.status(400).json({ error: "Expected { fileName, content }" });
    return;
  }
  if (!fileName.toLowerCase().endsWith(".tex")) {
    res.status(400).json({ error: "Please upload a .tex file" });
    return;
  }
  if (Buffer.byteLength(content, "utf8") > MAX_SOURCE_BYTES) {
    res.status(413).json({ error: "File is too large (max 2 MB)" });
    return;
  }

  const doc = await createDocument(fileName, content);
  const blocks = toClientBlocks(parseLatex(doc.source));
  res.json({ documentId: doc.id, fileName: doc.fileName, blocks });
});

/** GET /api/documents/:id — current parsed structure */
documentsRouter.get("/:id", async (req, res) => {
  const doc = await getDocument(req.params.id);
  if (!doc) {
    res.status(404).json({ error: "Document not found" });
    return;
  }
  const blocks = toClientBlocks(parseLatex(doc.source));
  res.json({ documentId: doc.id, fileName: doc.fileName, blocks });
});

/**
 * PATCH /api/documents/:id
 * Body: { updates: BlockUpdate[] } — splices edits into the stored source
 * and returns the freshly parsed structure (ids may shift after structural
 * changes such as adding/removing bullets).
 */
documentsRouter.patch("/:id", async (req, res) => {
  const doc = await getDocument(req.params.id);
  if (!doc) {
    res.status(404).json({ error: "Document not found" });
    return;
  }
  const updates = (req.body?.updates ?? []) as BlockUpdate[];
  if (!Array.isArray(updates)) {
    res.status(400).json({ error: "Expected { updates: [...] }" });
    return;
  }

  let newSource: string;
  try {
    newSource = applyUpdates(doc.source, updates);
  } catch (err) {
    res.status(409).json({ error: (err as Error).message });
    return;
  }
  await updateSource(doc.id, newSource);
  const blocks = toClientBlocks(parseLatex(newSource));
  res.json({ documentId: doc.id, fileName: doc.fileName, blocks });
});

/** GET /api/documents/:id/source[?download=1] — current LaTeX source */
documentsRouter.get("/:id/source", async (req, res) => {
  const doc = await getDocument(req.params.id);
  if (!doc) {
    res.status(404).json({ error: "Document not found" });
    return;
  }
  res.setHeader("Content-Type", "application/x-tex; charset=utf-8");
  if (req.query.download) {
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${doc.fileName.replace(/[^\w. -]/g, "_")}"`,
    );
  }
  res.send(doc.source);
});

/**
 * GET /api/documents/:id/pdf[?download=1]
 * Compiles the current source (cached by content hash) and streams the PDF.
 * On compile failure returns 422 with { error, errors, log }.
 */
documentsRouter.get("/:id/pdf", async (req, res) => {
  const doc = await getDocument(req.params.id);
  if (!doc) {
    res.status(404).json({ error: "Document not found" });
    return;
  }

  const result = await compileDocument(doc.dir, doc.source);
  if (!result.ok) {
    res.status(422).json({
      error: "We couldn't generate the PDF.",
      errors: result.errors,
      log: result.log,
    });
    return;
  }

  res.setHeader("Content-Type", "application/pdf");
  if (req.query.download) {
    const pdfName = doc.fileName.replace(/\.tex$/i, "") + ".pdf";
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${pdfName.replace(/[^\w. -]/g, "_")}"`,
    );
  }
  res.send(result.pdf);
});
