import {useState} from 'react';
import type {AppData,BoardNode,ObjectRef} from '../contracts/domain';
import {QuickNoteForm,QuickNoteHeader,QuickNoteSources,QuickNotePreview} from './BoardQuickNote';
import {ideaTitleFromBody} from './board-idea-text';
import {BoardNoteSources} from './BoardNoteDetail';
import {SummaryProvenance} from './BoardSummary';
import {assertWritable,canRead,useApp} from './store';
import {useDraft} from './ui';
import {cardKey,displayCardBody,isWorkspaceCardTrashed,saveWorkspaceText} from './workspace-cards';
import './BoardFocusWriting.css';

type CardText={title:string;body:string;revision?:number};
type WritingDraft={title:string;body:string;base:CardText};
type Save=(recipe:(d:AppData)=>void,message?:string)=>boolean;
interface Props {
  node:BoardNode;
  projectId:string;
  boardId?:string;
  readonly:boolean;
  finishQuick?:()=>void;
  expandQuick?:()=>void;
  onLocate:(nodeId:string)=>void;
  boardCommit:Save;
}

function cardContents(data:AppData,ref:ObjectRef) {
  if(!canRead(data,ref)||isWorkspaceCardTrashed(data,ref))return;
  if(ref.kind==='idea'){
    const idea=data.ideas.find(i=>i.id===ref.id);
    if(idea)return {title:idea.title,body:idea.body,idea,revision:undefined,previous:false,anchorIds:[]};
  }
  if(ref.kind==='note'){
    const note=data.notes.find(n=>n.id===ref.id);
    const rev=note?.revisions.find(r=>r.revision===(ref.revision??note.currentRevision));
    if(note&&rev)return {title:note.title,body:rev.body,idea:undefined,revision:rev.revision,
      previous:rev.revision!==note.currentRevision,anchorIds:rev.anchorIds};
  }
}

function sameText(a:CardText,b:CardText) {
  return a.title===b.title&&a.body===b.body&&a.revision===b.revision;
}

export default function BoardFocusWriting(props:Props) {
  const {node,projectId,boardId,readonly,onLocate,boardCommit}=props;
  const {data,error}=useApp();
  const saved=cardContents(data,node.ref);
  const [draft,setDraft,clearDraft]=useDraft<WritingDraft|null>('board-focus:'+data.session.userId+':'+cardKey(node.ref),null);
  const [failed,setFailed]=useState(false);
  if(!saved)return <p>这张卡片的内容暂不可用。</p>;
  const editable=!readonly&&!saved.previous&&(!saved.idea||data.projects.some(p=>p.id===saved.idea.projectId&&p.status==='active'));
  const text=editable&&draft?draft:saved;
  const dirty=!!draft&&(draft.title!==saved.title||draft.body!==saved.body);
  const missingTitle=node.ref.kind==='idea'&&!text.title.trim();
  const conflict=editable&&dirty&&draft&&!sameText(draft.base,saved);
  function change(field:'title'|'body',value:string) {
    if(!saved||!editable)return;
    const base={title:saved.title,body:saved.body,revision:saved.revision};
    setDraft(old=>{
      const hasEdits=old&&(old.title!==saved.title||old.body!==saved.body);
      return {...(hasEdits?old:{...base,base}),[field]:value};
    });
    setFailed(false);
  }
  function reset() {
    setDraft(null);clearDraft();setFailed(false);
  }
  function save() {
    if(!editable||!draft||!dirty||missingTitle||conflict)return;
    const ok=boardCommit(d=>{
      const project=assertWritable(d,projectId);
      const current=cardContents(d,node.ref);
      if(!current||current.previous||!sameText(draft.base,current))throw Error('卡片已更新，请重新查看保存的版本。');
      const now=new Date().toISOString();
      const followsFirstLine=props.finishQuick&&current.idea?.type==='memo'&&draft.title===current.title&&
        current.title===ideaTitleFromBody(current.body);
      const title=followsFirstLine?ideaTitleFromBody(draft.body)||draft.title:draft.title;
      saveWorkspaceText(d,node.ref,title,draft.body,now);
      project.updatedAt=now;
    },props.finishQuick?'':'卡片已保存');
    if(ok){reset();props.finishQuick?.();}else setFailed(true);
  }
  if(props.finishQuick){
    const links=<QuickNoteSources data={data} node={node} anchorIds={saved.anchorIds}/>;
    const header=<QuickNoteHeader title={text.title} close={props.finishQuick} expand={props.expandQuick}
      rename={editable&&node.ref.kind==='note'?value=>{change('title',value);return true;}:undefined}/>;
    if(!editable)return <>{header}<div className="quick-note-readonly"><small>只读{saved.previous?' · 第 '+saved.revision+' 版':''}</small><p>{displayCardBody(saved.body)}</p>{links}</div></>;
    return <>{header}<QuickNoteForm body={text.body} change={value=>change('body',value)}
      finish={dirty?save:props.finishQuick} blocked={!!conflict||missingTitle}
      source={links} label={saved.anchorIds.length?'我的笔记':undefined} preview={<QuickNotePreview data={data} anchorIds={saved.anchorIds} body={text.body} title={text.title}/>}
      problem={conflict?<><span>卡片已有新版本。</span> <button type="button" onClick={reset}>载入已保存内容</button></>
        :missingTitle?'请在完整卡片里填写标题。':failed&&(error||'保存失败，草稿已保留。')}/></>;
  }
  const sources=<BoardNoteSources data={data} projectId={projectId} nodeId={node.id} anchorIds={saved.anchorIds} visibleText={[text.title,text.body]}/>;
  return <article className="board-focus-writing" aria-label={node.ref.kind==='note'?'笔记':'研究卡片'}>
    {editable?<form aria-label="编辑卡片" onSubmit={e=>{e.preventDefault();save();}}
      onKeyDown={e=>{if((e.metaKey||e.ctrlKey)&&e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();save();}}}>
      <input className="focus-writing-title" aria-label="卡片标题" value={text.title} required={node.ref.kind==='idea'}
        onChange={e=>change('title',e.target.value)} placeholder="卡片标题"/>
      {sources}
      <label className="focus-writing-body">{saved.anchorIds.length>0&&<span>笔记</span>}
        <textarea data-initial-focus="" aria-label="卡片正文" value={text.body} rows={7}
          placeholder="写下你的观察或想法…" onChange={e=>change('body',e.target.value)}/>
      </label>
      {(dirty||failed)&&<div className="focus-writing-actions">
        {conflict?<><span role="alert">这张卡片已有新版本。</span><button type="button" onClick={reset}>载入已保存内容</button></>
          :failed?<span role="alert">{error||'保存失败，草稿已保留。'}</span>
          :dirty?<small>尚未保存</small>:null}
        <button className="primary" disabled={!dirty||missingTitle||!!conflict}>保存卡片</button>
      </div>}
    </form>:<>
      <h2>{saved.title}</h2>
      {saved.previous&&<p className="focus-writing-version">笔记第 {saved.revision} 版 · 只读</p>}
      {sources}
      {saved.body.trim()&&saved.body.trim()!==saved.title.trim()&&<p className="board-observation">{displayCardBody(saved.body)}</p>}
    </>}
    {saved.idea?.summary&&<SummaryProvenance data={data} idea={saved.idea} projectId={projectId} boardId={boardId} onLocate={onLocate}/>}
  </article>;
}
