import {useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import type {AppData,BoardNode,ObjectRef,Resource,SourceAnchor} from '../contracts/domain';
import {assertWritable,canRead,uid,useApp} from './store';
import {SourceImage} from './BoardNoteDetail';
import {boardResourceTitle} from './presentation';
import {placeSourceNote,projectSourceNotes} from './board-observations';
import {readingCardRef} from './reading-card';
import {makeTextSelection} from './text-anchors';
import type {BoardRect} from './board-geometry';
import {hasStudySource} from './featured';
import {saveWorkspaceText} from './workspace-cards';
import {SourceLink,useDraft} from './ui';
import Icon from './WorkspaceIcon';
import EditableNoteTitle from './EditableNoteTitle';

export function QuickNoteHeader({title,expand,close,rename}:{title:string;expand?:()=>void;close:()=>void;rename?:(title:string)=>boolean}) {
  return <header className="quick-note-header">
    {rename?<EditableNoteTitle level={2} title={title} save={rename}/>:<h2>{title}</h2>}
    {expand&&<button type="button" aria-label="打开完整卡片" title="打开完整卡片" onClick={expand}><Icon name="expand" size={16}/></button>}
    <button type="button" aria-label="收起卡片" title="收起卡片 (Esc)" onClick={close}><Icon name="close" size={17}/></button>
  </header>;
}

export function QuickNoteForm({body,change,finish,preview,source,problem,context,label,action='完成',blocked=false}:{
  body:string;change:(body:string)=>void;finish:()=>void;preview?:ReactNode;source?:ReactNode;problem?:ReactNode;context?:ReactNode;label?:string;action?:string;blocked?:boolean;
}) {
  const input=useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(()=>{
    const field=input.current;
    if(field)field.setSelectionRange(field.value.length,field.value.length);
  },[]);
  return <form className="quick-note-form" aria-label="快速笔记" onSubmit={e=>{e.preventDefault();if(!blocked)finish();}}>
    {context}
    <div className="quick-note-page">
      {preview}
      <label className="quick-note-field">{label&&<span>{label}</span>}
      <textarea ref={input} data-initial-focus="" rows={4} aria-label="卡片正文" placeholder="写下笔记…" value={body}
        onChange={e=>change(e.target.value)} onKeyDown={e=>{
          if((e.metaKey||e.ctrlKey)&&e.key==='Enter'&&!e.nativeEvent.isComposing){
            e.preventDefault();if(!blocked)finish();
          }
        }}/></label>
    </div>
    {problem&&<div className="quick-note-problem" role="alert">{problem}</div>}
    <footer className="quick-note-footer">{source}<button type="submit" className="quick-note-done" disabled={blocked}
      title={action+' (⌘/Ctrl + Enter)'}>{action}</button></footer>
  </form>;
}

export function QuickNoteSources({data,node,anchorIds}:{data:AppData;node:BoardNode;anchorIds:string[]}) {
  if(!anchorIds.length)return null;
  return <div className="quick-note-links">{anchorIds.map((id,index)=>{
    const anchor=data.anchors.find(a=>a.id===id);
    const source=anchor&&data.resources.find(r=>r.id===anchor.resourceId&&canRead(data,{kind:'resource',id:r.id}));
    const label=source?boardResourceTitle(source):'来源 '+(index+1);
    return <SourceLink key={id} boardProjectId={node.projectId} boardNodeId={node.id} anchorId={id}>{label}</SourceLink>;
  })}</div>;
}

export function QuickNotePreview({data,anchorIds,body,title}:{data:AppData;anchorIds:string[];body:string;title:string}) {
  const anchor=data.anchors.find(a=>a.id===anchorIds[0]);
  if(!anchor||!canRead(data,{kind:'resource',id:anchor.resourceId}))return null;
  const quote=anchor.kind==='text'?anchor.quote:anchor.kind==='pdf'?anchor.selection?.quote:undefined;
  if(quote&&quote.trim()!==body.trim()&&quote.trim()!==title.trim())return <blockquote className="quick-note-quote" aria-label="摘录原文">{quote}</blockquote>;
  if(anchor.kind!=='image')return null;
  const source=data.resources.find(r=>r.id===anchor.resourceId&&r.versionId===anchor.resourceVersionId);
  const image=source&&data.contents.find(c=>c.id===source.contentId&&c.resourceId===source.id&&c.versionId===source.versionId);
  return source&&image?.kind==='image'?<SourceImage resource={source} content={image} anchor={anchor}/>:null;
}

type ResourceDraft={body:string;paragraphId?:string;noteId?:string;revision?:number};
type ResourceDraftProps={resource:Resource;node:BoardNode;occupied:BoardRect[];onPlaced:(node:BoardNode)=>void;boardCommit:(recipe:(d:AppData)=>void,message?:string)=>boolean};
function resourceDraftKey(userId:string|null,projectId:string,resource:Resource) {
  return ['board-quick',userId,projectId,resource.id,resource.versionId].join(':');
}
export function LegacyResourceDraft({resource,node,occupied,onPlaced,boardCommit}:ResourceDraftProps) {
  const [open,setOpen]=useState(false);
  const {data,error,review}=useApp();
  const {projectId}=node;
  const related=projectSourceNotes(data,projectId,resource);
  const draftKey=resourceDraftKey(data.session.userId,projectId,resource)+(node.sourcePage?':'+node.sourcePage:'');
  const [draft,setDraft,clear]=useDraft<ResourceDraft|null>(draftKey,null);
  const [failed,setFailed]=useState(false);
  const readable=hasStudySource(data,resource)&&!review.includes('source-missing');
  const content=readable?
    data.contents.find(c=>c.id===resource.contentId&&c.resourceId===resource.id&&c.versionId===resource.versionId):undefined;
  const paragraphs=content?.kind==='text'?content.paragraphs.filter(p=>p.text.trim()):[];
  // Older drafts referred to the whole resource, or to a particular already-saved note.
  const wholeDraft=!!draft&&!('paragraphId' in draft)&&!!draft.body;
  const paragraph=wholeDraft?undefined:paragraphs.find(p=>p.id===draft?.paragraphId)??paragraphs[0];

  const scope=paragraph?'对本段的观察':!readable?'对资料条目的观察':resource.mediaType==='image'?'对这张图的观察':'对这份资料的观察';
  const legacy=draft?.noteId?related.find(n=>n.id===draft.noteId):undefined;
  const conflict=!!draft?.noteId&&(!legacy||legacy.currentRevision!==draft.revision);
  function change(body:string){
    setDraft(previous=>previous?{...previous,body}:{body,paragraphId:paragraph?.id});
    setFailed(false);
  }
  function place() {
    if(!draft?.body.trim()||conflict)return;
    let placed:BoardNode|undefined;
    const ok=boardCommit(d=>{
      const project=assertWritable(d,projectId);
      const source=d.boardNodes.find(n=>n.id===node.id&&n.projectId===projectId&&n.boardId===node.boardId&&n.ref.kind==='resource'&&n.ref.id===resource.id);
      if(!source||!canRead(d,source.ref)||!d.resources.some(r=>r.id===resource.id&&r.versionId===resource.versionId))throw Error('资料已变更，请重新打开。');
      let ref:ObjectRef;
      if(draft.noteId){
        const existing=projectSourceNotes(d,projectId,resource).find(n=>n.id===draft.noteId);
        if(!existing)throw Error('这条笔记已移走，请重新打开资料。');
        ref={kind:'note' as const,id:existing.id};
        if(existing.currentRevision!==draft.revision)throw Error('这条笔记已有新版本。');
        saveWorkspaceText(d,ref,existing.title,draft.body,new Date().toISOString());
      } else {
        const origin={id:uid('anchor'),resourceId:resource.id,resourceVersionId:resource.versionId,isDemo:resource.isDemo};
        const selected=paragraph&&makeTextSelection(paragraphs,paragraph.id,0,paragraph.id,paragraph.text.length);
        const anchor:SourceAnchor=node.sourcePage?{...origin,kind:'pdf',page:node.sourcePage}:selected?{...origin,kind:'text',...selected}:content?.kind==='image'?
          {...origin,kind:'image',x:0,y:0,width:1,height:1}:{...origin,kind:'record',label:readable?'整份资料':'资料条目'};
        ref=readingCardRef(d,projectId,resource,anchor,{title:'',body:draft.body,type:'observation',ai:false,quickResourceId:resource.id});
      }
      placed=placeSourceNote(d,source,ref,occupied);
      project.updatedAt=new Date().toISOString();
    },'');
    if(!ok||!placed){setFailed(true);return;}
    clear();setDraft(null);
    onPlaced(placed);
  }
  if(!draft||(!open&&!draft.body.trim()))return null;
  return <details className="focus-resource-excerpts" open={open} onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary>继续上次草稿</summary>
    {open&&<QuickNoteForm body={draft.body} change={change} finish={place} label={legacy?'继续编辑「'+legacy.title+'」':scope}
      context={paragraph&&<blockquote className="quick-note-quote">{paragraph.text}</blockquote>} action="保存到白板" blocked={!draft.body.trim()||conflict}
      problem={conflict?<><span>草稿对应的笔记已有新版本。</span> <button type="button" onClick={()=>setDraft({body:draft.body,paragraphId:paragraph?.id})}>将草稿另存为新笔记</button></>:failed&&error}/>}
  </details>;
}
