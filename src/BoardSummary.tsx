import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import type {AppData,BoardCardColor,Idea} from '../contracts/domain';
import {Link,Modal} from './ui';
import {canvasUrl} from './workbench-navigation';
import {boardCardColors} from './BoardCanvasCard';
import {sourceBasis,summarySources} from './board-summary';

export function BoardCardMenu({x,y,selectedIds,onRemove,colors,onColor,readonly,onSummary,onPreview,onClose}:{x:number;y:number;selectedIds:string[];onRemove:()=>void;colors:(BoardCardColor|undefined)[];onColor:(color?:BoardCardColor)=>void;readonly:boolean;onSummary:(ids:string[])=>void;onPreview:()=>void;onClose:()=>void}){
  const root=useRef<HTMLDivElement>(null),close=useRef(onClose);close.current=onClose;
  useEffect(()=>{const previous=document.activeElement as HTMLElement;root.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus();const outside=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node))close.current();};const dismiss=()=>close.current();window.addEventListener('pointerdown',outside,true);window.addEventListener('resize',dismiss);return()=>{window.removeEventListener('pointerdown',outside,true);window.removeEventListener('resize',dismiss);if(previous?.isConnected)previous.focus({preventScroll:true});};},[]);
  useLayoutEffect(()=>{
    const menu=root.current;
    if(!menu)return;
    const position=()=>{
      menu.style.left=Math.max(8,Math.min(x,window.innerWidth-menu.offsetWidth-8))+'px';
      menu.style.top=Math.max(8,Math.min(y,window.innerHeight-menu.offsetHeight-8))+'px';
    };
    position();
    const observer=new ResizeObserver(position);
    observer.observe(menu);
    return ()=>observer.disconnect();
  },[x,y,selectedIds.length]);
  return createPortal(<div ref={root} className="board-card-menu" role="menu" aria-label="卡片操作" style={{left:x,top:y}} onKeyDown={e=>{if(e.key==='Escape'||e.key==='Tab'){e.preventDefault();onClose();}else if(['ArrowDown','ArrowUp','ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const items=[...root.current!.querySelectorAll<HTMLElement>('button:not(:disabled),summary')].filter(el=>el.getClientRects().length),i=items.indexOf(document.activeElement as HTMLElement);items[e.key==='Home'?0:e.key==='End'?items.length-1:(i+(e.key==='ArrowDown'||e.key==='ArrowRight'?1:-1)+items.length)%items.length]?.focus();}}}>
    <button role="menuitem" onClick={onPreview}>查看卡片</button>
    <details className="board-extra-options"><summary>卡片颜色</summary><div className="board-color-group" role="group" aria-label="卡片颜色">

      <div>{boardCardColors.map(color=>{
        const checked=colors.length>0 && colors.every(value=>value===color.id);
        return <button type="button" role="menuitemradio" key={color.label} aria-checked={checked} aria-label={color.label} title={color.label}
          disabled={readonly} style={{backgroundColor:color.background}} onClick={()=>onColor(color.id)}>{checked&&<span aria-hidden="true">✓</span>}</button>;
      })}</div>
    </div></details>
    {!readonly&&selectedIds.length>1&&<button role="menuitem" onClick={()=>onSummary(selectedIds)}>汇总所选 {selectedIds.length} 张卡片</button>}
    {!readonly&&<button role="menuitem" title="从当前白板删除所选卡片" onClick={onRemove}>删除</button>}
  </div>,document.body);
}

export function BoardSummaryDialog({data,projectId,nodeIds,onClose,onCreate,error,readonly}:{data:AppData;projectId:string;nodeIds:string[];onClose:()=>void;onCreate:(ids:string[],focus:string,title:string)=>boolean;error:string;readonly:boolean}){
  const sources=summarySources(data,projectId,nodeIds),[chosen,setChosen]=useState(nodeIds),[focus,setFocus]=useState(''),[title,setTitle]=useState('材料汇总'),[failed,setFailed]=useState(false);
  const chosenSources=summarySources(data,projectId,chosen);
  return <Modal title="生成汇总卡" onClose={onClose}><div className="stack board-summary-form">
    <p className="summary-method">本地内容整理 · 未连接 AI 模型</p>
    <label>汇总标题<input value={title} onChange={e=>setTitle(e.target.value)}/></label>
    <label>关注的问题（可选）<textarea rows={2} value={focus} onChange={e=>setFocus(e.target.value)} placeholder="例如：这些材料对保温性能分别提供了什么信息？"/></label>
    <fieldset><legend>汇总来源 · 已选 {chosenSources.length} 张</legend>{sources.map((s,i)=>{const n=data.boardNodes.find(n=>nodeIds.includes(n.id)&&n.ref.kind===s.ref.kind&&n.ref.id===s.ref.id)!;return <label className="summary-source-choice" key={n.id}><input type="checkbox" checked={chosen.includes(n.id)} onChange={e=>setChosen(ids=>e.target.checked?[...ids,n.id]:ids.filter(id=>id!==n.id))}/><span>{s.title}<small>{sourceBasis[s.basis]}{s.basis==='metadata'?' · 没有全文':s.basis==='description'?' · 不识别画面':''}</small></span></label>;})}</fieldset>
    {sources.length<2&&<p role="alert">至少需要两张可访问的卡片。</p>}
    {failed&&<p role="alert" className="error">{error||'未能保存，请重试。'} 输入内容已保留。</p>}
    <p className="muted">整理已有文字、共同主题和连线理由；生成后可继续编辑，新卡片会保留来源链接。</p>
    <button className="primary" disabled={readonly||chosenSources.length<2||!title.trim()} onClick={()=>{if(!onCreate(chosen,focus,title))setFailed(true);}}>生成并放到画布</button>
  </div></Modal>;
}

export function SummaryProvenance({idea,data,projectId,boardId,onLocate}:{idea:Idea;data:AppData;projectId:string;boardId?:string;onLocate:(id:string)=>void}){
  if(!idea.summary)return null;
  return <div className="summary-provenance"><p className="summary-method">本地内容整理 · 可编辑</p><h4>汇总来源（{idea.summary.sources.length}）</h4>{idea.summary.sources.map((s,i)=>{
    const placements=data.boardNodes.filter(n=>n.ref.kind===s.ref.kind && n.ref.id===s.ref.id &&
      data.projects.some(p=>p.id===n.projectId && p.ownerId===data.session.userId));
    const n=placements.find(node=>node.projectId===projectId && node.boardId===boardId);
    const elsewhere=!n&&placements[0];
    const resource=s.ref.kind==='resource'?data.resources.find(r=>r.id===s.ref.id&&(r.visibility==='public'||r.ownerId===data.session.userId)):null;
    const note=s.ref.kind==='note'?data.notes.find(n=>n.id===s.ref.id&&n.ownerId===data.session.userId):null;
    const changed=resource&&s.resourceVersionId!==resource.versionId||note&&s.ref.revision!==note.currentRevision;
    return <div className="summary-provenance-item" key={s.ref.kind+s.ref.id}><strong>[{i+1}] {s.title}</strong><small>{sourceBasis[s.basis]}{s.ref.revision?` · 笔记第 ${s.ref.revision} 版`:''}{changed?' · 来源有更新，本卡保留生成时内容':''}</small><div className="row">{n&&<button onClick={()=>onLocate(n.id)}>定位来源卡片</button>}{elsewhere&&<Link to={canvasUrl(elsewhere.projectId,elsewhere.boardId,elsewhere.id)}>打开来源白板</Link>}{resource&&<Link to={'/resources/'+s.ref.id}>打开资料</Link>}{note&&<Link to={'/me/notes/'+s.ref.id+'?projectId='+projectId}>打开笔记</Link>}{!n&&!elsewhere&&!resource&&!note&&<span className="muted">来源已移出，保留生成时记录</span>}</div></div>;
  })}</div>;
}
