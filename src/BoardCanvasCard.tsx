import Icon from './WorkspaceIcon';
import {TypeIcon} from './NetworkIcons';
import {useRef,type KeyboardEvent,type ReactNode} from 'react';
import type {AppData, BoardNode, BoardCardColor, Idea} from '../contracts/domain';
import {assertWritable,canRead} from './store';
import {saveWorkspaceText} from './workspace-cards';
import EditableNoteTitle from './EditableNoteTitle';
import {MaterialImage} from './BoardMaterials';
import {boardNoteFace} from './board-note-face';
import {SourceImage} from './BoardNoteDetail';
import {ideaTitleFromBody} from './board-idea-text';
import {SourceLink} from './ui';
import {boardResourceTitle} from './presentation';
import {featuredMaterial} from './featured';
import {boardTextPreview} from './board-materials';
import {craftBookId,craftPages} from './craft-book';

export const boardCardColors:{id?:BoardCardColor;label:string;background:string}[]=[
  {label:'默认色',background:'#ffffff'}, {id:'yellow',label:'浅黄色',background:'#fff4ce'},
  {id:'green',label:'浅绿色',background:'#e1f2e5'}, {id:'blue',label:'浅蓝色',background:'#e1edff'},
  {id:'purple',label:'浅紫色',background:'#eee7fc'}, {id:'pink',label:'浅粉色',background:'#fae5e8'}
];
const minCardWidth=160,maxCardWidth=2400;
const clampWidth=(width:number)=>Math.max(minCardWidth,Math.min(maxCardWidth,Math.round(width)));

export const ideaLabels: Record<Idea['type'],string>={question:'研究问题',tentative_claim:'待验证观点',memo:'备忘',summary:'汇总卡片'};

interface Props {
  data:AppData;
  node:BoardNode;
  title:string;
  selected:boolean;
  zoom:number;
  onResize?:(width:number|null,commit?:boolean)=>void;
  position:{x:number;y:number};
  onSelect:(shift:boolean)=>void;
  onMenu:(x:number,y:number)=>void;
  onMove:(dx:number,dy:number)=>void;
  onRemove:()=>void;
  onOpenSource:()=>void;
  onOpenCard:()=>void;
  onEditCard:()=>void;
  boardCommit?:(recipe:(d:AppData)=>void,message?:string)=>boolean;
  children?:ReactNode;
  connectionTarget?:boolean;
}

