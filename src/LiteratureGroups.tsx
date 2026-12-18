import {useMemo} from 'react';
import type {LiteratureGraph} from './literature-relations';
import {graphScope, literatureCount, unlinkedGroup} from './literature-network';
import {layoutTopicGraph} from './literature-topic-layout';
import {nodeType, nodeTypes} from './NetworkIcons';

export default function LiteratureGroups({graph, members, choose}: {
  graph: LiteratureGraph; members: Map<string,Set<string>>; choose: (group: string) => void;
}) {
  const topics = useMemo(() => {
    const keys = [...members.keys()];
    // Research topics first, followed by the course collection and unlinked papers.
    const order = (key: string) => key === unlinkedGroup ? 2 : key === '课程论文' ? 1 : 0;
    return keys.sort((a,b) => order(a) - order(b)).map(key => {
      const subset = graphScope(graph, members, key);
      const drawing = subset.edges.length ? layoutTopicGraph(subset, false) : undefined;
      const centers = new Map(drawing?.nodes.map(node => [node.paper.id, node]));
      const lines = subset.edges.map(edge => ({id:edge.id, from:centers.get(edge.from)!, to:centers.get(edge.to)!}));
      return {key, count:literatureCount(subset.nodes), edges:subset.edges.length, drawing, lines};
    });
  }, [graph, members]);

  return <div className="lit-groups" aria-label="主题总览">
    {topics.map(({key, count, edges, drawing, lines}) =>
      <button type="button" key={key} className="lit-group-choice" onClick={() => choose(key)}>
        <span><strong>{key === unlinkedGroup ? '暂无已核对的关联' : key}</strong><small>{count} · {edges} 条关联</small></span>
        {drawing && <svg viewBox={'0 0 ' + drawing.width + ' ' + drawing.height} aria-hidden="true" focusable="false">
          {lines.map(({id, from, to}) => <line key={id} x1={from.x} y1={from.y} x2={to.x} y2={to.y}/>)}
          {drawing.nodes.map(node => <circle key={node.paper.id} cx={node.x} cy={node.y} r={Math.min(24,drawing.width / 34)}
            fill={nodeTypes[nodeType(node.paper)].color}/>)}
        </svg>}
      </button>
    )}
  </div>;
}
