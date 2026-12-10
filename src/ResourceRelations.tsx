import {useMemo} from 'react';
import {buildLiteratureGraph, type LiteratureEdge} from './literature-relations';
import {useApp} from './store';
import {Link} from './ui';

export default function ResourceRelations({id}: {id: string}) {
  const {data} = useApp();
  const graph = useMemo(()=>buildLiteratureGraph(data.resources,data.contents),[data.resources,data.contents]);
  const matches = graph.edges.filter(edge=>edge.from===id || edge.to===id);
  if (!matches.length) return null;
  const titles = new Map(graph.nodes.map(node=>[node.id,node.title]));
  const row = (edge: LiteratureEdge) => {
    const other = edge.from===id ? edge.to : edge.from;
    const query = new URLSearchParams({view:'relations', paperRelation:edge.id});
    if (edge.group) query.set('paperGroup',edge.group);
    return <li key={edge.id}>
      <strong><Link to={'/resources/'+encodeURIComponent(other)}>{titles.get(other)}</Link></strong>
      <p>{edge.summary}</p>
      <Link to={'/search/results?'+query} aria-label={'查看对读：'+titles.get(other)}>{edge.category} · 查看对读 ↗</Link>
    </li>;
  };
  return <section className="resource-relations">
    <h2>有出处的关联</h2>
    <ul>{matches.slice(0,3).map(row)}</ul>
    {matches.length>3 && <details><summary>其余 {matches.length-3} 条关联</summary>
      <ul>{matches.slice(3).map(row)}</ul>
    </details>}
  </section>;
}
