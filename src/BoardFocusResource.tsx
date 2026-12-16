import {useLayoutEffect,useRef,useState} from 'react';
import type {AppData,BoardNode,Resource,SourceAnchor} from '../contracts/domain';
import {ResourceViewer} from './Reader';
import {hasStudySource} from './featured';
import {paperParagraphs,type PaperView} from './paper-text';
import {anchorLabel,useApp} from './store';
import {Link,useDraft} from './ui';
import {boardResourceTitle,noteLinkLabel} from './presentation';
import {projectSourceNotes} from './board-observations';
import {sameReadingLocation} from './reading-card';
import {saveBoardExcerpt} from './board-reading-excerpt';
import type {BoardRect} from './board-geometry';
import './BoardFocusResource.css';

interface Props {
  resource:Resource;
  node:BoardNode;
  occupied:BoardRect[];
  boardCommit:(recipe:(draft:AppData)=>void,message?:string)=>boolean;
  onPlaced:(node:BoardNode)=>void;
  readonly:boolean;
  showTitle?:boolean;
}
type ReadingPosition={page?:number;paragraphId?:string;view?:PaperView};
type Draft={anchor:SourceAnchor;body:string;title?:string};
type Excerpts={active:SourceAnchor|null;noteId?:string;drafts:Draft[]};
const empty:Excerpts={active:null,drafts:[]};
function selectionLabel(a:SourceAnchor) {
  if(a.kind==='image')return a.x===0&&a.y===0&&a.width===1&&a.height===1?'整张图片':'图像选区';
  if(a.kind==='text')return '文字选段';
  return anchorLabel(a);
}
function quote(a:SourceAnchor) {
  return a.kind==='text'?a.quote:a.kind==='pdf'?a.selection?.quote:undefined;
}

