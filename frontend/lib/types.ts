// Mirrors the backend's client-facing document structure.

export interface ClientItem {
  id: string;
  text: string;
}

export type ClientBlock =
  | { kind: "section" | "subsection" | "subsubsection"; id: string; text: string }
  | { kind: "list"; id: string; env: "itemize" | "enumerate"; items: ClientItem[] }
  | { kind: "paragraph"; id: string; text: string }
  | {
      kind: "command";
      id: string;
      name: string;
      args: { id: string; text: string; editable: boolean }[];
    };

export interface DocumentState {
  documentId: string;
  fileName: string;
  blocks: ClientBlock[];
}

export interface ItemUpdate {
  id?: string;
  text: string;
}

export interface BlockUpdate {
  id: string;
  text?: string;
  items?: ItemUpdate[];
  args?: { id: string; text: string }[];
}

export interface CompileError {
  error: string;
  errors?: string[];
  log?: string;
}
