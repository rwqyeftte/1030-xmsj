import {useId, type ReactNode, type Ref} from 'react';
import type {ContextEdge, ContextEvidence, ContextReading} from './context-network';
import {Link} from './ui';

function markedQuote(evidence:ContextEvidence, courseMethod:boolean) {
  const terms=[...new Set(evidence.highlights?.filter(Boolean))].sort((a,b)=>b.length-a.length);
  if (!terms.length) return evidence.quote;
  const pattern=new RegExp(terms.map(term=>term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|'),'giu');
  const parts:ReactNode[]=[];
  let start=0;
  for (const match of evidence.quote.matchAll(pattern)) {
    const word=match[0];
    parts.push(evidence.quote.slice(start,match.index), <mark key={match.index}
      className={courseMethod && word===evidence.highlights?.[1]?'lit-result':undefined}>{word}</mark>);
    start=match.index+word.length;
  }
  return <>{parts}{evidence.quote.slice(start)}</>;
}

interface Props {
  edge: ContextReading & Partial<ContextEdge>;
  readingId?: string | null;
  onSelectReading?: (id:string) => void;
  titleOf: (id:string) => string;
  panelRef: Ref<HTMLElement>;
  onClose: () => void;
  onAdd?: () => void;
  addLabel?: string;
  literature?: boolean;
}

export default function NetworkEvidencePanel({edge,readingId,onSelectReading,titleOf,panelRef,onClose,onAdd,addLabel,literature}:Props) {
  const titleId=useId();
  const reading=edge.alternatives?.find(item=>item.id===readingId) ?? edge;
  return <section ref={panelRef} tabIndex={-1} className="lit-evidence" aria-labelledby={titleId}
    data-testid={literature?'literature-evidence':'network-evidence'}>
    <header>
      <div className="lit-evidence-heading"><span>{reading.category}</span><h3 id={titleId}>{reading.label}</h3></div>
      <div className="lit-evidence-actions">
        {onAdd && <button className="lit-add" onClick={onAdd}>{addLabel}</button>}
        <button className="lit-close" onClick={onClose}>{literature?'收起对读':'收起依据'}</button>
      </div>
    </header>
    {edge.alternatives && onSelectReading && <div className="lit-reading-options" role="group" aria-label="切换对读依据">
      {[edge,...edge.alternatives].map(item=><button type="button" className="lit-view-toggle" key={item.id}
        aria-pressed={item.id===reading.id} onClick={()=>onSelectReading(item.id)}>{item.label}</button>)}
    </div>}
    <p className="lit-explanation">{reading.explanation}</p>
    {reading.evidence.length>0 && <div className="lit-quotes">{reading.evidence.map((e,i)=>{
      const title=titleOf(e.paperId) || e.pageTitle || e.heading;
      const isPdf=e.heading==='PDF 原文' || new URLSearchParams(e.href?.split('?')[1]).get('view')==='pdf';
      const page=e.page ? (isPdf?'PDF 第 ':e.linkLabel?'第 ':'节选第 ')+e.page+' 页' : '';
      const location=[page,e.heading==='PDF 原文'?'':e.heading].filter(Boolean).join(' · ');
      return <article key={e.paperId+'-'+i}>
        <h4>{title}</h4>
        {edge.direction==='cites' && <small>{e.paperId===edge.from?'引用方':'被引文献'}</small>}
        {e.linkLabel && e.heading!==title && <small>{e.pageTitle && e.pageTitle!==title ? e.pageTitle+' · ' : ''}{e.heading}</small>}
        {e.image && <img className="lit-evidence-image" src={e.image.src} alt={e.image.alt} loading="lazy"/>}
        {e.quote && (e.catalogNote ? <p className="lit-catalog-note">{markedQuote(e,false)}</p> :
          <blockquote>{markedQuote(e,edge.id==='method')}</blockquote>)}
        {e.href && <Link to={e.href} aria-label={(e.linkLabel||'阅读原文')+'：'+(e.pageTitle||title)}>
          <span>{e.linkLabel || location || '查看资料'}</span>{page && e.linkLabel && <span> · {page}</span>}<span aria-hidden="true">↗</span>
        </Link>}
      </article>;
    })}</div>}
  </section>;
}
