// LaTeX structural parser.
//
// Parses a .tex source string into a flat list of editable blocks, each of
// which records the exact character ranges it occupies in the ORIGINAL source.
// The updater (lib/updater.ts) splices edits back into those ranges, so
// everything outside an edited range is preserved byte-for-byte.

export interface Range {
  start: number; // inclusive
  end: number; // exclusive
}

export interface SectionBlock {
  kind: "section" | "subsection" | "subsubsection";
  id: string;
  text: string;
  textRange: Range;
}

export interface ListItem {
  id: string;
  text: string;
  /** Editable portion of the item (after \item, before any nested environment). */
  textRange: Range;
  /** Whole item segment: from the backslash of \item to the start of the next item / body end. */
  fullRange: Range;
}

export interface ListBlock {
  kind: "list";
  id: string;
  env: "itemize" | "enumerate";
  /** Whole environment, \begin...\end inclusive. */
  envRange: Range;
  /** Content between \begin{...}(+args) and \end{...}. */
  bodyRange: Range;
  /** Indentation used for \item lines (for newly added items). */
  itemIndent: string;
  items: ListItem[];
}

export interface ParagraphBlock {
  kind: "paragraph";
  id: string;
  text: string;
  range: Range;
}

export interface CommandArg {
  id: string;
  text: string;
  range: Range;
  editable: boolean;
}

export interface CommandBlock {
  kind: "command";
  id: string;
  name: string;
  args: CommandArg[];
}

export type ServerBlock = SectionBlock | ListBlock | ParagraphBlock | CommandBlock;

export interface ParsedDocument {
  blocks: ServerBlock[];
}

// Environments whose contents we never try to parse or edit.
const OPAQUE_ENVS = new Set([
  "verbatim",
  "verbatim*",
  "lstlisting",
  "minted",
  "tabular",
  "tabular*",
  "tabularx",
  "longtable",
  "tikzpicture",
  "equation",
  "equation*",
  "align",
  "align*",
  "gather",
  "gather*",
  "math",
  "displaymath",
  "picture",
  "filecontents",
  "filecontents*",
  "thebibliography",
]);

// Commands that are pure layout/preamble plumbing: never exposed for editing.
const SKIP_COMMANDS = new Set([
  "documentclass", "usepackage", "RequirePackage", "input", "include", "includegraphics",
  "newcommand", "renewcommand", "providecommand", "newenvironment", "renewenvironment",
  "def", "let", "makeatletter", "makeatother",
  "vspace", "vspace*", "hspace", "hspace*", "vskip", "hskip",
  "smallskip", "medskip", "bigskip", "newpage", "clearpage", "pagebreak", "nopagebreak",
  "noindent", "indent", "centering", "raggedright", "raggedleft", "justifying",
  "hfill", "vfill", "setlength", "addtolength", "newlength", "settowidth",
  "setcounter", "addtocounter", "stepcounter",
  "label", "ref", "pageref", "pagestyle", "thispagestyle", "pagenumbering",
  "titleformat", "titlespacing", "titlerule", "definecolor", "colorlet", "hypersetup", "geometry",
  "setlist", "setlistdepth", "linespread", "selectfont", "fontsize",
  "normalsize", "small", "footnotesize", "scriptsize", "tiny",
  "large", "Large", "LARGE", "huge", "Huge",
  "bfseries", "itshape", "scshape", "ttfamily", "rmfamily", "sffamily", "upshape", "mdseries",
  "tableofcontents", "maketitle", "printbibliography", "bibliography", "bibliographystyle",
  "newcolumntype", "cline", "hline", "midrule", "toprule", "bottomrule",
  "par", "break", "linebreak", "newline", "rule", "hrule", "vrule",
  "phantomsection", "addcontentsline", "frenchspacing", "sloppy", "fussy",
  "ignorespaces", "relax", "columnbreak", "urlstyle", "graphicspath",
]);

// Commands that produce inline content: these do NOT break a paragraph and are
// handled by the client-side inline renderer.
const INLINE_COMMANDS = new Set([
  "textbf", "textit", "emph", "underline", "uline", "textsc", "texttt", "textsf", "textrm",
  "textmd", "textup", "textnormal", "textsuperscript", "textsubscript", "textcolor",
  "href", "url", "LaTeX", "TeX", "ldots", "dots", "textbullet", "textendash", "textemdash",
  "textbackslash", "textasciitilde", "textasciicircum", "textbar", "textless", "textgreater",
  "copyright", "texttrademark", "textregistered", "textquotedblleft", "textquotedblright",
  "quad", "qquad", "thinspace", "enspace", "mbox", "hbox", "textpipe", "cdotp", "cdot",
  "%", "&", "#", "$", "_", "{", "}", "~", "^", "\\", ",", ";", "!", " ", "@",
]);

