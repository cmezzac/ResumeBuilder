"use client";

// Editable bullet list: click to edit, drag ⋮⋮ to reorder, × to delete,
// "+ Add bullet" (or Enter) to append.

import { useRef, useState } from "react";
import InlineEditable from "./InlineEditable";
import type { ClientItem } from "@/lib/types";

interface Props {
  items: ClientItem[];
  ordered: boolean;
  /** Index of an item that should grab focus (freshly added), or null. */
  focusIndex: number | null;
  onEditItem: (index: number, text: string) => void;
  onAddItem: (afterIndex: number | null) => void;
  onDeleteItem: (index: number) => void;
  onReorder: (from: number, to: number) => void;
}

export default function BulletList({
  items,
  ordered,
  focusIndex,
  onEditItem,
  onAddItem,
  onDeleteItem,
  onReorder,
}: Props) {
  const dragFrom = useRef<number | null>(null);
  const [dropTarget, setDropTarget] = useState<number | null>(null);

  return (
    <div>
      <ul className="space-y-0.5">
        {items.map((item, idx) => (
          <li
            key={item.id || `new-${idx}`}
            className={`group relative flex items-start gap-1 rounded-md px-1 py-0.5 transition-colors hover:bg-neutral-100 ${
              dropTarget === idx ? "border-t-2 border-blue-400" : "border-t-2 border-transparent"
            }`}
            onDragOver={(e) => {
              e.preventDefault();
              if (dragFrom.current !== null && dragFrom.current !== idx) setDropTarget(idx);
            }}
            onDragLeave={() => setDropTarget((t) => (t === idx ? null : t))}
            onDrop={(e) => {
              e.preventDefault();
              const from = dragFrom.current;
              dragFrom.current = null;
              setDropTarget(null);
              if (from !== null && from !== idx) onReorder(from, idx);
            }}
          >
            <span
              draggable
              onDragStart={(e) => {
                dragFrom.current = idx;
                e.dataTransfer.effectAllowed = "move";
              }}
              onDragEnd={() => {
                dragFrom.current = null;
                setDropTarget(null);
              }}
              title="Drag to reorder"
              className="mt-1 shrink-0 cursor-grab select-none text-neutral-300 opacity-0 transition-opacity group-hover:opacity-100 active:cursor-grabbing"
            >
              ⋮⋮
            </span>
            <span className="mt-0.5 shrink-0 select-none text-neutral-500">
              {ordered ? `${idx + 1}.` : "•"}
            </span>
            <InlineEditable
              value={item.text}
              placeholder="Empty bullet"
              className="min-h-6 flex-1 py-0.5 text-[15px] leading-relaxed"
              autoFocus={focusIndex === idx}
              onCommit={(latex) => onEditItem(idx, latex)}
              onEnter={() => onAddItem(idx)}
              onEmptyBackspace={() => onDeleteItem(idx)}
            />
            <button
              type="button"
              title="Delete bullet"
              onClick={() => onDeleteItem(idx)}
              className="mt-0.5 shrink-0 rounded px-1.5 text-neutral-300 opacity-0 transition-opacity hover:bg-neutral-200 hover:text-red-500 group-hover:opacity-100"
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => onAddItem(null)}
        className="mt-1 ml-6 rounded-md px-2 py-1 text-sm text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-600"
      >
        + Add bullet
      </button>
    </div>
  );
}
