import {useId, useMemo, useRef, type ReactNode} from 'react';
import type {ObjectRef} from '../contracts/domain';
import {findNetworkEdge, type ContextEdge, type ContextGraph} from './context-network';
import LiteratureTopicMap from './LiteratureTopicMap';
import NetworkEvidencePanel from './NetworkEvidencePanel';
import NetworkRelationPicker from './NetworkRelationPicker';
import {NetworkIcon} from './NetworkIcons';
import {bookReadingsUrl} from './literature-relations';
import {Link,nav,useLocation} from './ui';
import './LiteratureGraph.css';

interface Props {
  graph:ContextGraph;
  title:string;
  emptyText:string;
  onAddToProject?:(refs:ObjectRef[])=>void;
  children?:ReactNode;
}

export default function ContextNetwork({graph,title,emptyText,onAddToProject,children}:Props) {
  const {pathname,search}=useLocation();
  const heading=useId();
  const section=useRef<HTMLElement>(null);
  const details=useRef<HTMLElement>(null);
  const query=new URLSearchParams(search);
  const sourceOnly = query.get('networkScope') === 'sources';
  const pairs = useMemo(()=>graph.edges.filter(edge=>edge.group),[graph]);
  const canFilter = pairs.length > 0 && pairs.length < graph.edges.length;
  const filtered = useMemo(()=>{
    if (!sourceOnly || !canFilter) return graph;
    const ids = new Set(pairs.flatMap(edge=>[edge.from,edge.to]));
    return {nodes:graph.nodes.filter(node=>ids.has(node.id)),edges:pairs};
  },[sourceOnly,canFilter,pairs,graph]);
  const selection=findNetworkEdge(filtered.edges,query.get('networkRelation'));
  const nodes=useMemo(()=>new Map(graph.nodes.map(n=>[n.id,n])),[graph.nodes]);
  const items=filtered.nodes.filter(n=>n.kind!=='query' && n.kind!=='facet');
  const readingsUrl=bookReadingsUrl(items,query.get('networkRelation'));
  const chosen=selection ? [nodes.get(selection.from)?.ref,nodes.get(selection.to)?.ref].filter((r):r is ObjectRef=>!!r) : [];

  function toggleScope() {
    if (sourceOnly) query.delete('networkScope');
    else {
      query.set('networkScope','sources');
      if (!selection?.group) query.delete('networkRelation');
    }
    nav(pathname+'?'+query,{replace:true,preserveScroll:true});
  }

  function show(edge?:ContextEdge) {
    if (edge) query.set('networkRelation',edge.id);
    else query.delete('networkRelation');
    const suffix=query.toString();
    nav(pathname+(suffix?'?'+suffix:''),{replace:true,preserveScroll:true});
    requestAnimationFrame(()=>{
      if (edge) {
        details.current?.focus({preventScroll:true});
        details.current?.scrollIntoView({block:'nearest'});
      } else if (selection) {
        section.current?.querySelector<SVGElement>('[data-edge-id="'+CSS.escape(selection.id)+'"]')?.focus();
      }
    });
  }

  return <section className="lit-graph context-network" ref={section} aria-labelledby={heading} data-testid="context-network">
    <header className="lit-header">
      <div className="lit-title">
        <NetworkIcon/>
        <div><h2 id={heading}>{title}</h2>
          <p>{items.length} 项内容<span aria-hidden="true"> / </span>{filtered.edges.length} 条关系</p>
        </div>
      </div>
      {(canFilter || filtered.edges.length>6) && <div className="context-network-controls">
        {canFilter && <button type="button" className="lit-view-toggle" aria-pressed={sourceOnly} onClick={toggleScope}>
          仅看馆藏对读（{pairs.length}）
        </button>}
        <NetworkRelationPicker edges={filtered.edges} selectedId={selection?.id} titleOf={id=>nodes.get(id)?.title || ''} onSelect={show}/>
      </div>}
    </header>
    {items.length>0 ? <>
      <LiteratureTopicMap context graph={filtered} selectedId={selection?.id} onSelect={show}/>
      {readingsUrl ? <p className="lit-empty"><Link to={readingsUrl}>查看《匠韵渲彩》书内对读 ↗</Link></p>
        : !filtered.edges.length && <p className="lit-empty">这些资料之间暂未记录关联。</p>}
    </> : <p className="lit-empty">{emptyText}</p>}
    {selection && <NetworkEvidencePanel edge={selection} nodeOf={id=>nodes.get(id)} panelRef={details}
      readingId={query.get('networkRelation')} onSelectReading={id=>{
        query.set('networkRelation',id);
        nav(pathname+'?'+query,{replace:true,preserveScroll:true});
      }}
      onClose={()=>show()} onAdd={onAddToProject && chosen.length>0 ? ()=>onAddToProject(chosen) : undefined}
      addLabel={chosen.length===1?'将这项加入项目':'将这两项加入项目'}/>}
    {items.length>0 && children}
  </section>;
}
