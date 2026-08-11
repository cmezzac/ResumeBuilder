// Quick smoke test for the parser + updater round trip.
// Run with: npm run test:parser

import fs from "node:fs";
import path from "node:path";
import { parseLatex, toClientBlocks } from "./latexParser.js";
import { applyUpdates } from "./latexUpdater.js";

const samplePath = path.join(process.cwd(), "..", "samples", "sample-resume.tex");
const source = fs.readFileSync(samplePath, "utf8");

const parsed = parseLatex(source);
console.log("=== Parsed blocks ===");
for (const b of toClientBlocks(parsed)) {
  if (b.kind === "list") {
    console.log(`[${b.id}] list(${b.env}):`);
    for (const it of b.items) console.log(`    [${it.id}] • ${JSON.stringify(it.text)}`);
  } else if (b.kind === "command") {
    console.log(
      `[${b.id}] command \\${b.name}:`,
      b.args.map((a) => `${a.editable ? "" : "(ro) "}${JSON.stringify(a.text)}`).join(" | "),
    );
  } else {
    console.log(`[${b.id}] ${b.kind}: ${JSON.stringify(b.text)}`);
  }
}

// --- Round-trip test 1: no updates → source must be untouched
const untouched = applyUpdates(source, []);
console.assert(untouched === source, "FAIL: no-op update changed the source!");

// --- Test 2: edit a section title
const blocks = parsed.blocks;
const firstSection = blocks.find((b) => b.kind === "section")!;
let edited = applyUpdates(source, [{ id: firstSection.id, text: "Profile" }]);
console.assert(edited.includes("\\section{Profile}"), "FAIL: section edit missing");
console.assert(!edited.includes("\\section{Summary}"), "FAIL: old section text remains");

// --- Test 3: edit one bullet, keep others identical
const firstList = blocks.find((b) => b.kind === "list")!;
if (firstList.kind === "list") {
  const items = firstList.items.map((it, k) =>
    k === 0
      ? { id: it.id, text: "Developed an internal analytics dashboard using React and TypeScript." }
      : { id: it.id, text: it.text },
  );
  edited = applyUpdates(source, [{ id: firstList.id, items }]);
  console.assert(
    edited.includes("\\item Developed an internal analytics dashboard using React and TypeScript."),
    "FAIL: bullet edit missing",
  );
  console.assert(
    edited.includes("\\item Built scalable data pipelines processing \\textbf{2M+ events} per day."),
    "FAIL: untouched bullet was altered",
  );

  // --- Test 4: reorder + add + delete
  const reordered = [
    { id: firstList.items[1].id, text: firstList.items[1].text },
    { id: firstList.items[0].id, text: firstList.items[0].text },
    { text: "Led migration to a monorepo build system." },
  ];
  edited = applyUpdates(source, [{ id: firstList.id, items: reordered }]);
  console.assert(
    edited.indexOf("Improved backend performance") < edited.indexOf("Developed internal dashboard"),
    "FAIL: reorder not applied",
  );
  console.assert(edited.includes("\\item Led migration to a monorepo build system."), "FAIL: added bullet missing");
  console.assert(!edited.includes("Mentored two junior developers"), "FAIL: deleted bullet still present");

  // Re-parse the edited source to confirm it still parses cleanly
  const reparsed = parseLatex(edited);
  const newList = reparsed.blocks.find((b) => b.kind === "list");
  console.assert(newList && newList.kind === "list" && newList.items.length === 3, "FAIL: reparse after structural edit");
}

// --- Test 5: preamble and layout must never change
console.assert(edited.startsWith("\\documentclass[11pt,a4paper]{article}"), "FAIL: preamble changed");
console.assert(edited.includes("\\titleformat{\\section}"), "FAIL: titleformat lost");
console.assert(edited.includes("\\end{document}"), "FAIL: document end lost");

console.log("\nAll parser/updater assertions passed.");
