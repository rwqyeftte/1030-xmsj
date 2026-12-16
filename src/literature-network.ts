import {localPaper} from './local-papers';
import {findNetworkEdge} from './context-network';
import type {Resource} from '../contracts/domain';
import type {LiteratureEdge, LiteratureGraph} from './literature-relations';

export const unlinkedGroup = '__unlinked';
export const groupOf = (edge: LiteratureEdge) => edge.group || '课程论文';

export function literatureReadUrl(id: string) {
  const read = '/resources/' + encodeURIComponent(id) + '/read';
  if (localPaper(id)) return read + '?view=pdf';
  return /^A0[1-4]$/.test(id) ? read + '?view=text' : read;
}

export function literatureCount(nodes: readonly Resource[]) {
  if (nodes.length===1 && localPaper(nodes[0].id)?.documentType==='book') return '1 册图书';
  const images = nodes.filter(r => r.mediaType === 'image').length;
  const texts = nodes.length - images;
  return [texts || !images ? texts+' 篇文献' : '', images ? images+' 张图片' : ''].filter(Boolean).join('、');
}

export function indexNetwork(graph: LiteratureGraph) {
  const papers = new Map(graph.nodes.map(paper => [paper.id, paper]));
  const members = new Map<string, Set<string>>();
  const linkedPapers = new Set<string>();
  for (const edge of graph.edges) {
    const group = groupOf(edge);
    const ids = members.get(group) ?? new Set<string>();
    for (const id of [edge.from, edge.to]) {
      ids.add(id);
      linkedPapers.add(id);
    }
    members.set(group, ids);
  }
  const unlinked = graph.nodes.filter(paper => !linkedPapers.has(paper.id));
  if (unlinked.length) members.set(unlinkedGroup, new Set(unlinked.map(paper => paper.id)));
  return {papers, members};
}

export function graphScope(graph: LiteratureGraph, members: Map<string, Set<string>>, group: string) {
  const ids = members.get(group);
  if (!ids) return graph;
  return {nodes: graph.nodes.filter(paper => ids.has(paper.id)), edges: graph.edges.filter(edge => groupOf(edge) === group)};
}

export type LiteratureSource = 'workbench' | 'search';

export function paperGroupFor(members: Map<string, Set<string>>, paperId: string) {
  for (const [group, ids] of members) {
    if (ids.has(paperId)) return group;
  }
  return '';
}

export function resolveLiteratureView(graph: LiteratureGraph, members: Map<string, Set<string>>, query: URLSearchParams, source: LiteratureSource) {
  const requestedGroup = query.get('paperGroup') || '';
  const edge = findNetworkEdge(graph.edges, query.get('paperRelation'));
  const paperId = query.get('paperFocus') || '';
  // Links shared from the earlier single-paper view may only carry an edge or paper ID.
  let group = members.has(requestedGroup) ? requestedGroup : '';
  if (!group && source === 'workbench') {
    group = edge ? groupOf(edge) : paperGroupFor(members, paperId);
  }
  const overview = graph.nodes.length > 0 && (query.get('paperView') === 'groups' || (source === 'workbench' && !group));
  const selection = !overview && edge && (!group || groupOf(edge) === group) ? edge : undefined;
  return {group, overview, selection};
}

export function matchingPapers(papers: Resource[], text: string, members: Map<string, Set<string>>) {
  const normalize = (value: string) => value.normalize('NFKC').toLocaleLowerCase().replace(/\s+/g, '');
  const term = normalize(text);
  if (!term) return papers;
  const byGroup = new Set<string>();
  for (const [group, ids] of members) {
    if (group !== unlinkedGroup && normalize(group).includes(term)) ids.forEach(id => byGroup.add(id));
  }
  return papers.filter(paper => byGroup.has(paper.id) ||
    [paper.title, ...(paper.authors || []), ...paper.subjects].some(field => normalize(field).includes(term)));
}
