import {useLayoutEffect,useRef,useState} from 'react';
import type {KeyboardEvent,ReactNode,RefObject} from 'react';
import type {AppData,BoardObject,MindMapBranch} from '../contracts/domain';
import {uid} from './store';
import type {Point,Viewport} from './board-geometry';
import './BoardFreeObjects.css';

export interface ObjectDraft {
  kind:'text'|'mindmap';
  point:Point;
  initial?:string;
  objectId?:string;
  branchId?:string;
  parentId?:string;
}
type Apply=(edit:(data:AppData)=>void,message:string,retry?:boolean)=>boolean;

function focusObject(id:string,branch?:string) {
  const previous=document.activeElement;
  requestAnimationFrame(()=>{
    if(document.activeElement!==previous && document.activeElement!==document.body)return;
    const object=document.querySelector<HTMLElement>(`[data-board-object="${CSS.escape(id)}"]`);
    (branch?object?.querySelector<HTMLElement>(`[data-branch="${CSS.escape(branch)}"]`):object)?.focus({preventScroll:true});
  });
}

export function FreeObjectEditor({draft,canvas,viewport,projectId,boardId,apply,close}:{
  draft:ObjectDraft;canvas:RefObject<HTMLDivElement>;viewport:Viewport;projectId:string;boardId?:string;apply:Apply;close:()=>void;
}) {
  const [value,setValue]=useState(draft.initial??'');
  const [failed,setFailed]=useState(false);
  const form=useRef<HTMLFormElement>(null);
  const text=draft.kind==='text';
  const label=text?'自由文本':draft.parentId?'分支名称':'主题名称';
  useLayoutEffect(()=>{
    const field=form.current?.querySelector<HTMLTextAreaElement|HTMLInputElement>('input,textarea');
    field?.focus({preventScroll:true});field?.select();
  },[]);
  useLayoutEffect(()=>{
    const el=form.current,frame=canvas.current;
    if(!el || !frame)return;
    const place=()=>{
      const left=draft.point.x*viewport.zoom+viewport.x,top=draft.point.y*viewport.zoom+viewport.y;
      el.style.left=Math.max(4,Math.min(frame.clientWidth-el.offsetWidth-6,left))+'px';
      el.style.top=Math.max(4,Math.min(frame.clientHeight-el.offsetHeight-6,top))+'px';
    };
    const observer=new ResizeObserver(place);
    observer.observe(el);observer.observe(frame);place();
    return ()=>observer.disconnect();
  },[canvas,viewport,draft]);
  function save() {
    const body=value.trim();
    if(!body)return;
    const id=draft.objectId??uid('canvas-object'),branchId=draft.branchId??uid('branch');
    const ok=apply(data=>{
      const records=data.boardObjects??=[];
      const existing=records.find(record=>record.id===id && record.projectId===projectId && record.boardId===boardId);
      if(draft.objectId && !existing)throw Error('白板对象已移除。');
      if(!existing) {
        const base={id,projectId,boardId,...draft.point};
        records.push(text?{...base,kind:'text',text:body}:{...base,kind:'mindmap',branches:[{id:branchId,text:body}]});
      }else if(existing.kind==='text'){
        existing.text=body;
      }else if(draft.branchId){
        const branch=existing.branches.find(b=>b.id===draft.branchId);
        if(!branch)throw Error('分支已移除。');
        branch.text=body;
      }else {
        const parent=existing.branches.find(b=>b.id===draft.parentId);
        if(!parent)throw Error('父主题已移除。');
        parent.collapsed=false;
        existing.branches.push({id:branchId,parentId:parent.id,text:body});
      }
    },text?'自由文本已保存':'思维导图已保存',false);
    if(ok){close();focusObject(id,text?undefined:branchId);}
    else setFailed(true);
  }
  return <form className="whiteboard-object-editor" ref={form} aria-label={text?'编辑自由文本':'编辑思维导图'} onSubmit={event=>{event.preventDefault();save();}}
    onKeyDown={event=>{
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();}
      if(event.key==='Enter'&&(event.ctrlKey||event.metaKey)&&!event.nativeEvent.isComposing){event.preventDefault();save();}
    }}>
    <label>{label}{text?
      <textarea aria-label={label} rows={3} required value={value} onChange={event=>setValue(event.target.value)} placeholder="在白板上写些文字…"/>:
      <input aria-label={label} required value={value} onChange={event=>setValue(event.target.value)} placeholder="输入主题"/>}
    </label>
    {failed&&<small role="alert">保存失败，可重试。</small>}
    <div><button type="button" onClick={close}>取消</button><button className="primary" disabled={!value.trim()}>保存</button></div>
  </form>;
}

