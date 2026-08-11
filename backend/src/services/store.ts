// File-backed document store. Each uploaded document gets a workspace dir:
//   .data/docs/<id>/source.tex   current LaTeX source (edits applied in place)
//   .data/docs/<id>/meta.json    original file name etc.
//   .data/docs/<id>/build/       latexmk workspace (disposable)

import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const DATA_DIR = path.join(process.cwd(), ".data", "docs");

export interface DocumentRecord {
  id: string;
  fileName: string;
  source: string;
  dir: string;
}

function docDir(id: string): string {
  // ids are hex-only (validated below), so this cannot escape DATA_DIR
  return path.join(DATA_DIR, id);
}

function isValidId(id: string): boolean {
  return /^[a-f0-9]{12}$/.test(id);
}

export async function createDocument(fileName: string, source: string): Promise<DocumentRecord> {
  const id = randomBytes(6).toString("hex");
  const dir = docDir(id);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, "source.tex"), source, "utf8");
  await fs.writeFile(
    path.join(dir, "meta.json"),
    JSON.stringify({ fileName, createdAt: new Date().toISOString() }, null, 2),
    "utf8",
  );
  return { id, fileName, source, dir };
}

export async function getDocument(id: string): Promise<DocumentRecord | null> {
  if (!isValidId(id)) return null;
  const dir = docDir(id);
  try {
    const [source, metaRaw] = await Promise.all([
      fs.readFile(path.join(dir, "source.tex"), "utf8"),
      fs.readFile(path.join(dir, "meta.json"), "utf8"),
    ]);
    const meta = JSON.parse(metaRaw) as { fileName: string };
    return { id, fileName: meta.fileName, source, dir };
  } catch {
    return null;
  }
}

export async function updateSource(id: string, source: string): Promise<void> {
  if (!isValidId(id)) throw new Error("invalid document id");
  await fs.writeFile(path.join(docDir(id), "source.tex"), source, "utf8");
}
