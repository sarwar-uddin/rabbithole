import type { Edge, EdgeProps } from '@xyflow/react';
import { motion, useReducedMotion } from 'motion/react';

export type StringEdgeType = Edge<{ fresh: boolean }, 'string'>;

/** Red string between two pins, sagging a little like real thread. */
export function StringEdge(props: EdgeProps<StringEdgeType>) {
  const reduced = useReducedMotion();
  const { sourceX: sx, sourceY: sy, targetX: tx, targetY: ty } = props;
  const dist = Math.hypot(tx - sx, ty - sy);
  const sag = Math.min(110, Math.max(14, dist * 0.14));
  const cx = (sx + tx) / 2;
  // Quadratic control point twice the sag below the chord midpoint → the curve dips by `sag`.
  const cy = (sy + ty) / 2 + sag * 2;
  const d = `M ${sx} ${sy} Q ${cx} ${cy} ${tx} ${ty}`;
  const draw = props.data?.fresh && !reduced;
  const anim = draw
    ? { initial: { pathLength: 0 }, animate: { pathLength: 1 }, transition: { duration: 0.7, ease: 'easeInOut' as const } }
    : {};
  return (
    <g className="red-string">
      <motion.path d={`M ${sx + 3} ${sy + 5} Q ${cx + 3} ${cy + 7} ${tx + 3} ${ty + 5}`} className="red-string-shadow" fill="none" {...anim} />
      <motion.path d={d} className="red-string-line" fill="none" {...anim} />
    </g>
  );
}
