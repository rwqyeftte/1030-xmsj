import type {AppData, QueryRecord, Resource} from '../contracts/domain';
import {catalogNetwork, type ContextEdge, type ContextGraph, type ContextNode} from './context-network';
import {isCatalogEntry} from './craft-book';
import {hasStudySource} from './featured';
import {buildLiteratureGraph} from './literature-relations';
import {resourceMediaLabel, resourceTitle} from './presentation';
import {searchHitUrl, type SearchEvidence} from './search';

const fieldNames: Record<string, string> = {
  title: '题名', subject: '主题', source: '来源', author: '作者', date: '原始日期', fulltext: '正文',
};

export function searchRuleLabel(rule: QueryRecord['rules'][number]) {
  const field = fieldNames[rule.field] ?? rule.field;
  return (rule.operator === 'NOT' ? '排除' : '') + field + '“' + rule.value + '”';
}

function hitEvidence(data: AppData, resource: Resource, hit: SearchEvidence) {
  const path = '/resources/' + encodeURIComponent(resource.id);
  const source = hasStudySource(data, resource) ? searchHitUrl(resource, hit) : undefined;
  return {
    paperId: resource.id, heading: hit.field, quote: hit.text, highlights: hit.terms, page: hit.page,
    href: source || path,
    linkLabel: source ? '查看命中原文' : '查看资料详情',
  };
}

/** Search has already applied visibility, filters and ranking. Build only from this page's returned records. */
export function buildSearchNetwork(
  data: AppData, results: readonly Resource[], evidence: ReadonlyMap<string, SearchEvidence>,
  phrase: string, conditions: string[] = [],
): ContextGraph {
  const visible = results.filter(r => r.visibility === 'public' && isCatalogEntry(r));
  if (!visible.length) return {nodes: [], edges: []};
  const reviewed = buildLiteratureGraph(visible, data.contents);
  const catalog = catalogNetwork(visible, reviewed.edges);
  const nodes: ContextNode[] = visible.map(r => ({
    id: r.id, title: resourceTitle(r), authors: r.authors, subtitle: resourceMediaLabel(r), kind: 'resource',
    href: '/resources/' + encodeURIComponent(r.id), ref: {id: r.id, kind: 'resource'},
  }));
  const ids = new Set(nodes.map(n => n.id));
  nodes.push(...catalog.nodes.filter(n => !ids.has(n.id)));
  const edges: ContextEdge[] = [...reviewed.edges, ...catalog.edges];
  if (!phrase && !conditions.length) return {nodes, edges};

  let queryId = 'search-query';
  while (nodes.some(n => n.id === queryId)) queryId += '-';
  const queryTitle = phrase || conditions.join(' · ');
  nodes.unshift({id: queryId, kind: 'query', title: queryTitle, subtitle: phrase ? '检索词' : '检索条件'});
  const hits: ContextEdge[] = visible.map(resource => {
    const id = resource.id;
    const hit = evidence.get(id);
    const words = hit?.terms.map(term => '“' + term + '”').join('、');
    const category = hit ? '检索命中' : '筛选命中';
    const summary = hit ? hit.field + '含有' + (words || '符合检索的内容') + '。' : '这份资料符合当前检索条件。';
    return {
      id: 'hit:' + id, from: queryId, to: id, category, label: hit?.field || '检索条件', summary,
      explanation: hit ? '检索结果依据以下资料内容。' : '已应用' + (conditions.length ? '下列条件。' : '本次检索范围。'),
      evidence: hit ? [hitEvidence(data, resource, hit)] : [{
        paperId: id, heading: '检索条件', quote: conditions.join(' · ') || '符合本次检索范围',
        href: '/resources/' + encodeURIComponent(id), linkLabel: '查看资料详情',
      }],
    };
  });
  return {nodes, edges: [...hits, ...edges]};
}
