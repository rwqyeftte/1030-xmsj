import {useLayoutEffect,useMemo,useRef,useState} from 'react';
import type {AppData,BoardNode} from '../contracts/domain';
import {materialInfo,sourceExcerpt} from './BoardMaterials';
import {paperParagraphs} from './paper-text';
import {displayCardBody} from './workspace-cards';
import {noteLinkLabel} from './presentation';

const normalized=(value:string)=>value.normalize('NFKC').trim().toLocaleLowerCase();

export function BoardFind({data,nodes,locate,close}:{data:AppData;nodes:BoardNode[];locate:(node:BoardNode)=>void;close:()=>void}) {
  const field=useRef<HTMLInputElement>(null);
  const [query,setQuery]=useState('');
  const [activeId,setActiveId]=useState<string>();
  const records=useMemo(()=>nodes.flatMap(node=>{
    const item=materialInfo(data,node.ref);
    if(!item)return [];
    const parts=[item.searchText];
    if(node.ref.kind==='note'){
      const note=data.notes.find(n=>n.id===node.ref.id);
      const revision=note?.revisions.find(r=>r.revision===(node.ref.revision??note.currentRevision));
      if(revision){
        parts.push(displayCardBody(revision.body));
        for(const id of revision.anchorIds){
          const anchor=data.anchors.find(a=>a.id===id);
          parts.push(sourceExcerpt(anchor)??'');
        }
      }
    }else if(item.resource && ['file_available','demo_readable'].includes(item.resource.access)){
      const record=item.resource;
      const content=data.contents.find(c=>c.id===record.contentId && c.versionId===record.versionId);
      if(content?.kind==='text')parts.push(...content.paragraphs.map(p=>p.text));
      if(record.mediaType==='paper')parts.push(...paperParagraphs(record.id).map(p=>p.text));
    }
    return [{node,title:noteLinkLabel(item.title,item.description),text:normalized(parts.join('\n'))}];
  }),[data,nodes]);
  const find=(value:string)=>{
    const term=normalized(value);
    return term?records.filter(record=>record.text.includes(term)):[];
  };
  const matches=find(query);
  const index=Math.max(0,matches.findIndex(match=>match.node.id===activeId));
  useLayoutEffect(()=>{field.current?.focus({preventScroll:true});},[]);
  function show(match:typeof records[number]|undefined){
    setActiveId(match?.node.id);
    if(match)locate(match.node);
  }
  function step(delta:number){
    if(matches.length)show(matches[(index+delta+matches.length)%matches.length]);
  }
  return <form role="search" aria-label="白板内查找" className="whiteboard-find" data-board-ui="" onSubmit={e=>{e.preventDefault();step(1);}}
    onKeyDown={e=>{
      if(e.nativeEvent.isComposing)return;
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}
      if(e.key==='Enter'&&e.target===field.current){e.preventDefault();step(e.shiftKey?-1:1);}
      if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&e.key.toLowerCase()==='f'){
        e.preventDefault();field.current?.focus();field.current?.select();
      }
    }}>
    <div className="whiteboard-find-row">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>
      <input type="text" ref={field} aria-label="查找当前白板的卡片" placeholder="在当前白板查找…" value={query}
        onChange={e=>{const next=e.target.value;setQuery(next);show(find(next)[0]);}}/>
      <span className="whiteboard-find-count" role="status">{normalized(query)?(matches.length?index+1:0)+' / '+matches.length:''}</span>
      <button type="button" aria-label="上一个匹配项" title="上一个匹配项 (Shift+Enter)" disabled={!matches.length} onClick={()=>step(-1)}>↑</button>
      <button type="button" aria-label="下一个匹配项" title="下一个匹配项 (Enter)" disabled={!matches.length} onClick={()=>step(1)}>↓</button>
      <button type="button" aria-label="关闭白板查找" title="关闭 (Esc)" onClick={close}>×</button>
    </div>
    {normalized(query)&&<div className="whiteboard-find-title">{matches[index]?.title??'当前白板没有匹配卡片'}</div>}
  </form>;
}
