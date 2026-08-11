"use client";

// Renders the document's editable blocks in order.

import InlineEditable from "./InlineEditable";
import BulletList from "./BulletList";
import type { ClientBlock } from "@/lib/types";

interface ListHandlers {
  editItem: (blockId: string, index: number, text: string) => void;
  addItem: (blockId: string, afterIndex: number | null) => void;
  deleteItem: (blockId: string, index: number) => void;
  reorder: (blockId: string, from: number, to: number) => void;
}

interface Props {
  blocks: ClientBlock[];
  focusTarget: { listId: string; index: number } | null;
  onEditText: (blockId: string, text: string) => void;
  onEditArg: (blockId: string, argId: string, text: string) => void;
  listHandlers: ListHandlers;
}

const HEADING_STYLES: Record<string, string> = {
  section: "text-2xl font-bold tracking-tight text-neutral-900 mt-8 first:mt-0",
  subsection: "text-lg font-semibold text-neutral-800 mt-5",
  subsubsection: "text-base font-semibold text-neutral-700 mt-4",
};

export default function Editor({
  blocks,
  focusTarget,
  onEditText,
  onEditArg,
  listHandlers,
}: Props) {
  if (blocks.length === 0) {
    return (
      <p className="text-sm text-neutral-400">
        No editable content was found in this document.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {blocks.map((block) => {
        switch (block.kind) {
          case "section":
          case "subsection":
          case "subsubsection":
            return (
              <InlineEditable
                key={block.id}
                value={block.text}
                placeholder="Heading"
                className={`rounded-md px-1 py-0.5 transition-colors hover:bg-neutral-100 ${HEADING_STYLES[block.kind]}`}
                onCommit={(latex) => onEditText(block.id, latex)}
              />
            );

          case "paragraph":
            return (
              <InlineEditable
                key={block.id}
                value={block.text}
                multiline
                placeholder="Empty paragraph"
                className="rounded-md px-1 py-0.5 text-[15px] leading-relaxed text-neutral-800 transition-colors hover:bg-neutral-100"
                onCommit={(latex) => onEditText(block.id, latex)}
              />
            );

          case "list":
            return (
              <BulletList
                key={block.id}
                items={block.items}
                ordered={block.env === "enumerate"}
                focusIndex={focusTarget?.listId === block.id ? focusTarget.index : null}
                onEditItem={(idx, text) => listHandlers.editItem(block.id, idx, text)}
                onAddItem={(after) => listHandlers.addItem(block.id, after)}
                onDeleteItem={(idx) => listHandlers.deleteItem(block.id, idx)}
                onReorder={(from, to) => listHandlers.reorder(block.id, from, to)}
              />
            );

          case "command": {
            const editable = block.args.filter((a) => a.editable);
            if (editable.length === 0) return null;
            return (
              <div key={block.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                {editable.map((arg, k) => (
                  <InlineEditable
                    key={arg.id}
                    value={arg.text}
                    placeholder="…"
                    className={`rounded-md px-1 py-0.5 transition-colors hover:bg-neutral-100 ${
                      k === 0
                        ? "text-[15px] font-medium text-neutral-900"
                        : "text-[15px] text-neutral-600"
                    }`}
                    onCommit={(latex) => onEditArg(block.id, arg.id, latex)}
                  />
                ))}
              </div>
            );
          }
        }
      })}
    </div>
  );
}
