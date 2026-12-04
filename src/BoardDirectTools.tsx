import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import type {MouseEvent, PointerEvent, RefObject} from 'react';
import type {BoardNode, EdgeBinding, Idea, Relation} from '../contracts/domain';
import {screenToBoard, type Point, type Viewport} from './board-geometry';
import {ideaTitleFromBody} from './board-idea-text';
import {useDraft} from './ui';
import './BoardDirectTools.css';

type CardType = Exclude<Idea['type'], 'summary'>;
type ConnectionType = Exclude<Relation['type'], 'summary_source'>;
type ToolDraft = {kind:'idea'; point:Point; autoPlace?:boolean} | {kind:'relation'; point:Point; from:string; to:string; edgeId:string; label:string};
type DragLine = {from:string; start:Point; end:Point; over:string | null};

interface DirectToolsProps {
  ideaDraftKey:string;
  canvas:RefObject<HTMLDivElement>;
  viewport:Viewport;
  readonly:boolean;
  panReady:boolean;
  nodes:BoardNode[];
  titleOf:(node:BoardNode)=>string;
  labels:Record<string,string>;
  saveIdea:(type:CardType,title:string,body:string,point?:Point)=>boolean;
  createConnector:(from:string,to:string)=>EdgeBinding|undefined;
  changeConnector:(id:string,name:string|null)=>boolean;
  saveRelation:(from:string,to:string,type:ConnectionType,reason:string,edgeId:string)=>boolean;
  chooseTarget:(from:string)=>void;
}

export function useBoardDirectTools(props:DirectToolsProps) {
  const {canvas,viewport,readonly,panReady}=props;
  const [draft,setDraft]=useState<ToolDraft|null>(null);
  const [line,setLine]=useState<DragLine|null>(null);
  const active=useRef<{pointerId:number; from:string; start:Point; client:Point}|null>(null);
  function clearDrag() {
    active.current=null;
    setLine(null);
  }
  useEffect(()=>{
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')clearDrag();};
    window.addEventListener('keydown',escape);
    window.addEventListener('blur',clearDrag);
    return ()=>{window.removeEventListener('keydown',escape);window.removeEventListener('blur',clearDrag);};
  },[]);
  function pointAt(x:number,y:number) {
    const frame=canvas.current!;
    const rect=frame.getBoundingClientRect();
    return screenToBoard({x:x-rect.left-frame.clientLeft,y:y-rect.top-frame.clientTop},viewport);
  }
  function doubleClick(event:MouseEvent<HTMLDivElement>) {
    if (readonly || panReady || draft || !canvas.current || event.button!==0) return;
    if ((event.target as Element).closest('[data-node-id],[data-board-object],button,input,textarea,select,a,[role=button],form')) return;
    event.preventDefault();
    setDraft({kind:'idea',point:pointAt(event.clientX,event.clientY)});
  }
  function targetAt(event:PointerEvent<HTMLButtonElement>,from:string) {
    const target=document.elementFromPoint(event.clientX,event.clientY)?.closest<HTMLElement>('[data-node-id]');
    return target && canvas.current?.contains(target) && target.dataset.nodeId!==from ? target.dataset.nodeId??null : null;
  }
  function editConnector(edge:EdgeBinding,point:Point) {
    setDraft({kind:'relation',edgeId:edge.id,label:edge.label||'',from:edge.sourceNodeId,to:edge.targetNodeId,point});
  }
  function handle(node:BoardNode) {
    if (readonly || props.nodes.length<2) return null;
    return <button type="button" className="board-connect-port" title="拖到另一张卡片建立关系"
      aria-label={'从「'+props.titleOf(node)+'」连接到另一张卡片'}
      onPointerDown={event=>{
        if (event.button!==0 || !event.isPrimary || draft || panReady || !canvas.current) return;
        event.preventDefault();event.stopPropagation();
        const rect=event.currentTarget.getBoundingClientRect();
        const start=pointAt(rect.left+rect.width/2,rect.top+rect.height/2);
        active.current={pointerId:event.pointerId,from:node.id,start,client:{x:event.clientX,y:event.clientY}};
        event.currentTarget.setPointerCapture(event.pointerId);
        setLine({from:node.id,start,end:start,over:null});
      }}
      onPointerMove={event=>{
        const drag=active.current;
        if (!drag || event.pointerId!==drag.pointerId) return;
        setLine({from:drag.from,start:drag.start,end:pointAt(event.clientX,event.clientY),over:targetAt(event,drag.from)});
      }}
      onPointerUp={event=>{
        const drag=active.current;
        if (!drag || event.pointerId!==drag.pointerId) return;
        const to=targetAt(event,drag.from);
        if (to)props.createConnector(drag.from,to);
        else if(Math.hypot(event.clientX-drag.client.x,event.clientY-drag.client.y)<6)props.chooseTarget(drag.from);
        clearDrag();
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
      }}
      onPointerCancel={clearDrag} onLostPointerCapture={clearDrag}
      onClick={event=>{
        event.stopPropagation();
        if(event.detail===0 && !draft)props.chooseTarget(node.id);
      }}><span aria-hidden="true"/></button>;
  }
  const preview=line && <g className="board-direct-line" aria-hidden="true">
    <line x1={line.start.x} y1={line.start.y} x2={line.end.x} y2={line.end.y}/>
    <circle cx={line.end.x} cy={line.end.y} r={4/viewport.zoom}/>
  </g>;
  function close() {setDraft(null);canvas.current?.focus({preventScroll:true});}
  const editor=draft && !readonly && <BoardInlineEditor key={draft.kind==='idea'?'idea':draft.edgeId} draft={draft} tools={props} close={close}/>;
  return {doubleClick,handle,preview,editor,editing:!!draft,startCard:(point:Point,autoPlace=false)=>setDraft({kind:'idea',point,autoPlace}),
    editConnector,selectedEdge:draft?.kind==='relation'?draft.edgeId:undefined,target:line?.over??(draft?.kind==='relation'?draft.to:undefined)};
}

