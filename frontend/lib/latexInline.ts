// Client-side inline LaTeX <-> HTML conversion for contentEditable blocks.
//
// latexToHtml renders a block's LaTeX text as editable rich text:
//   - \textbf/\textit/\emph/\underline become <b>/<i>/<u>
//   - escaped characters (\%, \&, ...) become plain characters
//   - anything we can't safely round-trip (custom macros, math, \href, ...)
//     becomes a non-editable "atom" chip that stores its raw LaTeX in
//     data-latex and is emitted back verbatim on save.
//
// domToLatex walks the edited DOM and serializes it back to LaTeX,
// re-escaping any plain text the user typed.

const SYMBOLS: Record<string, string> = {
  textbullet: "•",
  ldots: "…",
  dots: "…",
  textendash: "–",
  textemdash: "—",
  textbackslash: "\\",
  textasciitilde: "~",
  textasciicircum: "^",
  textbar: "|",
  textless: "<",
  textgreater: ">",
  copyright: "©",
  texttrademark: "™",
  textregistered: "®",
  textquotedblleft: "“",
  textquotedblright: "”",
  LaTeX: "LaTeX",
  TeX: "TeX",
  quad: " ",
  qquad: "  ",
  thinspace: " ",
  enspace: " ",
};

// Formatting commands rendered as real rich-text tags.
const TAG_COMMANDS: Record<string, string> = {
  textbf: "b",
  textit: "i",
  emph: "i",
  underline: "u",
  uline: "u",
};

// Formatting commands rendered as styled spans (round-tripped via data-cmd).
const SPAN_COMMANDS: Record<string, string> = {
  textsc: "font-variant: small-caps;",
  texttt: "font-family: ui-monospace, monospace; font-size: 0.9em;",
  textsf: "",
  textrm: "",
  textnormal: "",
  textup: "",
  textmd: "",
};

const ESCAPABLE = new Set(["%", "&", "#", "$", "_", "{", "}", " "]);

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function atom(raw: string, display: string, extraClass = ""): string {
  const cls = `latex-atom${extraClass ? ` ${extraClass}` : ""}`;
  return `<span class="${cls}" contenteditable="false" data-latex="${escapeHtml(raw)}" title="${escapeHtml(raw)}">${escapeHtml(display)}</span>`;
}