function isInlineCommand(name: string): boolean {
  if (INLINE_COMMANDS.has(name)) return true;
  // FontAwesome-style icon commands (\faGithub, \faEnvelope, ...) are inline.
  if (/^fa[A-Z]/.test(name)) return true;
  return false;
}

const DIMENSION_RE = /^-?[\d.]+\s*(pt|em|ex|cm|mm|in|bp|sp|pc|px|fil{1,3})?$/;

/** Heuristic: does a command argument look like human-editable text? */
export function looksLikeText(s: string): boolean {
  const t = s.trim();
  if (!t) return false;
  if (t.length > 500) return false;
  if (DIMENSION_RE.test(t)) return false;
  if (!/[A-Za-z]/.test(t)) return false;
  // Pure command sequences like {\bfseries} or {\centering\large}
  if (/^(\\[a-zA-Z@]+\s*)+$/.test(t)) return false;
  // Contains structure we can't safely round-trip inside a single text field.
  if (t.includes("\\begin{") || t.includes("\\item")) return false;
  return true;
}

/** Read the command name starting at `i` (which must point at a backslash). */
function readCommand(src: string, i: number): { name: string; end: number } {
  let j = i + 1;
  if (j >= src.length) return { name: "", end: j };
  const c = src[j];
  if (/[a-zA-Z@]/.test(c)) {
    while (j < src.length && /[a-zA-Z@]/.test(src[j])) j++;
    // Starred variants
    let name = src.slice(i + 1, j);
    if (src[j] === "*") {
      name += "*";
      j++;
    }
    return { name, end: j };
  }
  // Single-character command like \% or \\
  return { name: c, end: j + 1 };
}

/** Given src[i] === "{", return index just past the matching "}", or -1. */
function matchGroup(src: string, i: number): number {
  let depth = 0;
  let j = i;
  while (j < src.length) {
    const c = src[j];
    if (c === "\\") {
      j += 2;
      continue;
    }
    if (c === "%") {
      // comment: skip to end of line
      while (j < src.length && src[j] !== "\n") j++;
      continue;
    }
    if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) return j + 1;
    }
    j++;
  }
  return -1;
}

/** Given src[i] === "[", return index just past the matching "]", or -1. */
function matchOptGroup(src: string, i: number): number {
  let j = i + 1;
  let depth = 1;
  while (j < src.length) {
    const c = src[j];
    if (c === "\\") {
      j += 2;
      continue;
    }
    if (c === "[") depth++;
    else if (c === "]") {
      depth--;
      if (depth === 0) return j + 1;
    }
    j++;
  }
  return -1;
}

/**
 * From `i` (just past \begin{name}), find the matching \end{name}.
 * Returns index of the backslash of \end and the index just past its closing brace.
 */
function matchEnvEnd(src: string, i: number, name: string): { endStart: number; afterEnd: number } | null {
  const beginTok = `\\begin{${name}}`;
  const endTok = `\\end{${name}}`;
  let depth = 1;
  let j = i;
  while (j < src.length) {
    const nextBegin = src.indexOf(beginTok, j);
    const nextEnd = src.indexOf(endTok, j);
    if (nextEnd === -1) return null;
    if (nextBegin !== -1 && nextBegin < nextEnd) {
      depth++;
      j = nextBegin + beginTok.length;
    } else {
      depth--;
      if (depth === 0) return { endStart: nextEnd, afterEnd: nextEnd + endTok.length };
      j = nextEnd + endTok.length;
    }
  }
  return null;
}

/** Consume a run of [..] and {..} argument groups following a command. */
function consumeArgGroups(src: string, i: number): { bracedArgs: Range[]; end: number } {
  const bracedArgs: Range[] = [];
  let j = i;
  for (;;) {
    // allow whitespace (but not blank lines) between command and its args
    let k = j;
    while (k < src.length && (src[k] === " " || src[k] === "\t")) k++;
    if (src[k] === "[") {
      const e = matchOptGroup(src, k);
      if (e === -1) break;
      j = e;
    } else if (src[k] === "{") {
      const e = matchGroup(src, k);
      if (e === -1) break;
      bracedArgs.push({ start: k + 1, end: e - 1 });
      j = e;
    } else {
      break;
    }
  }
  return { bracedArgs, end: j };
}

