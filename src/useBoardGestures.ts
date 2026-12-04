import {useEffect,useRef,useState} from 'react';
import type {PointerEvent as ReactPointerEvent} from 'react';
import type {BoardNode} from '../contracts/domain';
import {screenToBoard,selectedInBox,selectionBox,zoomAtPoint,type BoardRect,type Point,type Viewport} from './board-geometry';

type Gesture={
  kind:'pan'|'move'|'select';pointerId:number;start:Point;view:Viewport;
  ids:string[];nodeId?:string;group:boolean;shift:boolean;popup:boolean;moved:boolean;
};
interface GestureActions {
  enabled:boolean;
  selected:string[];
  saveViewport:(v:Viewport)=>void;
  move:(ids:string[],delta:Point)=>void;
  clickNode:(id:string,shift:boolean,at:Point)=>void;
  popup:(id:string)=>void;
  quickLook:(id:string)=>void;
  select:(ids:string[])=>void;
  blank:(at:Point)=>void;
}

export function useBoardGestures(nodes:BoardNode[],viewport:Viewport,readonly:boolean,actions:GestureActions){
  const canvasRef=useRef<HTMLDivElement>(null);
  const gesture=useRef<Gesture|null>(null);
  const suppressClick=useRef(false);
  const lastRightDrag=useRef(-Infinity);
  const [space,setSpace]=useState(false);
  const spaceCard=useRef<string|null>(null);
  const [panning,setPanning]=useState(false);
  const [preview,setPreview]=useState<Viewport|null>(null);
  const [motion,setMotion]=useState<{ids:Set<string>;delta:Point}|null>(null);
  const [marquee,setMarquee]=useState<BoardRect|null>(null);
  const [marqueeSelection,setMarqueeSelection]=useState<string[]|null>(null);
  const latest=useRef({viewport,actions});
  latest.current={viewport,actions};
  function clear() {
    gesture.current=null;
    setPreview(null);setMotion(null);setMarquee(null);setMarqueeSelection(null);setPanning(false);
  }
  useEffect(()=>{
    if (!actions.enabled) return;
    const down=(event:KeyboardEvent)=>{
      const target=event.target as HTMLElement;
      if(event.code==='Space' && !event.isComposing && !event.repeat && !target.closest('input,textarea,select,button,a,[contenteditable=true],[data-board-ui]') &&
          (canvasRef.current?.contains(target)||target===document.body)){
        event.preventDefault();setSpace(true);
        const id=target.closest<HTMLElement>('[data-node-id]')?.dataset.nodeId;
        spaceCard.current=id&&latest.current.actions.selected.includes(id)?id:null;
      }
    };
    const up=(event:KeyboardEvent)=>{
      if(event.code!=='Space')return;
      const id=spaceCard.current;
      spaceCard.current=null;setSpace(false);
      if(id && (event.target as Element).closest?.('[data-node-id]')?.getAttribute('data-node-id')===id)latest.current.actions.quickLook(id);
    };
    const blur=()=>{spaceCard.current=null;setSpace(false);clear();};
    const endOutside=(event:PointerEvent)=>{
      if(gesture.current?.pointerId===event.pointerId && !canvasRef.current?.contains(event.target as Node))clear();
    };
    window.addEventListener('pointerup',endOutside,true);
    window.addEventListener('keydown',down);window.addEventListener('keyup',up);window.addEventListener('blur',blur);
    return ()=>{window.removeEventListener('pointerup',endOutside,true);window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);window.removeEventListener('blur',blur);};
  },[actions.enabled]);
  useEffect(()=>{
    const frame=canvasRef.current;
    if (!actions.enabled || !frame) return;
    // Apply wheel bursts once per frame; store the final transform before leaving the canvas.
    let next:Viewport|null=null,scheduled=0;
    function flush() {
      if (scheduled) cancelAnimationFrame(scheduled);
      scheduled=0;
      if(next)latest.current.actions.saveViewport(next);
      next=null;
    }
    function wheel(event:WheelEvent) {
      if (!frame || gesture.current || (event.target as Element).closest('form,[role=menu],[data-board-ui]')) return;
      event.preventDefault();
      const view=next??latest.current.viewport;
      const factor=event.deltaMode===1?16:event.deltaMode===2?frame.clientHeight:1;
      const dx=event.deltaX*factor,dy=event.deltaY*factor;
      const notch=event.deltaMode!==0 || (!dx && Math.abs(dy)>=80 && Number.isInteger(dy));
      if (event.ctrlKey || event.metaKey || (notch&&!event.shiftKey)) {
        const rect=frame.getBoundingClientRect();
        next=zoomAtPoint(view,view.zoom*Math.exp(-dy*(event.ctrlKey?.012:.002)),{x:event.clientX-rect.left-frame.clientLeft,y:event.clientY-rect.top-frame.clientTop});
      } else {
        next={...view,x:view.x-(event.shiftKey&&!dx?dy:dx),y:view.y-(event.shiftKey&&!dx?0:dy)};
      }
      if (!scheduled) scheduled=requestAnimationFrame(flush);
    }
    frame.addEventListener('wheel',wheel,{passive:false});
    frame.addEventListener('pointerdown',flush,true);
    return ()=>{frame.removeEventListener('wheel',wheel);frame.removeEventListener('pointerdown',flush,true);flush();};
  },[actions.enabled]);
  function local(event:ReactPointerEvent<HTMLDivElement>):Point {
    const rect=event.currentTarget.getBoundingClientRect();
    return {x:event.clientX-rect.left-event.currentTarget.clientLeft,y:event.clientY-rect.top-event.currentTarget.clientTop};
  }
  function start(event:ReactPointerEvent<HTMLDivElement>) {
    if (gesture.current||!event.isPrimary) return;
    suppressClick.current=false;spaceCard.current=null;
    const el=event.target as Element;
    const section=el.closest<HTMLElement>('[data-section-handle]');
    if (el.closest('form,[role=menu],[data-board-ui]')) return;
    const node=el.closest<HTMLElement>('[data-node-id]')?.dataset.nodeId;
    const blank=!node&&!section&&!el.closest('[data-board-object],button,a,input,textarea,select,.edge-action');
    const pan=event.button===1 || event.button===2&&blank || event.button===0&&(space||blank&&!event.shiftKey);
    if (!pan && el.closest('[data-board-object]'))return;
    if ((!pan&&event.button!==0) || (!pan&&!section&&el.closest('button,a,input,textarea,select,.edge-action')))return;
    const point=local(event);
    const ids=section?nodes.filter(n=>n.groupId===section.dataset.sectionHandle).map(n=>n.id)
      :node?(actions.selected.includes(node)?actions.selected:[node]):[];
    const kind=pan?'pan':ids.length?'move':'select';
    if (kind==='move'&&readonly&&!section) return;
    event.preventDefault();event.stopPropagation();
    (el.closest<HTMLElement>('[data-section-handle],[data-node-id]')??event.currentTarget).focus({preventScroll:true});
    gesture.current={kind,pointerId:event.pointerId,start:point,view:viewport,ids,nodeId:node,group:!!section,shift:event.shiftKey,popup:event.metaKey||event.ctrlKey,moved:false};
    if(pan&&event.button!==0){setPanning(true);event.currentTarget.setPointerCapture(event.pointerId);}
  }
  function deltaAt(point:Point,g:Gesture) {
    return {x:(point.x-g.start.x)/g.view.zoom,y:(point.y-g.start.y)/g.view.zoom};
  }
  function boxIds(box:BoardRect,g:Gesture) {
    return selectedInBox(nodes,box,g.shift?actions.selected:[]);
  }
  function move(event:ReactPointerEvent<HTMLDivElement>) {
    const g=gesture.current;
    if (!g||g.pointerId!==event.pointerId) return;
    const point=local(event);
    if(Math.hypot(point.x-g.start.x,point.y-g.start.y)>4)g.moved=true;
    if(!g.moved)return;
    event.currentTarget.setPointerCapture(event.pointerId);suppressClick.current=true;
    const delta=deltaAt(point,g);
    if(g.kind==='pan'){setPanning(true);setPreview({...g.view,x:g.view.x+delta.x*g.view.zoom,y:g.view.y+delta.y*g.view.zoom});}
    else if(g.kind==='move') {
      if (!readonly)setMotion({ids:new Set(g.ids),delta});
    } else {
      const box=selectionBox(screenToBoard(g.start,g.view),screenToBoard(point,g.view));
      setMarquee(box);setMarqueeSelection(boxIds(box,g));
    }
  }
  function finish(event:ReactPointerEvent<HTMLDivElement>) {
    const g=gesture.current;
    if(!g||g.pointerId!==event.pointerId)return;
    const point=local(event),delta=deltaAt(point,g),at=screenToBoard(point,g.view);
    suppressClick.current=true;
    if(g.kind==='pan'){
      if(g.moved){
        actions.saveViewport({...g.view,x:g.view.x+delta.x*g.view.zoom,y:g.view.y+delta.y*g.view.zoom});
        if(event.button===2)lastRightDrag.current=performance.now();
      }else if(event.button===0&&!g.nodeId&&!space)actions.blank(at);
    }else if(g.kind==='move'){
      if(g.moved&&!readonly)actions.move(g.ids,delta);
      else if(g.group)actions.select(g.ids);
      else if(g.nodeId&&g.popup)actions.popup(g.nodeId);
      else if(g.nodeId)actions.clickNode(g.nodeId,g.shift,at);
    }else if(g.moved){
      actions.select(boxIds(selectionBox(screenToBoard(g.start,g.view),at),g));
    }else if(!g.moved && !g.shift)actions.blank(at);
    clear();
    if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
  }
  return {canvasRef,motion,marquee,marqueeSelection,displayViewport:preview??viewport,panning,panReady:space,lastRightDrag,
    canvasProps:{onPointerDownCapture:start,onPointerMove:move,onPointerUp:finish,onPointerCancel:clear,onLostPointerCapture:clear,
      onClickCapture:(event:React.MouseEvent)=>{if(suppressClick.current&&event.detail!==0){event.preventDefault();event.stopPropagation();}},
      onAuxClick:(event:React.MouseEvent)=>{if(event.button===1)event.preventDefault();},
      onMouseDown:(event:React.MouseEvent)=>{if(event.button===1)event.preventDefault();}
    }
  };
}
