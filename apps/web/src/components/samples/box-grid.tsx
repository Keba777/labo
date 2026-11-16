'use client';
import { useMemo, useState } from 'react';
import { DndContext, DragOverlay, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from '@dnd-kit/core';
import { motion } from 'motion/react';
import { cn } from '@/lib/utils';
import { Tip } from '@/components/ui/overlay';

export interface GridSample {
  _id: string;
  code: string;
  name?: string;
  type: string;
  status: string;
  row: number;
  col: number;
  volume?: number;
  unit?: string;
}

/** Stable, muted cap colours per sample type — like real coloured tube caps. */
const CAP = ['#2a5db0', '#2f7d5b', '#a8690f', '#8b3fa3', '#b42318', '#0f7c86', '#6b6a65', '#c2410c'];
export function capColor(type: string, types: string[]) {
  const i = types.indexOf(type);
  return CAP[(i < 0 ? 0 : i) % CAP.length];
}

const ROWS = 'ABCDEFGHIJKL';

/**
 * Freezer-box grid. Tubes are draggable into empty cells; the server enforces
 * one-tube-per-cell with a unique index, so the UI is optimistic but safe.
 */
export function BoxGrid({
  rows,
  cols,
  samples,
  types,
  highlight,
  selected,
  onSelect,
  onMove,
  editable = false,
  size = 'md',
}: {
  rows: number;
  cols: number;
  samples: GridSample[];
  types: string[];
  highlight?: string;
  selected?: string | null;
  onSelect?: (s: GridSample | null, cell: { row: number; col: number }) => void;
  onMove?: (s: GridSample, row: number, col: number) => void;
  editable?: boolean;
  size?: 'sm' | 'md';
}) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));
  const [dragging, setDragging] = useState<GridSample | null>(null);
  const byCell = useMemo(() => new Map(samples.map((s) => [`${s.row}:${s.col}`, s])), [samples]);
  const cell = size === 'sm' ? 22 : 40;

  const onEnd = (e: DragEndEvent) => {
    setDragging(null);
    const s = e.active.data.current?.sample as GridSample | undefined;
    const over = e.over?.data.current as { row: number; col: number } | undefined;
    if (!s || !over) return;
    if (over.row === s.row && over.col === s.col) return;
    if (byCell.has(`${over.row}:${over.col}`)) return;
    onMove?.(s, over.row, over.col);
  };

  const grid = (
    <div className="inline-block rounded-lg border border-line-2 bg-[color-mix(in_oklab,var(--surface-2)_60%,var(--surface))] p-3">
      <div className="grid" style={{ gridTemplateColumns: `18px repeat(${cols}, ${cell}px)`, gap: size === 'sm' ? 3 : 6 }}>
        <span />
        {Array.from({ length: cols }).map((_, c) => (
          <span key={c} className="text-center font-mono text-[10px] text-faint">
            {c + 1}
          </span>
        ))}
        {Array.from({ length: rows }).map((_, r) => (
          <Row key={r} r={r}>
            <span className="grid place-items-center font-mono text-[10px] text-faint">{ROWS[r]}</span>
            {Array.from({ length: cols }).map((_, c) => {
              const s = byCell.get(`${r}:${c}`);
              return (
                <Cell key={c} row={r} col={c} size={cell} disabled={!editable} occupied={!!s} onClick={() => onSelect?.(s ?? null, { row: r, col: c })} selected={!s && selected === `${r}:${c}`}>
                  {s && <Tube s={s} color={capColor(s.type, types)} editable={editable} highlight={highlight === s._id} selected={selected === s._id} size={cell} hidden={dragging?._id === s._id} />}
                </Cell>
              );
            })}
          </Row>
        ))}
      </div>
    </div>
  );

  if (!editable) return grid;
  return (
    <DndContext sensors={sensors} onDragStart={(e: DragStartEvent) => setDragging((e.active.data.current?.sample as GridSample) ?? null)} onDragEnd={onEnd} onDragCancel={() => setDragging(null)}>
      {grid}
      <DragOverlay dropAnimation={{ duration: 180, easing: 'cubic-bezier(0.16,1,0.3,1)' }}>
        {dragging && <TubeFace color={capColor(dragging.type, types)} size={cell} lifted />}
      </DragOverlay>
    </DndContext>
  );
}

const Row = ({ children }: { r: number; children: React.ReactNode }) => <>{children}</>;

function Cell({ row, col, size, children, disabled, occupied, onClick, selected }: { row: number; col: number; size: number; children?: React.ReactNode; disabled: boolean; occupied: boolean; onClick: () => void; selected?: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: `cell-${row}-${col}`, data: { row, col }, disabled: disabled || occupied });
  return (
    <div
      ref={setNodeRef}
      data-cell
      onClick={onClick}
      className={cn(
        'relative grid place-items-center rounded-full transition-colors',
        !occupied && 'border border-dashed border-line-2 bg-surface hover:border-faint',
        isOver && 'border-solid border-accent bg-accent-soft',
        selected && 'border-solid border-ink',
        'cursor-pointer',
      )}
      style={{ width: size, height: size }}
      title={`${ROWS[row]}${col + 1}`}
    >
      {children}
    </div>
  );
}

function Tube({ s, color, editable, highlight, selected, size, hidden }: { s: GridSample; color: string; editable: boolean; highlight?: boolean; selected?: boolean; size: number; hidden?: boolean }) {
  const { setNodeRef, listeners, attributes } = useDraggable({ id: s._id, data: { sample: s }, disabled: !editable });
  return (
    <Tip content={<span><span className="font-mono">{s.code}</span> · {ROWS[s.row]}{s.col + 1}<span className="block opacity-80">{s.type}{s.name ? ` — ${s.name}` : ''}</span></span>}>
      <motion.div
        ref={setNodeRef}
        {...listeners}
        {...attributes}
        layout
        className={cn('outline-none', editable && 'cursor-grab active:cursor-grabbing', hidden && 'opacity-20')}
        initial={false}
        animate={highlight ? { scale: [1, 1.18, 1] } : { scale: 1 }}
        transition={highlight ? { duration: 1.2, repeat: Infinity, repeatDelay: 0.6 } : { type: 'spring', stiffness: 500, damping: 30 }}
      >
        <TubeFace color={color} size={size} ring={highlight || selected} status={s.status} />
      </motion.div>
    </Tip>
  );
}

/** Top-down view of a cryovial: coloured cap, darker rim, a small specular dot. */
function TubeFace({ color, size, ring, lifted, status }: { color: string; size: number; ring?: boolean; lifted?: boolean; status?: string }) {
  const d = size - 4;
  return (
    <span
      className={cn('relative block rounded-full', ring && 'outline outline-2 outline-offset-2 outline-accent', lifted && 'shadow-[0_10px_24px_-6px_rgba(0,0,0,0.45)]')}
      style={{ width: d, height: d, background: `radial-gradient(circle at 50% 50%, ${color} 0 52%, color-mix(in oklab, ${color} 70%, black) 54% 100%)` }}
    >
      <span className="absolute rounded-full bg-white/45" style={{ width: d * 0.16, height: d * 0.16, left: d * 0.28, top: d * 0.24 }} />
      {status === 'in_use' && <span className="absolute -right-0.5 -top-0.5 size-2 rounded-full border border-surface bg-accent" />}
    </span>
  );
}

export function CapLegend({ types }: { types: string[] }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[12px] text-ink-2">
      {types.map((t) => (
        <span key={t} className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full" style={{ background: capColor(t, types) }} />
          {t}
        </span>
      ))}
    </div>
  );
}
