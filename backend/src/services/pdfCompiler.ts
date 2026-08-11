// Compiles a document's LaTeX source to PDF with latexmk.
//
// Untrusted input precautions (see plan.md "Compilation Security"):
//  - shell-escape is explicitly disabled
//  - compilation runs in the document's own workspace directory
//  - hard wall-clock timeout; the whole process group is killed on expiry
//  - stripped-down environment (no server secrets leak into the TeX run)
//  - aux/build files live in a per-document build/ dir that can be purged
//
// For production the same command should run inside the container defined in
// docker/latex/Dockerfile with --network=none and memory/CPU limits.

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const COMPILE_TIMEOUT_MS = 45_000;

export interface CompileSuccess {
  ok: true;
  pdf: Buffer;
}

export interface CompileFailure {
  ok: false;
  errors: string[];
  log: string;
}

export type CompileResult = CompileSuccess | CompileFailure;

// Serialize compiles per document and cache the result by source hash so the
// preview and the download button don't trigger duplicate compiles.
const queues = new Map<string, Promise<unknown>>();
const cache = new Map<string, { hash: string; result: CompileResult }>();

export async function compileDocument(docDir: string, source: string): Promise<CompileResult> {
  const hash = createHash("sha256").update(source).digest("hex");
  const cached = cache.get(docDir);
  if (cached && cached.hash === hash) return cached.result;

  const prev = queues.get(docDir) ?? Promise.resolve();
  const run = prev
    .catch(() => {})
    .then(async () => {
      // Re-check the cache: an earlier queued run may have compiled this hash.
      const c = cache.get(docDir);
      if (c && c.hash === hash) return c.result;
      const result = await compileOnce(docDir, source);
      cache.set(docDir, { hash, result });
      return result;
    });
  queues.set(docDir, run);
  return run;
}

async function compileOnce(docDir: string, source: string): Promise<CompileResult> {
  const buildDir = path.join(docDir, "build");
  await fs.mkdir(buildDir, { recursive: true });
  const texPath = path.join(buildDir, "document.tex");
  await fs.writeFile(texPath, source, "utf8");

  const args = [
    "-pdf",
    "-interaction=nonstopmode",
    "-halt-on-error",
    "-file-line-error",
    "-no-shell-escape",
    "document.tex",
  ];

  const output = await new Promise<{ code: number | null; out: string; timedOut: boolean }>(
    (resolve) => {
      const child = spawn("latexmk", args, {
        cwd: buildDir,
        detached: true, // own process group, so we can kill latexmk AND pdflatex
        env: {
          PATH: process.env.PATH ?? "",
          HOME: process.env.HOME ?? "", // TeX needs its texmf cache
          TERM: "dumb",
        },
      });

      let out = "";
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        try {
          process.kill(-child.pid!, "SIGKILL");
        } catch {
          child.kill("SIGKILL");
        }
      }, COMPILE_TIMEOUT_MS);

      child.stdout.on("data", (d) => (out += d));
      child.stderr.on("data", (d) => (out += d));
      child.on("close", (code) => {
        clearTimeout(timer);
        resolve({ code, out, timedOut });
      });
      child.on("error", (err) => {
        clearTimeout(timer);
        resolve({ code: null, out: out + `\n${err.message}`, timedOut });
      });
    },
  );

  if (output.timedOut) {
    return {
      ok: false,
      errors: ["Compilation took too long and was stopped."],
      log: output.out,
    };
  }

  if (output.code === 0) {
    try {
      const pdf = await fs.readFile(path.join(buildDir, "document.pdf"));
      return { ok: true, pdf };
    } catch {
      // fall through to error extraction
    }
  }

  // Prefer the .log file for error extraction; fall back to stdout.
  let log = output.out;
  try {
    log = await fs.readFile(path.join(buildDir, "document.log"), "utf8");
  } catch {
    /* keep stdout */
  }

  return { ok: false, errors: extractErrors(log, output.out), log: truncate(log, 20_000) };
}

function extractErrors(log: string, stdout: string): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const text of [log, stdout]) {
    for (const line of text.split("\n")) {
      const trimmed = line.trim();
      // "file:line: message" (from -file-line-error) or classic "! message"
      if (/^!\s?/.test(trimmed) || /^[^:\s]+\.tex:\d+:/.test(trimmed)) {
        const msg = trimmed.replace(/^!\s?/, "");
        if (!seen.has(msg) && msg.length > 0) {
          seen.add(msg);
          errors.push(msg);
        }
      }
      if (errors.length >= 5) return errors;
    }
  }
  if (errors.length === 0) errors.push("The LaTeX compiler reported an unknown error.");
  return errors;
}

function truncate(s: string, max: number): string {
  return s.length <= max ? s : s.slice(s.length - max);
}