function BoardInlineEditor({draft,tools,close}:{draft:ToolDraft;tools:DirectToolsProps;close:()=>void}) {
  const [title,setTitle]=useState(draft.kind==='relation'?draft.label:'');
  const [body,setBody]=useState('');
  const [ideaBody,setIdeaBody,clearIdeaDraft]=useDraft(tools.ideaDraftKey,'');
  const [relation,setRelation]=useState<ConnectionType>('compare');
  const [failed,setFailed]=useState(false);
  const form=useRef<HTMLFormElement>(null);
  const field=useRef<HTMLInputElement>(null);
  const reasons=useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(()=>{(field.current??reasons.current)?.focus({preventScroll:true});},[]);
  useEffect(()=>{
    if(draft.kind!=='relation')return;
    const outside=(event:globalThis.PointerEvent)=>{if(!form.current?.contains(event.target as Node))close();};
    document.addEventListener('pointerdown',outside,true);
    return ()=>document.removeEventListener('pointerdown',outside,true);
  },[draft.kind,close]);
  function updateEdge(name:string|null) {
    if(draft.kind!=='relation')return;
    if(tools.changeConnector(draft.edgeId,name))close();else setFailed(true);
  }
  const point={x:draft.point.x*tools.viewport.zoom+tools.viewport.x,y:draft.point.y*tools.viewport.zoom+tools.viewport.y};
  useLayoutEffect(()=>{
    const el=form.current,frame=tools.canvas.current;
    if(!el || !frame) return;
    function place() {
      if (!el || !frame) return;
      el.style.left=Math.max(6,Math.min(point.x,frame.clientWidth-el.offsetWidth-6))+'px';
      el.style.top=Math.max(6,Math.min(point.y,frame.clientHeight-el.offsetHeight-6))+'px';
    }
    const observer=new ResizeObserver(place);
    observer.observe(el);observer.observe(frame);place();
    return ()=>observer.disconnect();
  },[point.x,point.y,tools.canvas]);
  const isIdea=draft.kind==='idea';
  const nameOf=(id:string)=>{const node=tools.nodes.find(n=>n.id===id);return node?tools.titleOf(node):'卡片已移除';};
  const label=isIdea?'新建研究卡片':'建立研究关系';
  return <form ref={form} aria-label={label} className={'board-inline-editor'+(isIdea?' board-new-idea':'')} onSubmit={event=>{
    event.preventDefault();
    const saved=draft.kind==='idea'?tools.saveIdea('memo',ideaTitleFromBody(ideaBody),ideaBody,draft.autoPlace?undefined:draft.point)
      :tools.saveRelation(draft.from,draft.to,relation,body.trim(),draft.edgeId);
    if(!saved){setFailed(true);return;}
    if(isIdea)clearIdeaDraft();
    close();
    if(isIdea)requestAnimationFrame(()=>{
      const canvas=tools.canvas.current;
      if(canvas&&document.activeElement===canvas){
        canvas.querySelector<HTMLElement>('.board-node[aria-pressed="true"]')?.focus({preventScroll:true});
      }
    });
  }} onKeyDown={event=>{
    if(event.nativeEvent.isComposing)return;
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();}
    if(!isIdea && event.key==='Enter' && event.target===field.current){
      event.preventDefault();updateEdge(title);return;
    }
    if(event.key==='Enter'&&(event.metaKey||event.ctrlKey)){
      event.preventDefault();if((isIdea?ideaBody:body).trim())event.currentTarget.requestSubmit();
    }
  }}>
    {draft.kind==='idea'?<textarea ref={reasons} aria-label="卡片内容" autoComplete="off" value={ideaBody}
      onChange={event=>{setIdeaBody(event.target.value);setFailed(false);}} rows={4} placeholder="写下你的想法…" />:<>
      <div className="inline-edge-heading"><strong>连线</strong><button type="button" aria-label="删除连线" onClick={()=>updateEdge(null)}>删除</button></div>
      <div className="inline-edge-name"><input ref={field} aria-label="连线名称" maxLength={80} value={title} onChange={event=>setTitle(event.target.value)} placeholder="连线名称（选填）"/>
        <button type="button" onClick={()=>updateEdge(title)}>保存名称</button></div>
      <details className="inline-edge-research"><summary>添加研究关系</summary>
      <p className="inline-edge-endpoints">{nameOf(draft.from)} → {nameOf(draft.to)}</p>
      <label>关系类型<select value={relation} onChange={event=>setRelation(event.target.value as ConnectionType)}>
        {Object.entries(tools.labels).filter(([id])=>id!=='summary_source').map(([id,name])=><option key={id} value={id}>{name}</option>)}
      </select></label>
      <label>关系理由（必填）<textarea ref={reasons} required value={body} onChange={event=>setBody(event.target.value)} rows={2} placeholder="这两张卡片为什么相关？"/></label>
      <button className="primary" disabled={!body.trim()}>确认建立关系</button></details>
    </>}
    {failed&&<span className="error" role="alert">保存失败，内容已保留，可再次保存。</span>}
    <div className="inline-editor-actions"><button type="button" onClick={()=>{if(isIdea)clearIdeaDraft();close();}}>{isIdea?'取消':'完成'}</button>
      {isIdea&&<button className="primary" title="保存卡片 (⌘/Ctrl + Enter)" disabled={!ideaBody.trim()}>保存卡片</button>}
    </div>
  </form>;
}
