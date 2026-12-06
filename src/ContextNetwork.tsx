import {useId, useMemo, useRef, type ReactNode} from 'react';
import type {ObjectRef} from '../contracts/domain';
import type {ContextEdge,ContextGraph} from './context-network';
import LiteratureTopicMap from './LiteratureTopicMap';
import NetworkEvidencePanel from './NetworkEvidencePanel';
import {nav,useLocation} from './ui';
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
  const selection=graph.edges.find(edge=>edge.id===query.get('networkRelation'));
  const nodes=useMemo(()=>new Map(graph.nodes.map(n=>[n.id,n])),[graph.nodes]);
  const items=graph.nodes.filter(n=>n.kind!=='query' && n.kind!=='facet');
  const chosen=selection ? [nodes.get(selection.from)?.ref,nodes.get(selection.to)?.ref].filter((r):r is ObjectRef=>!!r) : [];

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
    <header className="lit-header"><h2 id={heading}>{title}</h2>
      <p>{items.length} 项内容<span aria-hidden="true"> / </span>{graph.edges.length} 条关系</p>
    </header>
    {children}
    {items.length>0 ? <>
      <LiteratureTopicMap context graph={graph} selectedId={selection?.id} onSelect={show}/>
      {!graph.edges.length && <p className="lit-empty">这些资料之间暂未记录关联。</p>}
      {graph.edges.length>6 && <div className="context-edge-select">
        <label>查看关系<select value={selection?.id||''} onChange={e=>show(graph.edges.find(edge=>edge.id===e.target.value))}>
          <option value="">选择一条连线</option>
          {graph.edges.map(edge=><option key={edge.id} value={edge.id}>{edge.category} · {edge.label}（{nodes.get(edge.from)?.title} ／ {nodes.get(edge.to)?.title}）</option>)}
        </select></label>
      </div>}
    </> : <p className="lit-empty">{emptyText}</p>}
    {selection && <NetworkEvidencePanel edge={selection} titleOf={id=>nodes.get(id)?.title || ''} panelRef={details}
      onClose={()=>show()} onAdd={onAddToProject && chosen.length>0 ? ()=>onAddToProject(chosen) : undefined}
      addLabel={chosen.length===1?'将这项加入项目':'将这两项加入项目'}/>}
  </section>;
}