function matchGroup(src: string, i: number): number {
  let depth = 0;
  let j = i;
  while (j < src.length) {
    const c = src[j];
    if (c === "\\") {
      j += 2;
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

function readCommandName(src: string, i: number): { name: string; end: number } {
  let j = i + 1;
  if (j >= src.length) return { name: "", end: j };
  if (/[a-zA-Z@]/.test(src[j])) {
    while (j < src.length && /[a-zA-Z@]/.test(src[j])) j++;
    let name = src.slice(i + 1, j);
    if (src[j] === "*") {
      name += "*";
      j++;
    }
    return { name, end: j };
  }
  return { name: src[j], end: j + 1 };
}

/** Collect [..] and {..} groups after a command; returns end and braced arg ranges. */
function collectArgs(src: string, i: number): { end: number; braced: [number, number][] } {
  const braced: [number, number][] = [];
  let j = i;
  for (;;) {
    if (src[j] === "[") {
      const e = matchOptGroup(src, j);
      if (e === -1) break;
      j = e;
    } else if (src[j] === "{") {
      const e = matchGroup(src, j);
      if (e === -1) break;
      braced.push([j + 1, e - 1]);
      j = e;
    } else {
      break;
    }
  }
  return { end: j, braced };
}

/** Crude plain-text preview of a LaTeX fragment (for atom labels). */
function plainPreview(latex: string): string {
  let s = latex;
  s = s.replace(/\\[a-zA-Z@]+\*?\s*/g, "");
  s = s.replace(/[{}[\]]/g, "");
  s = s.replace(/\\([%&#$_{}])/g, "$1");
  s = s.trim();
  return s.length > 40 ? s.slice(0, 37) + "…" : s;
}

export function latexToHtml(src: string): string {
  let out = "";
  let i = 0;
  const n = src.length;

  while (i < n) {
    const c = src[i];

    if (c === "\\") {
      const { name, end } = readCommandName(src, i);

      // Line break \\ (with optional [spacing])
      if (name === "\\") {
        if (src[end] === "[") {
          const e = matchOptGroup(src, end);
          if (e !== -1) {
            out += `<span class="latex-atom latex-atom-symbol" contenteditable="false" data-latex="${escapeHtml(src.slice(i, e))}"><br></span>`;
            i = e;
            continue;
          }
        }
        out += "<br>";
        i = end;
        continue;
      }

      // Escaped character: \% \& \# \$ \_ \{ \} "\ "
      if (name.length === 1 && ESCAPABLE.has(name)) {
        out += escapeHtml(name);
        i = end;
        continue;
      }
      // Spacing/punctuation commands like \, \; \! and accent commands we
      // don't render: keep as atoms.
      if (name.length === 1 && !/[a-zA-Z]/.test(name)) {
        out += atom(src.slice(i, end), name, "latex-atom-symbol");
        i = end;
        continue;
      }

      // Rich-text formatting with a single argument
      if (TAG_COMMANDS[name] && src[end] === "{") {
        const close = matchGroup(src, end);
        if (close !== -1) {
          const tag = TAG_COMMANDS[name];
          out += `<${tag} data-cmd-name="${name}">${latexToHtml(src.slice(end + 1, close - 1))}</${tag}>`;
          i = close;
          continue;
        }
      }

      if (SPAN_COMMANDS[name] !== undefined && src[end] === "{") {
        const close = matchGroup(src, end);
        if (close !== -1) {
          out += `<span data-cmd="${name}" style="${SPAN_COMMANDS[name]}">${latexToHtml(src.slice(end + 1, close - 1))}</span>`;
          i = close;
          continue;
        }
      }

      // Known symbol commands (optionally followed by an empty group {})
      if (SYMBOLS[name] !== undefined) {
        let j = end;
        if (src[j] === "{" && src[j + 1] === "}") j += 2;
        out += atom(src.slice(i, j), SYMBOLS[name], "latex-atom-symbol");
        i = j;
        continue;
      }

      // Anything else (custom macros, \href, \url, \textcolor, ...): atom
      // covering the command and all of its arguments, preserved verbatim.
      {
        const { end: argsEnd, braced } = collectArgs(src, end);
        const raw = src.slice(i, argsEnd);
        let display = "";
        for (let k = braced.length - 1; k >= 0; k--) {
          const preview = plainPreview(src.slice(braced[k][0], braced[k][1]));
          if (preview) {
            display = preview;
            break;
          }
        }
        const isMathy = false;
        out += atom(raw, display || `⟨${name}⟩`, isMathy ? "latex-atom-math" : "");
        i = argsEnd;
        continue;
      }
    }

    if (c === "$") {
      const close = src.indexOf("$", i + 1);
      if (close !== -1) {
        out += atom(src.slice(i, close + 1), src.slice(i + 1, close), "latex-atom-math");
        i = close + 1;
        continue;
      }
      out += escapeHtml(c);
      i++;
      continue;
    }

    if (c === "%") {
      // Inline comment through end of line — preserved verbatim, shown as a chip.
      let j = i;
      while (j < n && src[j] !== "\n") j++;
      const includesNewline = j < n;
      out += atom(src.slice(i, includesNewline ? j + 1 : j), "%", "");
      i = includesNewline ? j + 1 : j;
      continue;
    }

    if (c === "{") {
      const close = matchGroup(src, i);
      if (close !== -1) {
        out += `<span data-group="1">${latexToHtml(src.slice(i + 1, close - 1))}</span>`;
        i = close;
        continue;
      }
      i++;
      continue;
    }

    if (c === "}") {
      i++;
      continue;
    }

    if (c === "~") {
      out += "\u00A0"; // non-breaking space
      i++;
      continue;
    }

    if (c === "\n") {
      // In LaTeX a single newline is just a space.
      out += " ";
      i++;
      // collapse following indentation
      while (i < n && (src[i] === " " || src[i] === "\t")) i++;
      continue;
    }

    if (c === "-") {
      if (src.slice(i, i + 3) === "---") {
        out += "—";
        i += 3;
        continue;
      }
      if (src.slice(i, i + 2) === "--") {
        out += "–";
        i += 2;
        continue;
      }
      out += "-";
      i++;
      continue;
    }

    if (c === "`") {
      if (src[i + 1] === "`") {
        out += "“";
        i += 2;
        continue;
      }
      out += "‘";
      i++;
      continue;
    }
    if (c === "'") {
      if (src[i + 1] === "'") {
        out += "”";
        i += 2;
        continue;
      }
      out += "’";
      i++;
      continue;
    }

    out += escapeHtml(c);
    i++;
  }

  return out;
}

function escapeLatexText(s: string): string {
  let out = "";
  for (const ch of s) {
    switch (ch) {
      case "\\":
        out += "\\textbackslash{}";
        break;
      case "%":
      case "&":
      case "#":
      case "$":
      case "_":
      case "{":
      case "}":
        out += "\\" + ch;
        break;
      case "~":
        out += "\\textasciitilde{}";
        break;
      case "^":
        out += "\\textasciicircum{}";
        break;
      case "\u00A0": // non-breaking space
        out += "~";
        break;
      case "—":
        out += "---";
        break;
      case "–":
        out += "--";
        break;
      case "“":
        out += "``";
        break;
      case "”":
        out += "''";
        break;
      case "‘":
        out += "`";
        break;
      case "’":
        out += "'";
        break;
      case "\n":
        out += " ";
        break;
      default:
        out += ch;
    }
  }
  return out;
}

export function domToLatex(root: Node): string {
  let out = "";
  let firstLine = true;

  const walk = (node: Node, topLevel: boolean): void => {
    node.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        out += escapeLatexText(child.textContent ?? "");
        return;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) return;
      const el = child as HTMLElement;

      if (el.dataset.latex !== undefined) {
        out += el.dataset.latex;
        return;
      }

      const tag = el.tagName;
      if (tag === "BR") {
        out += "\\\\\n";
        return;
      }

      const serializeChildren = (): string => {
        const saved = out;
        out = "";
        walk(el, false);
        const inner = out;
        out = saved;
        return inner;
      };

      if (tag === "B" || tag === "STRONG") {
        const name = el.dataset.cmdName ?? "textbf";
        out += `\\${name}{${serializeChildren()}}`;
        return;
      }
      if (tag === "I" || tag === "EM") {
        const name = el.dataset.cmdName ?? "textit";
        out += `\\${name}{${serializeChildren()}}`;
        return;
      }
      if (tag === "U") {
        const name = el.dataset.cmdName ?? "underline";
        out += `\\${name}{${serializeChildren()}}`;
        return;
      }
      if (el.dataset.cmd) {
        out += `\\${el.dataset.cmd}{${serializeChildren()}}`;
        return;
      }
      if (el.dataset.group) {
        out += `{${serializeChildren()}}`;
        return;
      }
      if (tag === "DIV" || tag === "P") {
        // contentEditable renders each visual line as a div.
        if (topLevel) {
          if (!firstLine) out += "\\\\\n";
          firstLine = false;
        }
        walk(el, false);
        return;
      }
      // Unknown wrapper (span from paste cleanup etc.): serialize children.
      walk(el, false);
    });
  };

  walk(root, true);
  return out.trim();
}