export default function BoardCanvasCard({data,node,title:nodeTitle,selected,position,zoom,onResize,onSelect,onMenu,onMove,onRemove,onOpenSource,onOpenCard,onEditCard,boardCommit,children,connectionTarget}:Props) {
  const {ref}=node;
  const resize=useRef<{id:number;x:number;width:number;zoom:number}|null>(null);
  const visibleColor=node.color && boardCardColors.find(color=>color.id===node.color)?.background;
  function cancelResize(){
    if(resize.current){resize.current=null;onResize?.(null);}
  }
  const resource=ref.kind==='resource'&&canRead(data,ref)?data.resources.find(item=>item.id===ref.id):undefined;
  const note=ref.kind==='note'?boardNoteFace(data,ref):undefined;
  const idea=ref.kind==='idea' && canRead(data,ref)?data.ideas.find(item=>item.id===ref.id):undefined;
  const page=resource?.id===craftBookId&&node.sourcePage?craftPages[node.sourcePage-1]:undefined;
  const title=page?.title??note?.title??(resource||idea?nodeTitle:'来源不可访问');
  const accessibleTitle=title||'无标题笔记';
  function renameNote(next:string,original:string) {
    if(!boardCommit||!note)return false;
    return boardCommit(d=>{
      const project=assertWritable(d,node.projectId);
      const saved=d.notes.find(n=>n.id===ref.id&&n.ownerId===d.session.userId&&!n.trashedAt);
      const version=saved?.revisions.find(r=>r.revision===saved.currentRevision);
      if(!saved||!version||!d.boardNodes.some(n=>n.id===node.id&&n.ref.id===saved.id)||
        (ref.revision!==undefined&&ref.revision!==saved.currentRevision)||boardNoteFace(d,ref)?.title!==original)
        throw Error('这张笔记已更新，请重新打开后修改标题。');
      const now=new Date().toISOString();
      saveWorkspaceText(d,ref,next,version.body,now);
      project.updatedAt=now;
    },'');
  }
  const anchor=note?.source?.anchor;
  const source=note?.source?.resource;
  const crop=note?.available&&source&&anchor?.kind==='image'?data.contents.find(item=>item.kind==='image'&&
    item.id===source.contentId&&item.resourceId===source.id&&item.versionId===anchor.resourceVersionId):undefined;
  const showImage=resource && (resource.mediaType==='image' || resource.mediaType==='video' && featuredMaterial(resource));
  const diagram=resource?.isDemo && showImage?data.contents.find(c=>c.id===resource.contentId && c.resourceId===resource.id && c.versionId===resource.versionId):undefined;
  const resourceCredit=resource && [
    resource.isDemo?'演示资料':undefined,
    resource.access==='metadata_only'?'仅目录':resource.access==='restricted'?'受限资料':undefined,
    ...(page?[nodeTitle,'第 '+page.order+' 页']:[resource.authors?.join('、'),resource.sourceDate])
  ].filter(Boolean).join(' · ');
  const question=idea?.type==='question'||(idea?.type==='memo'&&/[？?]$/.test(title.trim()));
  const ideaPreview=idea&&!question?boardTextPreview(title,idea.body):'';
  const derivedIdea=idea?.type==='memo'&&title===ideaTitleFromBody(idea.body);
  const preview=note?.body??(derivedIdea&&ideaPreview.startsWith(title)?ideaPreview.slice(title.length).trimStart():ideaPreview);

  function onKey(event:KeyboardEvent<HTMLElement>) {
    if (event.target!==event.currentTarget) return;
    if (event.key==='ContextMenu' || (event.key==='F10' && event.shiftKey)) {
      event.preventDefault();
      const rect=event.currentTarget.getBoundingClientRect();
      onMenu(rect.left+24,rect.top+30);
    } else if (event.key==='Enter') {
      event.preventDefault();
      if(event.ctrlKey||event.metaKey)onOpenCard();else if(event.shiftKey)onSelect(true);else onEditCard();
    } else if (event.key.startsWith('Arrow')) {
      event.preventDefault();
      onMove(event.key==='ArrowLeft'?-24:event.key==='ArrowRight'?24:0,event.key==='ArrowUp'?-24:event.key==='ArrowDown'?24:0);
    } else if (event.key==='Delete'||event.key==='Backspace') {
      event.preventDefault();event.stopPropagation();onRemove();
    }
  }

  return <article tabIndex={0} role="button" aria-label={'选择节点 '+accessibleTitle} aria-pressed={selected} aria-keyshortcuts="Enter Control+Enter Meta+Enter Space"
    className={['board-node',ref.kind,idea?.summary?'summary-node':'',selected?'selected':''].join(' ')}
    data-connect-target={connectionTarget||undefined} data-node-id={node.id} data-testid={'board-node-'+node.id}
    style={{left:position.x,top:position.y,width:node.width,backgroundColor:visibleColor}}
    onDoubleClick={event=>{if(!(event.target as Element).closest('button,a')){event.stopPropagation();onEditCard();}}}
    onClick={event=>{if(event.ctrlKey||event.metaKey)onOpenCard();else onSelect(event.shiftKey);}} onKeyDown={onKey}
    onContextMenu={event=>{event.preventDefault();onMenu(event.clientX,event.clientY);}}>
    {children}
    {showImage&&<MaterialImage resource={resource} diagram={diagram?.kind==='image'?diagram:undefined}/>}
    <header>
      {(resource||note||idea)&&<TypeIcon type={resource?.mediaType??(note?'note':'idea')} size={16}/>}
      {note?.current&&boardCommit?<EditableNoteTitle level={3} title={title} save={renameNote}/>:<h3>{title}</h3>}
      <button className="node-actions" aria-label={'卡片操作 '+accessibleTitle} aria-haspopup="menu" onClick={event=>{
        event.stopPropagation();const rect=event.currentTarget.getBoundingClientRect();onMenu(rect.left,rect.bottom);
      }}><Icon name="more" size={18}/></button>
      <button type="button" className="board-card-open" onClick={event=>{event.stopPropagation();onEditCard();}}>打开</button>
    </header>
    {resourceCredit&&<small className="board-resource-credit">{resourceCredit}</small>}
    {preview&&<p className="board-text-preview">{preview}</p>}
    {note?.hasAnchor && <div className="board-card-source" onClickCapture={event=>{
      if ((event.target as Element).closest('a') && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) onOpenSource();
    }} onClick={event=>{if((event.target as Element).closest('a'))event.stopPropagation();}}>
      {source&&anchor?.kind==='image'&&crop?.kind==='image'&&<SourceImage resource={source} content={crop} anchor={anchor}/>}
      {note.quote&&<blockquote className="board-quote-text" aria-label="引用原文">{note.quote}</blockquote>}
      {anchor&&source?<SourceLink boardProjectId={node.projectId} boardNodeId={node.id} anchorId={anchor.id}>
        <span className="board-quote-credit">{boardResourceTitle(source)} · {note.location}</span>
      </SourceLink>:<small className="board-quote-credit">来源暂不可访问</small>}
    </div>}
    {onResize&&<button type="button" className="board-resize-handle" role="slider" aria-label={'调整卡片宽度 '+accessibleTitle}
      aria-orientation="horizontal" aria-valuemin={minCardWidth} aria-valuemax={maxCardWidth} aria-valuenow={Math.round(node.width)}
      aria-valuetext={Math.round(node.width)+' 像素'} title="拖动调整卡片宽度，或使用方向键"
      onPointerDown={event=>{
        if(event.button!==0||!event.isPrimary)return;
        event.stopPropagation();event.preventDefault();
        event.currentTarget.focus({preventScroll:true});event.currentTarget.setPointerCapture(event.pointerId);
        resize.current={id:event.pointerId,x:event.clientX,width:node.width,zoom};
      }}
      onPointerMove={event=>{
        const drag=resize.current;
        if(drag?.id===event.pointerId)onResize(clampWidth(drag.width+(event.clientX-drag.x)/drag.zoom));
      }}
      onPointerUp={event=>{
        const drag=resize.current;
        if(drag?.id!==event.pointerId)return;
        resize.current=null;
        if(event.clientX===drag.x)onResize(null);
        else onResize(clampWidth(drag.width+(event.clientX-drag.x)/drag.zoom),true);
      }}
      onLostPointerCapture={cancelResize} onPointerCancel={cancelResize}
      onClick={event=>event.stopPropagation()}
      onKeyDown={event=>{
        if(event.key==='Escape'){event.preventDefault();event.stopPropagation();cancelResize();return;}
        if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
        event.stopPropagation();event.preventDefault();
        const step=event.shiftKey?40:10;
        const width=event.key==='Home'?minCardWidth:event.key==='End'?maxCardWidth:node.width+(event.key==='ArrowRight'?step:-step);
        onResize(clampWidth(width),true);
      }}><svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="m2 9 7-7m-2 7 2-2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg></button>}
  </article>;
}
