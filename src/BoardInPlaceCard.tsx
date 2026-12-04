import {useLayoutEffect,useRef,type ReactNode} from 'react';
import type {BoardNode} from '../contracts/domain';
import type {Viewport} from './board-geometry';
import './BoardInPlaceCard.css';

export function inPlaceFrame(node:BoardNode,previous:Viewport,width:number,height:number,measuredHeight?:number) {
  const margin=12;
  // The editor is measured in screen pixels. Only its attachment point moves with the canvas.
  const availableWidth=Math.max(1,width-2*margin);
  const cardWidth=Math.min(availableWidth,540);
  const maxHeight=Math.max(1,Math.min(900,height-2*margin));
  const left=node.x*previous.zoom+previous.x,top=node.y*previous.zoom+previous.y;
  const x=Math.max(margin,Math.min(left,width-cardWidth-margin))-node.x*previous.zoom;
  const y=Math.max(margin,Math.min(top,height-Math.min(measuredHeight??maxHeight,maxHeight)-margin))-node.y*previous.zoom;
  return {width:cardWidth,maxHeight,view:{x,y,zoom:previous.zoom}};
}

interface Props {
  node:BoardNode;
  title:string;
  width:number;
  maxHeight:number;
  zoom:number;
  close:()=>void;
  children:ReactNode;
}
export default function BoardInPlaceCard({node,title,width,maxHeight,zoom,close,children}:Props) {
  const card=useRef<HTMLElement>(null);
  useLayoutEffect(()=>{
    const root=card.current;
    const target=root?.querySelector<HTMLElement>('[data-initial-focus]')??root;
    target?.focus({preventScroll:true});
  },[node.id]);
  return <article ref={card} tabIndex={-1} aria-label={title} className="board-inplace"
    data-node-id={node.id} data-testid="inplace-card" data-board-ui=""
    style={{left:node.x,top:node.y,width,maxHeight,transform:`scale(${1/zoom})`}}
    onDoubleClick={e=>e.stopPropagation()} onContextMenu={e=>e.stopPropagation()}
    onKeyDown={e=>{
      if(e.defaultPrevented||e.nativeEvent.isComposing)return;
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}
    }}>
    <div className="inplace-content">{children}</div>
  </article>;
}
