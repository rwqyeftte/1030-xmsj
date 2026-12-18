import type {ContextEdge} from './context-network';

interface Props<E extends ContextEdge> {
  edges: readonly E[];
  selectedId?: string;
  titleOf: (id: string) => string;
  onSelect: (edge?: E) => void;
}

export default function NetworkRelationPicker<E extends ContextEdge>({edges, selectedId, titleOf, onSelect}: Props<E>) {
  if (edges.length <= 6) return null;
  const groups = new Map<string, E[]>();
  for (const edge of edges) {
    const label = edge.group ? '馆藏对读 · ' + edge.category : edge.category;
    const group = groups.get(label) || [];
    group.push(edge);
    groups.set(label, group);
  }
  return <div className="context-edge-select">
    <label><select aria-label="查看关系" value={selectedId || ''} onChange={e=>onSelect(edges.find(edge=>edge.id === e.target.value))}>
      <option value="">选择一条连线</option>
      {Array.from(groups, ([group, rows]) => <optgroup key={group} label={group}>
        {rows.map(edge => <option key={edge.id} value={edge.id}>
          {edge.label}（{titleOf(edge.from)} ／ {titleOf(edge.to)}）
        </option>)}
      </optgroup>)}
    </select></label>
  </div>;
}
