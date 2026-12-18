import {useMemo,useState} from 'react';
import type {ObjectRef} from '../contracts/domain';
import {Link,SourceLink,nav,useLocation} from './ui';
import {anchorLabel,placeNode,uid,useApp} from './store';
import {noteLinkLabel,projectTitle} from './presentation';
import {cardLocations,whiteboardPath} from './whiteboards';
import {canvasUrl} from './workbench-navigation';
import {MaterialImage} from './BoardMaterials';
import {hasStudySource} from './featured';
import {CardBlocks,WorkspaceCardEditor} from './WorkspaceCardEditor';
import {anchorQuote,cardKey,cardMentions,createTag,displayCardBody,isWorkspaceCardTrashed,newWorkspaceNote,ownTags,sameCard,saveWorkspaceText,toggleCardTag,updateCardTrash,workspaceCards,type WorkspaceCard} from './workspace-cards';
import './CardWorkspace.css';
import TagDatabase from './TagDatabase';

export type CardApp='library'|'inbox'|'journal'|'highlights'|'tags';
const trashUrl='/me/workspace/library?section=trash';
const appNames:Record<CardApp,string>={library:'卡片库',inbox:'收件箱',journal:'日记',highlights:'摘录',tags:'标签'};
interface DetailProps {
  cardRef:ObjectRef;projectId?:string;boardId?:string;onOpenCard?:(ref:ObjectRef)=>void;
}
function CardTags({card}:{card:WorkspaceCard}) {
  const {data,commit}=useApp();
  const [open,setOpen]=useState(false),[name,setName]=useState('');
  const tags=ownTags(data);
  const assigned=tags.filter(tag=>tag.cards.some(ref=>sameCard(card.ref,ref)));
  function toggle(id:string){commit(d=>toggleCardTag(d,id,card.ref));}
  return <div className="cw-card-tags">
    <div className="cw-tags-line">{assigned.map(tag=><span key={tag.id} className="cw-chip"># {tag.name}</span>)}
      <button className="cw-subtle" aria-expanded={open} onClick={()=>setOpen(!open)}>＋ 标签</button></div>
    {open&&<div className="cw-tag-picker">
      {tags.map(tag=><label key={tag.id}><input type="checkbox" checked={assigned.some(t=>t.id===tag.id)}
        onChange={()=>toggle(tag.id)}/>{tag.name}</label>)}
      <form onSubmit={event=>{event.preventDefault();if(name.trim()&&commit(d=>{
        const tag=createTag(d,uid('tag'),name);
        if(!tag.cards.some(ref=>sameCard(ref,card.ref)))toggleCardTag(d,tag.id,card.ref);
      }))setName('');}}><input aria-label="新标签名" value={name} onChange={e=>setName(e.target.value)} placeholder="新标签名"/>
        <button disabled={!name.trim()}>添加</button></form></div>}
  </div>;
}

function BoardPlacement({card,projectId,boardId}:{card:WorkspaceCard;projectId?:string;boardId?:string}) {
  const {data,commit}=useApp();
  const destinations=data.projects.filter(p=>p.ownerId===data.session.userId&&p.status==='active').flatMap(project=>{
    const root={title:projectTitle(project),projectId:project.id,boardId:undefined as string|undefined};
    return [root,...(data.whiteboards??[]).filter(b=>b.projectId===project.id).map(b=>({projectId:project.id,boardId:b.id,
      title:whiteboardPath(data,project.id,b.id).map(part=>part.title).join(' / ')}))];
  });
  const [selected,setSelected]=useState('');
  const key=(p:string,b?:string)=>JSON.stringify([p,b]);
  const current=destinations.find(v=>key(v.projectId,v.boardId)===selected)||
    destinations.find(v=>v.projectId===projectId&&v.boardId===boardId)||destinations[0];
  const placements=cardLocations(data,card.ref);
  const already=current&&placements.find(p=>p.projectId===current.projectId&&p.boardId===current.boardId);
  return <section className="cw-property"><h3>白板位置 <small>{placements.length}</small></h3>
    {placements.map(location=><Link key={location.nodeId} to={canvasUrl(location.projectId,location.boardId,location.nodeId)}>{location.title} ↗</Link>)}
    {current&&<form className="cw-buttons" onSubmit={e=>{e.preventDefault();commit(d=>placeNode(d,current.projectId,card.ref,current.boardId),'已放到白板');}}>
      <select aria-label="目标白板" value={key(current.projectId,current.boardId)} onChange={e=>setSelected(e.target.value)}>
        {destinations.map(v=><option key={key(v.projectId,v.boardId)} value={key(v.projectId,v.boardId)}>{v.title}</option>)}
      </select><button disabled={!!already}>{already?'已在白板':'添加到白板'}</button></form>}
  </section>;
}

function Detail({card,cards,projectId,boardId,onOpen}:{card:WorkspaceCard;cards:WorkspaceCard[];projectId?:string;boardId?:string;onOpen:(ref:ObjectRef)=>void}){
  const {data,commit}=useApp();
  const [editing,setEditing]=useState(false);
  const resource=card.ref.kind==='resource'?data.resources.find(r=>r.id===card.ref.id):undefined;
  const readable=hasStudySource(data,resource);
  const sourceProject=card.ref.kind==='idea'?data.projects.find(p=>p.id===data.ideas.find(i=>i.id===card.ref.id)?.projectId):undefined;
  const editable=!resource&&sourceProject?.status!=='archived';
  function save(title:string,body:string) {
    const ok=commit(d=>saveWorkspaceText(d,card.ref,title,body,new Date().toISOString()),'卡片已保存');
    if(ok)setEditing(false);return ok;
  }
  const backlinks=cards.filter(other=>cardMentions(other.body).some(ref=>sameCard(ref,card.ref)));
  const preview=resource && (resource.mediaType==='image'||resource.mediaType==='video');
  return <article className="cw-detail" aria-label="卡片内容" data-media={resource?.mediaType??card.ref.kind}>
    <div className="cw-detail-top"><span>{card.type}</span>{editable&&!editing&&<button className="cw-subtle" onClick={()=>setEditing(true)}>编辑卡片</button>}</div>
    {editing?<WorkspaceCardEditor draftKey={cardKey(card.ref)} initialTitle={card.title} initialBody={card.body} cards={cards} editing={card.ref}
      onSave={save} onCancel={()=>setEditing(false)}/>:<>
      {card.title&&<h2>{card.title}</h2>}<CardTags card={card}/>
      {preview&&resource&&<MaterialImage resource={resource}/>}
      {card.anchors.map(a=><div key={a.id} className="cw-source">{anchorQuote(a)&&<blockquote>{anchorQuote(a)}</blockquote>}
        <SourceLink anchorId={a.id}/></div>)}
      <CardBlocks body={card.body} cards={cards} onOpen={onOpen} onToggle={editable?body=>save(card.title,body):undefined}/>
      {resource&&<Link className="cw-text-link" to={'/resources/'+encodeURIComponent(resource.id)+(readable?'/read':'')}>打开{readable?'原文':'资料详情'} ↗</Link>}
    </>}
    <BoardPlacement card={card} projectId={projectId} boardId={boardId}/>
    {backlinks.length>0&&<section className="cw-property"><h3>反向链接 <small>{backlinks.length}</small></h3>
      {backlinks.map(other=><button className="cw-reference" key={cardKey(other.ref)} onClick={()=>onOpen(other.ref)}>{noteLinkLabel(other.title,other.body)}</button>)}</section>}
    {editable&&!editing&&<footer className="cw-detail-footer"><button onClick={()=>{
      if(commit(d=>updateCardTrash(d,card.ref,new Date().toISOString()),'已移入卡片回收站'))nav(trashUrl);
    }}>移入回收站</button></footer>}
  </article>;
}

export function WorkspaceCardDetail({cardRef,projectId,boardId,onOpenCard}:DetailProps) {
  const {data}=useApp();
  const cards=useMemo(()=>workspaceCards(data),[data]);
  const [related,setRelated]=useState<{from:string;to:ObjectRef}|null>(null);
  const which=related?.from===cardKey(cardRef)?related.to:cardRef;
  const card=cards.find(c=>sameCard(c.ref,which));
  return card?<Detail key={cardKey(card.ref)} card={card} cards={cards} projectId={projectId} boardId={boardId}
    onOpen={onOpenCard??(ref=>setRelated({from:cardKey(cardRef),to:ref}))}/>:<p className="cw-empty">这张卡片无法访问。</p>;
}

function localDate(date:Date) {
  return [String(date.getFullYear()),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
}
function dayName(day:string) {
  return new Date(day+'T12:00:00').toLocaleDateString('zh-CN',{year:'numeric',month:'long',day:'numeric',weekday:'long'});
}
function Journal({projectId,boardId,onOpenCard}:Omit<DetailProps,'cardRef'>){
  const {data,commit}=useApp();
  const cards=useMemo(()=>workspaceCards(data),[data]);
  const [day,setDay]=useState(()=>localDate(new Date()));
  const journal=cards.find(card=>card.journalDate===day);
  const trashed=data.notes.find(n=>n.ownerId===data.session.userId&&n.journalDate===day&&n.trashedAt);
  const dates=cards.filter(c=>c.journalDate).sort((a,b)=>b.journalDate!.localeCompare(a.journalDate!));
  function shift(offset:number){const date=new Date(day+'T12:00:00');date.setDate(date.getDate()+offset);setDay(localDate(date));}
  return <section className="cw-app cw-journal"><header className="cw-header"><h1>日记</h1>
    <div className="cw-buttons"><button onClick={()=>shift(-1)} aria-label="前一天">‹</button>
      <input type="date" aria-label="日记日期" value={day} onChange={e=>{if(e.target.value)setDay(e.target.value);}}/>
      <button onClick={()=>shift(1)} aria-label="后一天">›</button><button onClick={()=>setDay(localDate(new Date()))}>今天</button></div>
  </header><div className="cw-journal-layout">
    <div className="cw-journal-sheet">{journal?<WorkspaceCardDetail key={journal.ref.id} cardRef={journal.ref} projectId={projectId} boardId={boardId} onOpenCard={onOpenCard}/>:trashed?<><h2>{dayName(day)}</h2><p>这一天的日记已移入回收站。</p>
      <button onClick={()=>commit(d=>updateCardTrash(d,{kind:'note',id:trashed.id},null),'日记已恢复')}>恢复这篇日记</button></>:
      <><h2>{dayName(day)}</h2><WorkspaceCardEditor draftKey={'journal-'+day} key={day} initialTitle={dayName(day)} initialBody="" cards={cards}
        onSave={(title,body)=>commit(d=>{const ref=newWorkspaceNote(d,uid('journal'),new Date().toISOString(),title,body,day);
          saveWorkspaceText(d,ref,title,body,new Date().toISOString());},'日记已保存')}/></>}
    </div>{dates.length>0&&<aside className="cw-journal-dates"><h3>日记记录</h3>{dates.map(card=><button key={card.ref.id} aria-current={day===card.journalDate?'date':undefined} onClick={()=>setDay(card.journalDate!)}>{card.journalDate}</button>)}</aside>}
  </div></section>;
}

function TagManager({selected,onSelect}:{selected:string;onSelect:(id:string)=>void}) {
  const {data,commit}=useApp();
  const tags=ownTags(data);
  const [name,setName]=useState(''),[rename,setRename]=useState('');
  const current=tags.find(t=>t.id===selected);
  return <div className="cw-tag-manager"><form onSubmit={e=>{e.preventDefault();if(!name.trim())return;
    let id='';if(commit(d=>{id=createTag(d,uid('tag'),name).id;})){onSelect(id);setName('');}}}>
    <input value={name} onChange={e=>setName(e.target.value)} placeholder="新标签名" aria-label="新标签名"/>
    <button disabled={!name.trim()}>新建标签</button></form>
    <div className="cw-tags-line"><button aria-pressed={!current} onClick={()=>onSelect('')}>全部</button>
      {tags.map(tag=><button key={tag.id} aria-pressed={selected===tag.id} onClick={()=>{onSelect(tag.id);setRename('');}}># {tag.name} <small>{tag.cards.filter(ref=>!isWorkspaceCardTrashed(data,ref)).length}</small></button>)}</div>
    {current&&<details key={current.id}><summary>管理「{current.name}」</summary><form onSubmit={e=>{
      e.preventDefault();if(!rename.trim())return;
      if(commit(d=>{const tag=ownTags(d).find(t=>t.id===current.id);
        if(!tag)throw Error('标签已移除');
        if(ownTags(d).some(t=>t.id!==tag.id&&t.name.toLocaleLowerCase()===rename.trim().toLocaleLowerCase()))throw Error('已有同名标签');
        tag.name=rename.trim();
      }))setRename('');
    }}><input aria-label="修改标签名称" value={rename} placeholder={current.name} onChange={e=>setRename(e.target.value)}/>
      <button disabled={!rename.trim()}>重命名</button></form>
      <button onClick={()=>{if(window.confirm('删除标签「'+current.name+'」？卡片内容会保留。')&&
        commit(d=>{d.cardTags=d.cardTags?.filter(t=>t.id!==current.id||t.ownerId!==d.session.userId);}))onSelect('');}}>删除标签</button>
    </details>}
  </div>;
}

function CardTrash() {
  const {data,commit}=useApp();
  const cards=useMemo(()=>workspaceCards(data,'trash').sort((a,b)=>b.trashedAt!.localeCompare(a.trashedAt!)),[data]);
  const [query,setQuery]=useState('');
  const filtered=cards.filter(card=>(card.title+' '+displayCardBody(card.body)).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  return <section className="cw-app cw-trash" aria-label="卡片回收站">
    <header className="cw-header"><h1>卡片回收站</h1><Link to="/me/workspace/library">返回卡片库</Link></header>
    <p className="cw-trash-lead">恢复卡片后，正文、原文引用、标签和白板上的摆放位置都会一并回来。</p>
    <div className="cw-controls"><input type="search" aria-label="搜索回收站" placeholder="搜索回收站…" value={query} onChange={e=>setQuery(e.target.value)}/></div>
    <div className="cw-results">{filtered.length?<ul className="cw-trash-list">{filtered.map(card=>{
      const idea=card.ref.kind==='idea'?data.ideas.find(i=>i.id===card.ref.id):undefined;
      const archived=idea&&data.projects.find(p=>p.id===idea.projectId)?.status==='archived';
      const label=noteLinkLabel(card.title,card.body);
      return <li key={cardKey(card.ref)}><div><strong>{label}</strong>
        <small>{card.type} · {new Date(card.trashedAt!).toLocaleDateString('zh-CN')} 移入</small></div>
        {archived?<small>项目归档中</small>:<button aria-label={'恢复 '+label} onClick={()=>commit(d=>updateCardTrash(d,card.ref,null),'卡片已恢复')}>恢复</button>}
      </li>;
    })}</ul>:<p className="cw-empty">{query?'没有匹配的卡片':'回收站是空的'}</p>}</div>
  </section>;
}

export interface CardWorkspaceProps {
  app:CardApp;projectId?:string;boardId?:string;initialTag?:string;initialRef?:ObjectRef;onOpenCard?:(ref:ObjectRef)=>void;
}
export default function CardWorkspace(props:CardWorkspaceProps) {
  const location=useLocation();
  if(props.app==='library'&&new URLSearchParams(location.search).get('section')==='trash')return <CardTrash/>;
  if(props.app==='journal')return <Journal projectId={props.projectId} boardId={props.boardId} onOpenCard={props.onOpenCard}/>;
  return <CardCollection key={props.app+':'+(props.initialRef?cardKey(props.initialRef):'')} {...props}/>;
}
function CardCollection({app,projectId,boardId,initialRef,initialTag,onOpenCard}:CardWorkspaceProps) {
  const {data,commit}=useApp();
  const cards=useMemo(()=>workspaceCards(data),[data]);
  const resources=useMemo(()=>new Map(data.resources.map(r=>[r.id,r])),[data.resources]);
  const [selected,setSelected]=useState<ObjectRef|undefined>(initialRef),[creating,setCreating]=useState(false);
  const [filter,setFilter]=useState(''),[type,setType]=useState(''),[tag,setTag]=useState(initialTag||'');
  const [view,setView]=useState<'grid'|'list'>('grid');
  const [databaseView,setDatabaseView]=useState<'table'|'kanban'>('table');
  const tags=ownTags(data), selectedTag=tags.find(t=>t.id===tag);
  const userProjectIds=new Set(data.projects.filter(p=>p.ownerId===data.session.userId).map(p=>p.id));
  const placed=new Set(data.boardNodes.filter(n=>userProjectIds.has(n.projectId)).map(n=>cardKey(n.ref)));
  const pool=cards.filter(card=>(app!=='inbox'||!placed.has(cardKey(card.ref)))&&(app!=='highlights'||card.anchors.length>0)
    &&(!selectedTag||selectedTag.cards.some(ref=>sameCard(ref,card.ref))));
  const term=filter.trim().toLocaleLowerCase();
  const filtered=pool.filter(c=>(!type||c.type===type)&&[c.title,displayCardBody(c.body),...c.anchors.map(anchorQuote)].join(' ').toLocaleLowerCase().includes(term));
  const chosen=selected&&cards.find(c=>sameCard(c.ref,selected));
  const canCreate=app==='inbox'||app==='library'||app==='tags';
  function open(ref:ObjectRef){setSelected(ref);setCreating(false);}
  return <section className="cw-app" aria-label={appNames[app]}>
    <header className="cw-header"><h1>{appNames[app]}</h1><div className="cw-buttons">{app==='library'&&<Link className="cw-trash-link" to={trashUrl}>回收站</Link>}{canCreate&&<button className="cw-primary" onClick={()=>{setCreating(true);setSelected(undefined);}}>＋ 新建卡片</button>}</div></header>
    {app==='tags'&&<TagManager selected={tag} onSelect={id=>{setTag(id);setType('');}}/>}
    <div className="cw-controls"><input type="search" placeholder="搜索卡片…" value={filter} onChange={e=>setFilter(e.target.value)} aria-label="搜索卡片库"/>
      <select aria-label="卡片类型筛选" value={type} onChange={e=>setType(e.target.value)}><option value="">全部类型</option>
        {[...new Set(pool.map(c=>c.type))].sort().map(t=><option key={t}>{t}</option>)}</select>
      {app!=='tags'&&tags.length>0&&<select aria-label="标签筛选" value={tag} onChange={e=>{setTag(e.target.value);setType('');}}><option value="">全部标签</option>{tags.map(t=><option value={t.id} key={t.id}>{t.name}</option>)}</select>}
      {app==='tags'&&selectedTag?<div className="cw-switch"><button aria-pressed={databaseView==='table'} onClick={()=>setDatabaseView('table')}>表格</button><button aria-pressed={databaseView==='kanban'} onClick={()=>setDatabaseView('kanban')}>看板</button></div>:<div className="cw-switch"><button aria-pressed={view==='grid'} onClick={()=>setView('grid')}>网格</button>
        <button aria-pressed={view==='list'} onClick={()=>setView('list')}>列表</button></div>}
    </div>
    <div className={'cw-collection'+(chosen||creating?' cw-split':'')}>
      <div className="cw-results"><p className="cw-count">{filtered.length} 张{app==='inbox'?'未放入白板的':''}卡片</p>
        {app==='tags'&&selectedTag?<TagDatabase key={selectedTag.id} tag={selectedTag} cards={filtered} mode={databaseView} onOpen={open}/>:<div className={'cw-items cw-'+view}>{filtered.map(card=><button key={cardKey(card.ref)} className="cw-tile" data-media={card.ref.kind==='resource'?resources.get(card.ref.id)?.mediaType:card.ref.kind} aria-pressed={!!selected&&sameCard(card.ref,selected)}
          onClick={()=>open(card.ref)} onDoubleClick={()=>onOpenCard?.(card.ref)}>
          <span className="cw-type">{card.type}</span>
          {card.ref.kind==='resource'&&card.type==='图片'&&<MaterialImage resource={resources.get(card.ref.id)!}/>}
          {card.title&&<strong>{card.title}</strong>}
          <span className="cw-tile-copy">{card.anchors.map(anchorQuote).find(Boolean)||displayCardBody(card.body)||(card.anchors[0]&&anchorLabel(card.anchors[0]))}</span>
          <span className="cw-tile-tags">{tags.filter(t=>t.cards.some(ref=>sameCard(ref,card.ref))).map(t=><small key={t.id}># {t.name}</small>)}</span>
        </button>)}</div>}
        {!filtered.length&&<p className="cw-empty">{term||type?'没有匹配的卡片':app==='inbox'?'收件箱已清空':app==='highlights'?'保存的原文摘录会出现在这里':'这里还没有卡片'}</p>}
      </div>
      {(creating||chosen)&&<aside className="cw-side" aria-label="卡片查看器"><div className="cw-side-bar">
        <strong>{creating?'新建卡片':'卡片'}</strong>{chosen&&onOpenCard&&<button onClick={()=>onOpenCard(chosen.ref)}>在标签页打开 ↗</button>}
        <button onClick={()=>{setSelected(undefined);setCreating(false);}} aria-label="关闭卡片查看器">×</button></div>
        {creating?<div className="cw-new"><WorkspaceCardEditor draftKey="new-card" initialTitle="" initialBody="" cards={cards} onCancel={()=>setCreating(false)}
          onSave={(title,body)=>{let ref:ObjectRef|undefined;const ok=commit(d=>{ref=newWorkspaceNote(d,uid('note'),new Date().toISOString(),title,body);
            if(selectedTag)toggleCardTag(d,selectedTag.id,ref);},'已创建卡片');if(ok&&ref){open(ref);setFilter('');setType('');}return ok;}}/></div>:
          chosen&&<Detail key={cardKey(chosen.ref)} card={chosen} cards={cards} projectId={projectId} boardId={boardId} onOpen={open}/>}
      </aside>}
    </div>
  </section>;
}