export function FreeObject({object,readonly,zoom,edit,apply}:{object:BoardObject;readonly:boolean;zoom:number;edit:(draft:ObjectDraft)=>void;apply:Apply}) {
  const ref=useRef<HTMLDivElement>(null);
  const drag=useRef<{start:Point;id:number;moving:boolean}|null>(null);
  const [offset,setOffset]=useState<Point|null>(null);
  const [readingBranches,setReadingBranches]=useState<Record<string,boolean>>({});
  const isCollapsed=(branch:MindMapBranch)=>readonly?(readingBranches[branch.id]??!!branch.collapsed):!!branch.collapsed;
  const root=object.kind==='mindmap'?object.branches.find(branch=>!branch.parentId):undefined;
  function open(branch?:MindMapBranch,newParent?:string) {
    if(readonly)return;
    const point={x:object.x,y:object.y};
    const anchor=branch && ref.current?.querySelector<HTMLElement>(`[data-branch="${CSS.escape(branch.id)}"]`);
    if(anchor && ref.current){
      const bbox=ref.current.getBoundingClientRect(),button=anchor.getBoundingClientRect();
      point.x+=(button.left-bbox.left)/zoom;point.y+=(button.bottom-bbox.top)/zoom;
    }
    edit({kind:object.kind,point,objectId:object.id,branchId:newParent?undefined:branch?.id,parentId:newParent??branch?.parentId,
      initial:newParent?'':object.kind==='text'?object.text:branch?.text});
  }
  function remove(branch?:MindMapBranch) {
    if(readonly)return;
    apply(data=>{
      const record=data.boardObjects?.find(o=>o.id===object.id);
      if(!record)return;
      if(!branch?.parentId || record.kind==='text'){
        data.boardObjects=data.boardObjects!.filter(o=>o.id!==object.id);
      }else{
        const descendants=new Set<string>([branch.id]);
        // Branches are appended after their parents.
        for(const item of record.branches)if(item.parentId && descendants.has(item.parentId))descendants.add(item.id);
        record.branches=record.branches.filter(item=>!descendants.has(item.id));
      }
    },'已从白板移除');
    if(branch?.parentId)focusObject(object.id,branch.parentId);
  }
  function toggle(branch:MindMapBranch){
    if(readonly){setReadingBranches(current=>({...current,[branch.id]:!isCollapsed(branch)}));return;}
    apply(data=>{
      const record=data.boardObjects?.find(o=>o.id===object.id);
      if(record?.kind==='mindmap'){
        const changing=record.branches.find(b=>b.id===branch.id);
        if(changing)changing.collapsed=!changing.collapsed;
      }
    },branch.collapsed?'分支已展开':'分支已折叠');
  }
  function keys(event:KeyboardEvent,branch?:MindMapBranch) {
    if(readonly||event.altKey||event.ctrlKey||event.metaKey||event.nativeEvent.isComposing)return;
    let action:(()=>void)|undefined;
    if(event.key==='Delete'||event.key==='Backspace')action=()=>remove(branch);
    if(event.key==='F2')action=()=>open(branch);
    if(event.key==='Enter')action=()=>branch?open(branch,branch.parentId??branch.id):open();
    if(event.key==='Tab'&&!event.shiftKey&&branch)action=()=>open(branch,branch.id);
    if(action){event.stopPropagation();event.preventDefault();action();}
  }
  function renderBranch(branch:MindMapBranch):ReactNode {
    if(object.kind!=='mindmap')return null;
    const children=object.branches.filter(item=>item.parentId===branch.id);
    return <li key={branch.id}>
      <div className="mindmap-topic"><button type="button" className="mindmap-label" data-branch={branch.id} onKeyDown={e=>keys(e,branch)}
        title="双击编辑 · Tab 添加子主题 · Enter 添加同级主题" onDoubleClick={e=>{e.stopPropagation();open(branch);}}>{branch.text}</button>
        {(!readonly||children.length>0)&&<div className="mindmap-actions">
          {!readonly&&<button type="button" aria-label={'添加子主题 '+branch.text} onClick={()=>open(branch,branch.id)}>＋</button>}
          {!!children.length&&<button type="button" aria-expanded={!isCollapsed(branch)} aria-label={(isCollapsed(branch)?'展开':'折叠')+' '+branch.text} onClick={()=>toggle(branch)}>{isCollapsed(branch)?'›':'‹'}</button>}
          {!readonly&&<button type="button" aria-label={'删除主题 '+branch.text} onClick={()=>remove(branch)}>×</button>}
        </div>}
      </div>
      {!!children.length&&!isCollapsed(branch)&&<ul>{children.map(renderBranch)}</ul>}
    </li>;
  }
  const left=object.x+(offset?.x??0),top=object.y+(offset?.y??0);
  return <div ref={ref} data-board-object={object.id} className={'whiteboard-object '+(object.kind==='text'?'free-text':'canvas-mindmap')}
    style={{left,top}} tabIndex={object.kind==='text'?0:-1} role="group" aria-label={object.kind==='text'?'自由文本 '+object.text:'思维导图 '+(root?.text??'')}
    onDoubleClick={event=>{event.stopPropagation();if(object.kind==='text')open();}}
    onKeyDown={event=>{if(event.target===ref.current)keys(event);}}
    onPointerDown={event=>{
      if(readonly||event.button!==0||!event.isPrimary||(event.target as Element).closest('.mindmap-actions,.free-text-actions'))return;
      drag.current={start:{x:event.clientX,y:event.clientY},id:event.pointerId,moving:false};
      const handle=(event.target as Element).closest<HTMLElement>('[data-branch]')??event.currentTarget;
      handle.focus({preventScroll:true});
      (event.target as Element).setPointerCapture(event.pointerId);
    }} onPointerMove={event=>{
      const g=drag.current;
      if(!g || g.id!==event.pointerId)return;
      const dx=event.clientX-g.start.x,dy=event.clientY-g.start.y;
      if(!g.moving && Math.hypot(dx,dy)<4)return;
      g.moving=true;setOffset({x:dx/zoom,y:dy/zoom});
    }} onPointerUp={event=>{
      const g=drag.current;
      if(!g||g.id!==event.pointerId)return;
      if(g.moving){
        const dx=(event.clientX-g.start.x)/zoom,dy=(event.clientY-g.start.y)/zoom;
        apply(data=>{const record=data.boardObjects?.find(o=>o.id===object.id);if(record){record.x+=dx;record.y+=dy;}},'白板位置已保存');
      }
      drag.current=null;setOffset(null);
    }} onLostPointerCapture={()=>{drag.current=null;setOffset(null);}} onPointerCancel={()=>{drag.current=null;setOffset(null);}}>
    {object.kind==='text'?<><span className="free-text-body">{object.text}</span>{!readonly&&<div className="free-text-actions">
      <button type="button" onClick={()=>open()}>编辑</button><button type="button" onClick={()=>remove()}>移除</button>
    </div>}</>:root&&<ul>{renderBranch(root)}</ul>}
  </div>;
}
