import type { BlockUpdate, DocumentState } from "./types";

async function toError(res: Response): Promise<Error> {
  try {
    const data = await res.json();
    return new Error(data.error ?? `Request failed (${res.status})`);
  } catch {
    return new Error(`Request failed (${res.status})`);
  }
}

export async function uploadDocument(fileName: string, content: string): Promise<DocumentState> {
  const res = await fetch("/api/documents", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fileName, content }),
  });
  if (!res.ok) throw await toError(res);
  return res.json();
}

export async function fetchDocument(id: string): Promise<DocumentState> {
  const res = await fetch(`/api/documents/${id}`);
  if (!res.ok) throw await toError(res);
  return res.json();
}

export async function saveUpdates(id: string, updates: BlockUpdate[]): Promise<DocumentState> {
  const res = await fetch(`/api/documents/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ updates }),
  });
  if (!res.ok) throw await toError(res);
  return res.json();
}