export default function BoardFocusResource({resource,node,occupied,boardCommit,onPlaced,readonly,showTitle=true}:Props) {
  const {data,error,review}=useApp();
  const {projectId,boardId}=node;
  const suffix=[data.session.userId,projectId,node.id,resource.versionId].join(':');
  const [position,setPosition]=useDraft<ReadingPosition>('board-reader:'+suffix,{page:node.sourcePage});
  const [session,setSession]=useDraft<Excerpts>('board-excerpts:'+suffix,empty);
  const [failed,setFailed]=useState(false);
  const list=useRef<HTMLDetailsElement>(null);
  const bodyField=useRef<HTMLTextAreaElement>(null);
  const panel=useRef<HTMLDivElement>(null);
  const focusSelection=useRef(false);
  const readable=hasStudySource(data,resource)&&!review.includes('source-missing');
  const notes=projectSourceNotes(data,projectId,resource);
  const anchor=session.active?.resourceId===resource.id&&session.active.resourceVersionId===resource.versionId?session.active:null;
  const saved=notes.find(n=>n.id===session.noteId);
  const revision=saved?.revisions.find(r=>r.revision===saved.currentRevision);
  const selectedQuote=anchor&&quote(anchor);
  const draft=anchor&&session.drafts.find(d=>sameReadingLocation(d.anchor,anchor));
  const body=draft?.body??'';
  const title=draft?.title??'';
  const placement=saved&&data.boardNodes.find(n=>n.projectId===projectId&&n.boardId===boardId&&n.ref.kind==='note'&&n.ref.id===saved.id);
  const others=session.drafts.filter(d=>!anchor||!sameReadingLocation(d.anchor,anchor));
  const params=new URLSearchParams({projectId,focusNodeId:node.id});
  if(boardId)params.set('boardId',boardId);
  if(position.page)params.set('page',String(position.page));
  if(position.view)params.set('view',position.view);
  if(position.paragraphId)params.set('paragraphId',position.paragraphId);
  if(anchor&&data.anchors.some(a=>a.id===anchor.id))params.set('anchorId',anchor.id);
  if(anchor?.kind==='text'){
    params.set('paragraphId',anchor.paragraphId);
    const passage=paperParagraphs(resource.id).find(p=>p.id===anchor.paragraphId);
    if(passage){params.set('page',String(passage.page));params.set('view','text');}
  }
  if(anchor?.kind==='pdf'){params.set('page',String(anchor.page));params.set('view','pdf');}

  useLayoutEffect(()=>{
    if(!focusSelection.current)return;
    focusSelection.current=false;
    const target=bodyField.current??panel.current;
    target?.focus({preventScroll:true});
    panel.current?.scrollIntoView({block:'nearest'});
  },[anchor?.id,saved?.id]);

  function select(a:SourceAnchor,requestedNoteId?:string|null) {
    const existing=requestedNoteId===null?undefined:requestedNoteId??notes.find(n=>n.revisions.find(r=>r.revision===n.currentRevision)?.anchorIds.includes(a.id))?.id;
    if(!existing&&(readonly||!readable))return;
    setFailed(false);
    focusSelection.current=!document.activeElement?.closest('[data-handle],[data-keyboard-selection]');
    if(list.current)list.current.open=false;
    setPosition(p=>{
      if(a.kind==='pdf')return {...p,page:a.page,view:'pdf',paragraphId:undefined};
      if(a.kind==='text')return {...p,paragraphId:a.paragraphId,view:'text',page:paperParagraphs(resource.id).find(x=>x.id===a.paragraphId)?.page};
      return p;
    });
    setSession(s=>({...s,active:a,noteId:existing}));
  }
  function dismiss(){
    setFailed(false);
    setSession(s=>({...s,active:null,noteId:undefined}));
  }
  function write(field:'body'|'title',value:string) {
    if(!anchor)return;
    setSession(s=>{
      const previous=s.drafts.find(d=>sameReadingLocation(d.anchor,anchor));
      const next={anchor,body:previous?.body??'',title:previous?.title??'',[field]:value};
      const drafts=s.drafts.filter(d=>!sameReadingLocation(d.anchor,anchor));
      if(next.body||next.title)drafts.push(next);
      return {...s,drafts};
    });
  }
  function save(destination:'library'|'board') {
    if(!anchor||readonly||!readable)return;
    let result:ReturnType<typeof saveBoardExcerpt>|undefined;
    if(!boardCommit(d=>{
      result=saveBoardExcerpt(d,node,resource,anchor,{title,body},destination,occupied,saved?.id);
    },'')){setFailed(true);return;}
    if(!result)return;
    setFailed(false);
    const {ref,placed,anchor:stored}=result;
    setSession(s=>({...s,active:placed?null:stored,noteId:placed?undefined:ref.id,
      drafts:s.drafts.filter(d=>!sameReadingLocation(d.anchor,anchor))}));
    if(placed)onPlaced(placed);
  }
  function rememberPage(page:number,paragraphId?:string) {
    setPosition(p=>p.page===page&&p.paragraphId===paragraphId?p:{...p,page,paragraphId});
    setSession(s=>{
      const previous=s.active;
      const moved=previous?.kind==='pdf'&&previous.page!==page||previous?.kind==='text'&&paragraphId&&previous.paragraphId!==paragraphId;
      return moved?{...s,active:null,noteId:undefined}:s;
    });
  }

  return <section className="focus-resource" aria-label="资料卡" data-readonly={readonly} data-demo={resource.isDemo}>
    <header className="focus-reading-head">
      {showTitle&&<h2 className="focus-resource-title">{boardResourceTitle(resource)}</h2>}
      <Link className="focus-resource-full" to={'/resources/'+encodeURIComponent(resource.id)+'/read?'+params}>全屏阅读 <span aria-hidden="true">↗</span></Link>
    </header>
    <div className="focus-resource-reading">
      <ResourceViewer resourceId={resource.id} boardReading={{readOnly:readonly,noteIds:notes.map(n=>n.id)}} initialPage={position.page}
        initialParagraphId={position.paragraphId} paperView={position.view} mediaSelection={readonly&&!saved?null:anchor}
        onPageChange={rememberPage} onPaperViewChange={view=>{dismiss();setPosition({view});}}
        textActionLabel="摘录选段" onAnchor={select}/>
    </div>
    {anchor&&(saved||readable&&!readonly)&&<div className="board-reading-clip" ref={panel} tabIndex={-1} aria-label="当前摘录"
      onKeyDown={e=>{
        if(!saved&&e.key==='Enter'&&(e.metaKey||e.ctrlKey)&&!e.nativeEvent.isComposing){
          e.preventDefault();save('board');
        }
      }}>
      <div className="board-clip-heading"><strong>{saved?'已保存的摘录':selectionLabel(anchor)}</strong>
        <button type="button" onClick={dismiss} title="收起摘录" aria-label="收起摘录">×</button></div>
      {saved?.title&&<h3 className="board-clip-title">{saved.title}</h3>}
      {selectedQuote&&<blockquote>{selectedQuote}</blockquote>}
      {!saved&&<label className="board-clip-title-field">卡片标题（可选）
        <input value={title} onChange={e=>write('title',e.target.value)}/>
      </label>}
      {saved?revision?.body&&<p className="board-clip-body">{revision.body}</p>:
        <label className="board-clip-field">笔记正文
          <textarea ref={bodyField} placeholder="写下你对这处材料的观察…" rows={2} value={body}
            onChange={e=>write('body',e.target.value)}/>
        </label>}
      {failed&&<p role="alert">{error||'保存失败，草稿已保留。'}</p>}
      <div className="board-clip-actions">
        {saved&&!readonly&&<Link className="board-clip-edit" preserveContext to={'/me/notes/'+encodeURIComponent(saved.id)+'?projectId='+encodeURIComponent(projectId)}>编辑笔记</Link>}
        {!readonly&&!saved&&<button type="button" onClick={()=>save('library')}>保存摘录</button>}
        {placement?<button type="button" onClick={()=>onPlaced(placement)}>定位卡片</button>:
          !readonly&&readable&&<button className="primary" type="button" onClick={()=>save('board')}>放到白板</button>}
      </div>
    </div>}
    {(notes.length>0||(!readonly&&others.length>0))&&<details className="focus-resource-excerpts" ref={list}>
      <summary>此资料的摘录（{notes.length}）{!readonly&&others.length>0&&<small> · {others.length} 条草稿</small>}</summary>
      <ul>
        {!readonly&&others.map(item=><li key={item.anchor.id}><button type="button" onClick={()=>select(item.anchor,null)}>继续草稿 · {item.title?.trim()||item.body}</button></li>)}
        {notes.map(n=>{
          const rev=n.revisions.find(r=>r.revision===n.currentRevision);
          const source=data.anchors.find(a=>rev?.anchorIds.includes(a.id)&&a.resourceId===resource.id&&a.resourceVersionId===resource.versionId);
          return source&&<li key={n.id}><button type="button" onClick={()=>select(source,n.id)}>{noteLinkLabel(n.title,rev?.body||quote(source)||selectionLabel(source))}</button></li>;
        })}
      </ul>
    </details>}
  </section>;
}