/** Is position `i` at the start of a line (only whitespace since the last newline)? */
function atLineStart(src: string, i: number): boolean {
  let j = i - 1;
  while (j >= 0 && (src[j] === " " || src[j] === "\t")) j--;
  return j < 0 || src[j] === "\n";
}

function lineStartIndex(src: string, i: number): number {
  let j = i;
  while (j > 0 && src[j - 1] !== "\n") j--;
  return j;
}

function trimRange(src: string, start: number, end: number): Range {
  let s = start;
  let e = end;
  while (s < e && /\s/.test(src[s])) s++;
  while (e > s && /\s/.test(src[e - 1])) e--;
  return { start: s, end: e };
}

export function parseLatex(source: string): ParsedDocument {
  let contentStart = 0;
  let contentEnd = source.length;
  const beginDoc = source.indexOf("\\begin{document}");
  if (beginDoc !== -1) {
    contentStart = beginDoc + "\\begin{document}".length;
    const endDoc = source.lastIndexOf("\\end{document}");
    if (endDoc > contentStart) contentEnd = endDoc;
  }

  const blocks: ServerBlock[] = [];
  let blockCounter = 0;
  let lastParagraphEnd = 0;
  const nextId = () => `b${blockCounter++}`;

  parseRegion(contentStart, contentEnd);
  return { blocks };

  function parseRegion(start: number, end: number): void {
    let i = start;
    while (i < end) {
      const c = source[i];

      if (/\s/.test(c)) {
        i++;
        continue;
      }

      if (c === "%") {
        // comment line / trailing comment: opaque
        while (i < end && source[i] !== "\n") i++;
        continue;
      }

      if (c === "\\") {
        const { name, end: nameEnd } = readCommand(source, i);

        // Sectioning commands
        if (name === "section" || name === "subsection" || name === "subsubsection" ||
            name === "section*" || name === "subsection*" || name === "subsubsection*") {
          let j = nameEnd;
          if (source[j] === "[") {
            const e = matchOptGroup(source, j);
            if (e !== -1) j = e;
          }
          if (source[j] === "{") {
            const close = matchGroup(source, j);
            if (close !== -1) {
              const textRange: Range = { start: j + 1, end: close - 1 };
              blocks.push({
                kind: name.replace("*", "") as SectionBlock["kind"],
                id: nextId(),
                text: source.slice(textRange.start, textRange.end),
                textRange,
              });
              i = close;
              continue;
            }
          }
          i = nameEnd;
          continue;
        }

        // Environments
        if (name === "begin") {
          if (source[nameEnd] !== "{") {
            i = nameEnd;
            continue;
          }
          const nameClose = matchGroup(source, nameEnd);
          if (nameClose === -1) {
            i = nameEnd;
            continue;
          }
          const envName = source.slice(nameEnd + 1, nameClose - 1);
          const envEnd = matchEnvEnd(source, nameClose, envName);
          if (!envEnd) {
            i = nameClose;
            continue;
          }

          if (envName === "itemize" || envName === "enumerate") {
            parseList(envName, i, nameClose, envEnd.endStart, envEnd.afterEnd);
            i = envEnd.afterEnd;
            continue;
          }

          if (OPAQUE_ENVS.has(envName)) {
            i = envEnd.afterEnd;
            continue;
          }

          // Unknown environment: expose its \begin arguments if they look like
          // text (e.g. \begin{rSection}{Experience}), then recurse into body.
          const { bracedArgs, end: argsEnd } = consumeArgGroups(source, nameClose);
          if (bracedArgs.length > 0) {
            const args: CommandArg[] = bracedArgs.map((r, k) => ({
              id: "",
              text: source.slice(r.start, r.end),
              range: r,
              editable: looksLikeText(source.slice(r.start, r.end)),
            }));
            if (args.some((a) => a.editable)) {
              const id = nextId();
              args.forEach((a, k) => (a.id = `${id}a${k}`));
              blocks.push({ kind: "command", id, name: envName, args });
            }
          }
          parseRegion(Math.min(argsEnd, envEnd.endStart), envEnd.endStart);
          i = envEnd.afterEnd;
          continue;
        }

        if (name === "end") {
          // Stray \end (shouldn't happen with balanced input): skip its group.
          const e = source[nameEnd] === "{" ? matchGroup(source, nameEnd) : nameEnd;
          i = e === -1 ? nameEnd : e;
          continue;
        }

        if (name === "[") {
          // Display math \[ ... \]: opaque
          const close = source.indexOf("\\]", nameEnd);
          i = close === -1 ? end : close + 2;
          continue;
        }

        if (name === "item") {
          // \item outside a recognized list (e.g. inside a custom list macro):
          // treat the rest of the line as opaque.
          while (i < end && source[i] !== "\n") i++;
          continue;
        }

        if (isInlineCommand(name)) {
          // Inline content starts a paragraph.
          parseParagraph(i, end);
          i = lastParagraphEnd;
          continue;
        }

        if (SKIP_COMMANDS.has(name)) {
          const { end: argsEnd } = consumeArgGroups(source, nameEnd);
          i = argsEnd;
          continue;
        }

        // Unknown command. If it has braced args that look like text, expose
        // them as editable fields (covers resume-template macros like
        // \resumeItem{...} or \name{...}). Otherwise skip it.
        {
          const { bracedArgs, end: argsEnd } = consumeArgGroups(source, nameEnd);
          if (bracedArgs.length > 0) {
            const args: CommandArg[] = bracedArgs.map((r) => ({
              id: "",
              text: source.slice(r.start, r.end),
              range: r,
              editable: looksLikeText(source.slice(r.start, r.end)),
            }));
            if (args.some((a) => a.editable)) {
              const id = nextId();
              args.forEach((a, k) => (a.id = `${id}a${k}`));
              blocks.push({ kind: "command", id, name, args });
            }
          }
          i = argsEnd === nameEnd ? nameEnd : argsEnd;
          continue;
        }
      }

      if (c === "$") {
        // Math: skip to closing $ / $$ (opaque; inline math inside a paragraph
        // is handled by parseParagraph instead).
        const dbl = source[i + 1] === "$";
        const closeTok = dbl ? "$$" : "$";
        const close = source.indexOf(closeTok, i + (dbl ? 2 : 1));
        if (!dbl) {
          // Single $: treat as paragraph content (inline math atom).
          parseParagraph(i, end);
          i = lastParagraphEnd;
          continue;
        }
        i = close === -1 ? end : close + closeTok.length;
        continue;
      }

      if (c === "{") {
        // Bare group at top level: treat contents as paragraph text.
        parseParagraph(i, end);
        i = lastParagraphEnd;
        continue;
      }

      // Plain text: paragraph.
      parseParagraph(i, end);
      i = lastParagraphEnd;
    }
  }

  /** Scan a paragraph starting at `start`; pushes a paragraph block. */
  function parseParagraph(start: number, regionEnd: number): void {
    let i = start;
    outer: while (i < regionEnd) {
      const c = source[i];

      if (c === "\n") {
        // Blank line ends the paragraph.
        let j = i + 1;
        while (j < regionEnd && (source[j] === " " || source[j] === "\t")) j++;
        if (j >= regionEnd || source[j] === "\n") break;
        i = j;
        continue;
      }

      if (c === "%") {
        if (atLineStart(source, i)) break;
        // Inline comment: include through end of line (client renders an atom).
        while (i < regionEnd && source[i] !== "\n") i++;
        continue;
      }

      if (c === "$") {
        if (source[i + 1] === "$") break;
        const close = source.indexOf("$", i + 1);
        if (close === -1 || close >= regionEnd) break;
        i = close + 1;
        continue;
      }

      if (c === "{") {
        const e = matchGroup(source, i);
        if (e === -1 || e > regionEnd) break;
        i = e;
        continue;
      }

      if (c === "}") break; // unbalanced: stop

      if (c === "\\") {
        const { name, end: nameEnd } = readCommand(source, i);
        if (
          name === "begin" || name === "end" || name === "item" || name === "[" ||
          name === "section" || name === "subsection" || name === "subsubsection" ||
          name === "section*" || name === "subsection*" || name === "subsubsection*"
        ) {
          break;
        }
        if (!isInlineCommand(name) && atLineStart(source, i)) break;
        if (isInlineCommand(name) || !atLineStart(source, i)) {
          // Stays in the paragraph. Skip the command and any argument groups
          // so braces inside them don't confuse the scan.
          const { end: argsEnd } = consumeArgGroups(source, nameEnd);
          i = argsEnd;
          continue;
        }
        break;
      }

      i++;
    }

    const range = trimRange(source, start, Math.min(i, regionEnd));
    lastParagraphEnd = Math.max(i, start + 1);
    if (range.end > range.start) {
      blocks.push({
        kind: "paragraph",
        id: nextId(),
        text: source.slice(range.start, range.end),
        range,
      });
    }
  }

  function parseList(
    env: "itemize" | "enumerate",
    envStart: number,
    afterBeginBrace: number,
    endStart: number,
    afterEnd: number,
  ): void {
    // Skip optional [..] args after \begin{itemize}
    let bodyStart = afterBeginBrace;
    {
      let k = bodyStart;
      while (k < endStart && (source[k] === " " || source[k] === "\t")) k++;
      if (source[k] === "[") {
        const e = matchOptGroup(source, k);
        if (e !== -1 && e <= endStart) bodyStart = e;
      }
    }

    const id = nextId();
    const items: ListItem[] = [];

    // Find top-level \item tokens within the body (depth 0 relative to nested envs).
    const itemStarts: number[] = [];
    let j = bodyStart;
    let depth = 0;
    while (j < endStart) {
      const c = source[j];
      if (c === "\\") {
        const { name, end: nameEnd } = readCommand(source, j);
        if (name === "begin") {
          depth++;
          j = nameEnd;
          continue;
        }
        if (name === "end") {
          depth--;
          j = nameEnd;
          continue;
        }
        if (name === "item" && depth === 0) {
          itemStarts.push(j);
          j = nameEnd;
          continue;
        }
        j = nameEnd;
        continue;
      }
      if (c === "%") {
        while (j < endStart && source[j] !== "\n") j++;
        continue;
      }
      j++;
    }

    let itemIndent = "    ";
    if (itemStarts.length > 0) {
      const ls = lineStartIndex(source, itemStarts[0]);
      const indent = source.slice(ls, itemStarts[0]);
      if (/^[ \t]*$/.test(indent)) itemIndent = indent;
    }

    for (let k = 0; k < itemStarts.length; k++) {
      const tokStart = itemStarts[k];
      const fullEnd = k + 1 < itemStarts.length ? itemStarts[k + 1] : endStart;

      // Content starts after \item and an optional [..] label.
      let cStart = tokStart + "\\item".length;
      while (cStart < fullEnd && (source[cStart] === " " || source[cStart] === "\t")) cStart++;
      if (source[cStart] === "[") {
        const e = matchOptGroup(source, cStart);
        if (e !== -1 && e <= fullEnd) cStart = e;
      }

      // Editable text ends at the first nested environment (nested content is
      // preserved verbatim as a hidden suffix of the item).
      let cEnd = fullEnd;
      const nested = source.indexOf("\\begin{", cStart);
      if (nested !== -1 && nested < fullEnd) cEnd = nested;

      const textRange = trimRange(source, cStart, cEnd);
      items.push({
        id: `${id}i${k}`,
        text: source.slice(textRange.start, textRange.end),
        textRange,
        fullRange: { start: tokStart, end: fullEnd },
      });
    }

    blocks.push({
      kind: "list",
      id,
      env,
      envRange: { start: envStart, end: afterEnd },
      bodyRange: { start: bodyStart, end: endStart },
      itemIndent,
      items,
    });
  }
}

/** Client-facing view of the document (no source offsets). */
export interface ClientItem { id: string; text: string }
export type ClientBlock =
  | { kind: "section" | "subsection" | "subsubsection"; id: string; text: string }
  | { kind: "list"; id: string; env: "itemize" | "enumerate"; items: ClientItem[] }
  | { kind: "paragraph"; id: string; text: string }
  | { kind: "command"; id: string; name: string; args: { id: string; text: string; editable: boolean }[] };

export function toClientBlocks(parsed: ParsedDocument): ClientBlock[] {
  return parsed.blocks.map((b): ClientBlock => {
    switch (b.kind) {
      case "section":
      case "subsection":
      case "subsubsection":
        return { kind: b.kind, id: b.id, text: b.text };
      case "list":
        return {
          kind: "list",
          id: b.id,
          env: b.env,
          items: b.items.map((it) => ({ id: it.id, text: it.text })),
        };
      case "paragraph":
        return { kind: "paragraph", id: b.id, text: b.text };
      case "command":
        return {
          kind: "command",
          id: b.id,
          name: b.name,
          args: b.args.map((a) => ({ id: a.id, text: a.text, editable: a.editable })),
        };
    }
  });
}
