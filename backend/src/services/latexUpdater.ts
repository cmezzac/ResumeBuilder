// Applies user edits back into the original LaTeX source by splicing text
// into the exact ranges the parser identified. Everything outside an edited
// range is preserved byte-for-byte.

import {
  parseLatex,
  type ListBlock,
  type ServerBlock,
} from "./latexParser.js";

export interface ItemUpdate {
  /** id of an existing item, or undefined for a newly added item */
  id?: string;
  text: string;
}

export interface BlockUpdate {
  id: string;
  /** For section / paragraph blocks */
  text?: string;
  /** For list blocks: full desired item list, in order */
  items?: ItemUpdate[];
  /** For command blocks: values for editable args */
  args?: { id: string; text: string }[];
}

interface Splice {
  start: number;
  end: number;
  text: string;
}

export function applyUpdates(source: string, updates: BlockUpdate[]): string {
  const parsed = parseLatex(source);
  const byId = new Map<string, ServerBlock>();
  for (const b of parsed.blocks) byId.set(b.id, b);

  const splices: Splice[] = [];

  for (const u of updates) {
    const block = byId.get(u.id);
    if (!block) continue; // stale id — ignore

    switch (block.kind) {
      case "section":
      case "subsection":
      case "subsubsection":
        if (typeof u.text === "string") {
          splices.push({ ...block.textRange, text: u.text });
        }
        break;

      case "paragraph":
        if (typeof u.text === "string") {
          splices.push({ ...block.range, text: u.text });
        }
        break;

      case "command":
        if (u.args) {
          for (const argUpdate of u.args) {
            const arg = block.args.find((a) => a.id === argUpdate.id);
            if (arg && arg.editable) {
              splices.push({ ...arg.range, text: argUpdate.text });
            }
          }
        }
        break;

      case "list":
        if (u.items) {
          splices.push(buildListSplice(source, block, u.items));
        }
        break;
    }
  }

  return applySplices(source, splices);
}

function buildListSplice(source: string, block: ListBlock, items: ItemUpdate[]): Splice {
  const existing = new Map(block.items.map((it) => [it.id, it]));

  // Structurally unchanged (same items, same order)? Just splice item texts.
  const sameStructure =
    items.length === block.items.length &&
    items.every((it, k) => it.id === block.items[k].id);

  if (items.length === 0) {
    // List fully emptied: remove the whole environment (an empty itemize
    // does not compile). Extend the range to swallow the surrounding lines.
    let start = block.envRange.start;
    while (start > 0 && (source[start - 1] === " " || source[start - 1] === "\t")) start--;
    if (start > 0 && source[start - 1] === "\n") start--;
    return { start, end: block.envRange.end, text: "" };
  }

  if (sameStructure) {
    // Rebuild the body with per-item text replacement only (cheapest diff),
    // still emitted as one splice over the body for simplicity.
    const parts: string[] = [];
    parts.push(source.slice(block.bodyRange.start, block.items[0].fullRange.start));
    for (let k = 0; k < block.items.length; k++) {
      const it = block.items[k];
      const seg =
        source.slice(it.fullRange.start, it.textRange.start) +
        items[k].text +
        source.slice(it.textRange.end, it.fullRange.end);
      parts.push(seg);
    }
    return { start: block.bodyRange.start, end: block.bodyRange.end, text: parts.join("") };
  }

  // Structural change: rebuild the body from item segments.
  const firstItem = block.items[0];
  const preText =
    block.items.length > 0
      ? source.slice(block.bodyRange.start, lineStart(source, firstItem.fullRange.start))
      : source.slice(block.bodyRange.start, block.bodyRange.end);

  const endLineIndent = (() => {
    // Indentation of the \end{...} line, to keep the closing line tidy.
    const ls = lineStart(source, block.bodyRange.end);
    const ws = source.slice(ls, block.bodyRange.end);
    return /^[ \t]*$/.test(ws) ? ws : "";
  })();

  const segments: string[] = [];
  for (const it of items) {
    if (it.id && existing.has(it.id)) {
      const orig = existing.get(it.id)!;
      const seg =
        source.slice(orig.fullRange.start, orig.textRange.start) +
        it.text +
        source.slice(orig.textRange.end, orig.fullRange.end);
      segments.push(block.itemIndent + seg.trimEnd());
    } else {
      segments.push(`${block.itemIndent}\\item ${it.text}`);
    }
  }

  const body = preText + segments.join("\n") + "\n" + endLineIndent;
  return { start: block.bodyRange.start, end: block.bodyRange.end, text: body };
}

function lineStart(src: string, i: number): number {
  let j = i;
  while (j > 0 && src[j - 1] !== "\n") j--;
  return j;
}

function applySplices(source: string, splices: Splice[]): string {
  const sorted = [...splices].sort((a, b) => a.start - b.start);
  // Reject overlapping splices (would indicate a parser bug).
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].start < sorted[i - 1].end) {
      throw new Error("Overlapping edits detected; refusing to modify document");
    }
  }
  let out = "";
  let cursor = 0;
  for (const s of sorted) {
    out += source.slice(cursor, s.start) + s.text;
    cursor = s.end;
  }
  out += source.slice(cursor);
  return out;
}
