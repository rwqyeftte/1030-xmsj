import {useLayoutEffect, useRef} from 'react';
import type {ContextEdge} from './context-network';

export interface PreviewAnchor {
  id: string;
  x: number;
  y: number;
  source: 'pointer' | 'keyboard';
}

interface Props {
  edge: ContextEdge;
  anchor: PreviewAnchor;
  tooltipId: string;
}

export default function LiteratureRelationPreview({edge, anchor, tooltipId}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const tip = ref.current;
    const stage = tip?.parentElement;
    if (!tip || !stage) return;
    const frame = stage.getBoundingClientRect();
    const endpoints = [edge.from, edge.to].map(id =>
      stage.querySelector('[data-paper-id="' + CSS.escape(id) + '"]')!.getBoundingClientRect());
    const gap = 10, w = tip.offsetWidth, h = tip.offsetHeight;
    const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(v, max));
    const centerX = anchor.x - w / 2;
    const above = Math.min(...endpoints.map(r => r.top - frame.top));
    const below = Math.max(...endpoints.map(r => r.bottom - frame.top));
    const left = Math.min(...endpoints.map(r => r.left - frame.left));
    const right = Math.max(...endpoints.map(r => r.right - frame.left));
    const positions = [
      [centerX, anchor.y - h - gap], [centerX, anchor.y + gap],
      [anchor.x + gap, anchor.y - h / 2], [anchor.x - w - gap, anchor.y - h / 2],
      [centerX, above - h - gap], [centerX, below + gap],
      [left - w - gap, anchor.y - h / 2], [right + gap, anchor.y - h / 2]
    ];
    const minY = Math.max(4, -frame.top + 4);
    const maxY = Math.min(frame.height, window.innerHeight - frame.top) - h - 4;
    // Choose the nearest placement that keeps the two highlighted papers visible.
    let bestScore = Infinity;
    for (const [x, y] of positions) {
      const tipLeft = clamp(x, 6, frame.width - w - 6);
      const tipTop = minY <= maxY ? clamp(y, minY, maxY) : clamp(y, 4, frame.height - h - 4);
      const pageX = frame.left + tipLeft, pageY = frame.top + tipTop;
      const overlap = endpoints.reduce((sum, r) => {
        const overlapX = Math.max(0, Math.min(pageX + w, r.right) - Math.max(pageX, r.left));
        const overlapY = Math.max(0, Math.min(pageY + h, r.bottom) - Math.max(pageY, r.top));
        return sum + overlapX * overlapY;
      }, 0);
      const distance = Math.hypot(anchor.x - clamp(anchor.x, tipLeft, tipLeft + w),
        anchor.y - clamp(anchor.y, tipTop, tipTop + h));
      const score = overlap + distance + (distance < gap / 2 ? 1000 : 0);
      if (score < bestScore) {
        bestScore = score;
        tip.style.left = tipLeft + 'px';
        tip.style.top = tipTop + 'px';
      }
    }
  }, [anchor, edge]);

  return <div ref={ref} id={tooltipId} className="topic-map-tooltip" role="tooltip">
    <strong>{edge.category}</strong>{edge.summary}
  </div>;
}
