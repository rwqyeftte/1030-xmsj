import {useEffect, useMemo, useRef} from 'react';
import {craftBookId} from './craft-book';
import {bookPageReadings, buildLiteratureGraph, type LiteratureEdge, type LiteratureReading} from './literature-relations';
import {useApp} from './store';
import {Link, nav, useLocation} from './ui';
import NetworkEvidencePanel from './NetworkEvidencePanel';
import './LiteratureGraph.css';

function BookReadings({readings}: {readings: LiteratureReading[]}) {
  const {pathname,search} = useLocation();
  const query = new URLSearchParams(search);
  const selection = readings.find(row=>row.id===query.get('bookRelation'));
  const panel = useRef<HTMLElement>(null);
  const picker = useRef<HTMLSelectElement>(null);
  const groups = new Map<string,LiteratureReading[]>();
  for (const row of readings) {
    const group = groups.get(row.category) ?? [];
    group.push(row);
    groups.set(row.category,group);
  }
  useEffect(()=>{
    if (selection) panel.current?.scrollIntoView({block:'nearest'});
  },[selection?.id]);
  function select(id:string) {
    query.set('tab','related');
    if (id) query.set('bookRelation',id);
    else query.delete('bookRelation');
    nav(pathname+'?'+query,{replace:true,preserveScroll:true});
    if (!id) picker.current?.focus();
  }
  return <section className="lit-graph book-readings" aria-label="书内对读">
    <div className="lit-controls">
      <label>书内对读
        <select ref={picker} value={selection?.id ?? ''} onChange={e=>select(e.target.value)}>
          <option value="">选择一组图文（{readings.length} 组）</option>
          {Array.from(groups, ([group,rows])=><optgroup key={group} label={group}>
            {rows.map(row=><option key={row.id} value={row.id}>
              {row.evidence.map(e=>e.page?'第 '+e.page+' 页':'封面').join('、')} · {row.label}
            </option>)}
          </optgroup>)}
        </select>
      </label>
    </div>
    {selection && <NetworkEvidencePanel literature edge={selection} panelRef={panel} onClose={()=>select('')} titleOf={()=>''}/>}
  </section>;
}

export default function ResourceRelations({id}: {id: string}) {
  const {data} = useApp();
  const graph = useMemo(()=>buildLiteratureGraph(data.resources,data.contents),[data.resources,data.contents]);
  const matches = graph.edges.filter(edge=>edge.from===id || edge.to===id);
  const book = id===craftBookId && graph.nodes.find(node=>node.id===id);
  const readings = book ? bookPageReadings(book) : [];
  if (!matches.length && !readings.length) return null;
  const titles = new Map(graph.nodes.map(node=>[node.id,node.title]));
  const row = (edge: LiteratureEdge) => {
    const other = edge.from===id ? edge.to : edge.from;
    const query = new URLSearchParams({view:'relations', paperRelation:edge.id});
    if (edge.group) query.set('paperGroup',edge.group);
    return <li key={edge.id}>
      <strong><Link to={'/resources/'+encodeURIComponent(other)}>{titles.get(other)}</Link></strong>
      <p>{edge.summary}</p>
      <Link to={'/search/results?'+query} aria-label={'查看对读：'+titles.get(other)}>
        {edge.alternatives ? (edge.alternatives.length+1)+' 组依据' : edge.category} · 查看对读 ↗
      </Link>
    </li>;
  };
  return <>
    {readings.length>0 && <BookReadings readings={readings}/>}
    {matches.length>0 && <section className="resource-relations">
    <h2>有出处的关联</h2>
    <ul>{matches.slice(0,3).map(row)}</ul>
    {matches.length>3 && <details><summary>其余 {matches.length-3} 条关联</summary>
      <ul>{matches.slice(3).map(row)}</ul>
    </details>}
    </section>}
  </>;
}
