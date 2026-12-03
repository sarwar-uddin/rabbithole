import type { Card } from '@rabbithole/core';
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type NodeChangeset,
} from '@xyflow/react';
import { useReducedMotion } from 'motion/react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useGame } from '../../game/store.ts';
import { usePhone } from '../common/hooks.ts';
import { CardNode, type CardNodeType } from './CardNode.tsx';
import { useBoardFocus } from './focus.ts';
import { layoutCards, type XY } from './layout.ts';
import { StringEdge, type StringEdgeType } from './StringEdge.tsx';

const nodeTypes = { card: CardNode };
const edgeTypes = { string: StringEdge };
const EMPTY: Card[] = [];

function syncNodes(
  prev: CardNodeType[],
  cards: readonly Card[],
  positions: Map<string, XY>,
  initial: ReadonlySet<string>,
): CardNodeType[] {
  const old = new Map(prev.map((n) => [n.id, n]));
  return cards.map((c) => {
    const o = old.get(c.id);
    const position = positions.get(c.id) ?? { x: 0, y: 0 };
    const fresh = !initial.has(c.id);
    if (o && o.position.x === position.x && o.position.y === position.y && o.data.fresh === fresh) return o;
    return {
      ...o,
      id: c.id,
      type: 'card' as const,
      position: o?.dragging ? o.position : position,
      data: { cardId: c.id, fresh },
      ariaLabel: c.title,
    };
  });
}

export function Board() {
  return (
    <ReactFlowProvider>
      <BoardInner />
    </ReactFlowProvider>
  );
}

function BoardInner() {
  const cards = useGame((s) => s.state?.cards ?? EMPTY);
  const phase = useGame((s) => s.state?.phase);
  const moveCard = useGame((s) => s.moveCard);
  const phone = usePhone();
  const reduced = useReducedMotion();
  const rf = useReactFlow<CardNodeType, StringEdgeType>();

  // Cards present at first render don't animate in; later ones do.
  const [initial] = useState(() => new Set(cards.map((c) => c.id)));

  const positions = useMemo(() => layoutCards(cards), [cards]);

  // Persist auto-placed positions so later layout never moves them.
  useEffect(() => {
    if (phase === 'revealed') return;
    for (const c of cards) {
      if (c.pos) continue;
      const p = positions.get(c.id);
      if (p) moveCard(c.id, p);
    }
  }, [cards, positions, phase, moveCard]);

  // Keep React Flow's node objects (measurements, drag state); re-sync when the cards change.
  const [nodes, setNodes] = useState<CardNodeType[]>(() => syncNodes([], cards, positions, initial));
  const [synced, setSynced] = useState(positions);
  if (synced !== positions) {
    setSynced(positions);
    setNodes((prev) => syncNodes(prev, cards, positions, initial));
  }

  const edges = useMemo<StringEdgeType[]>(
    () =>
      cards
        .filter((c) => c.parentId)
        .map((c) => ({
          id: `s-${c.parentId}-${c.id}`,
          source: c.parentId!,
          target: c.id,
          sourceHandle: 'out',
          targetHandle: 'in',
          type: 'string' as const,
          data: { fresh: !initial.has(c.id) },
          focusable: false,
          selectable: false,
        })),
    [cards, initial],
  );

  const duration = reduced ? 0 : 650;

  // Fly to some nodes once React Flow has measured them (new cards need a frame or two).
  const flyTo = useCallback(
    (ids: string[], opts: { padding: number; maxZoom: number }) => {
      let tries = 0;
      let raf = 0;
      const go = () => {
        const ready = ids.every((id) => rf.getInternalNode(id)?.measured.width);
        if (!ready && tries++ < 30) {
          raf = requestAnimationFrame(go);
          return;
        }
        void rf.fitView({ nodes: ids.map((id) => ({ id })), duration, ...opts });
      };
      raf = requestAnimationFrame(go);
      return () => cancelAnimationFrame(raf);
    },
    [rf, duration],
  );

  // Fly to a new card (and its parent).
  const [seen, setSeen] = useState(cards.length);
  const [flyNew, setFlyNew] = useState<string[] | null>(null);
  if (cards.length !== seen) {
    setSeen(cards.length);
    const card = cards.at(-1);
    if (cards.length > seen && card) setFlyNew(card.parentId ? [card.id, card.parentId] : [card.id]);
  }
  useEffect(() => {
    if (flyNew) return flyTo(flyNew, { padding: 0.25, maxZoom: 1.05 });
  }, [flyNew, flyTo]);

  // Focus requests from the trail strip / links to existing cards.
  const request = useBoardFocus((s) => s.request);
  useEffect(() => {
    if (request) return flyTo([request.id], { padding: 0.3, maxZoom: 1.1 });
  }, [request, flyTo]);

  return (
    <ReactFlow<CardNodeType, StringEdgeType>
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      onNodesChange={(changes: NodeChangeset<CardNodeType>) => setNodes((ns) => changes.applyTo(ns))}
      onNodeDragStop={(_e, node) => moveCard(node.id, { x: Math.round(node.position.x), y: Math.round(node.position.y) })}
      nodesDraggable={phase !== 'revealed'}
      nodesConnectable={false}
      elementsSelectable={false}
      edgesFocusable={false}
      fitView
      fitViewOptions={{ maxZoom: 1, padding: 0.2 }}
      minZoom={0.2}
      maxZoom={2}
      zoomOnDoubleClick={false}
      forceColorMode="dark"
      attributionPosition="top-right"
      className="board"
      aria-label="Case board"
    >
      <Background variant={BackgroundVariant.Dots} gap={28} size={1} color="#2a2320" />
      {!phone && <Controls showInteractive={false} position="bottom-left" className="board-controls" />}
      {!phone && (
        <MiniMap
          position="bottom-right"
          pannable
          zoomable
          className="board-minimap"
          nodeColor="#ece3cf"
          maskColor="rgba(14,12,11,0.7)"
          bgColor="#171311"
          ariaLabel="Board overview"
        />
      )}
    </ReactFlow>
  );
}
