import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from '../contracts/fixtures.json';
import type {AppData} from '../contracts/domain';
import {withCourseFiles} from '../src/featured';
import {withLocalPapers} from '../src/local-papers';
import {searchCatalog} from '../src/search';
import {buildSearchNetwork, searchRuleLabel} from '../src/search-network';

const data = withLocalPapers(withCourseFiles(structuredClone(fixture) as AppData));
function search(q: string, filters: Record<string, string> = {}, limit?: number) {
  const catalog = searchCatalog(data, new URLSearchParams({q, ...filters}));
  const shown = catalog.results.slice(0, limit);
  return {catalog, graph: buildSearchNetwork(data, shown, catalog.evidence, q)};
}

test('搜索词只连接本次显示的资料，每份资料保留索引命中的真实字段和摘录', () => {
  const {catalog, graph} = search('保温瓶');
  const query = graph.nodes.find(n => n.kind === 'query')!;
  assert.equal(query.title, '保温瓶');
  assert.deepEqual(graph.nodes.filter(n => n.kind === 'resource').map(n => n.id), catalog.results.map(r => r.id));
  assert.ok(catalog.results.some(r => r.mediaType === 'image'));
  assert.ok(catalog.results.some(r => r.mediaType === 'article'));
  for (const resource of catalog.results) {
    const edge = graph.edges.find(e => e.id === 'hit:' + resource.id)!;
    const source = catalog.evidence.get(resource.id)!;
    assert.equal(edge.from, query.id);
    assert.equal(edge.to, resource.id);
    assert.equal(edge.category, '检索命中');
    assert.equal(edge.explanation, '');
    assert.ok(edge.summary.includes(source.field));
    assert.equal(edge.evidence[0].heading, source.field);
    assert.equal(edge.evidence[0].quote, source.text);
    assert.deepEqual(edge.evidence[0].highlights, source.terms);
  }
  const {graph: first} = search('保温瓶', {types: 'image'}, 1);
  assert.equal(first.nodes.length, 2);
  assert.equal(first.edges.length, 1);
  assert.ok(first.edges[0].evidence[0].href?.endsWith(first.edges[0].to));
  assert.deepEqual(search('没有这种资料x002').graph, {nodes: [], edges: []});
});

test('查询命中与论文内容关系同时保留，文献移出结果后移除对应内容关系', () => {
  const {graph} = search('天津地毯', {types: 'paper'});
  const reviewed = graph.edges.filter(edge => !edge.id.startsWith('hit:') && !edge.id.startsWith('catalog:'));
  assert.ok(reviewed.length > 0);
  assert.ok(reviewed.every(e => e.evidence.length === 2 && e.evidence.every(source => source.page && source.href?.includes('/read?'))));
  const {graph: single} = search('天津地毯', {types: 'paper'}, 1);
  assert.equal(single.edges.length, 1);
});

test('命中原文能直达本地 PDF 页、课程图书原页或论文的具体段落', () => {
  for (const [phrase, id, page, view, paragraph] of [
    ['伊斯法罕地毯纹样', 'LP-a2f64bba1d19', '1', 'pdf', null],
    ['快门不稳定', 'B01', '4', null, null],
    ['走出追求超附加值的误区', 'A01', '1', 'text', 'A01-p1-abstract'],
  ]) {
    const {graph} = search(phrase!);
    const hit = graph.edges.find(e => e.id === 'hit:' + id)!.evidence[0];
    const href = new URL(hit.href!, 'http://localhost');
    assert.equal(href.pathname, '/resources/' + id + '/read');
    assert.equal(href.searchParams.get('page'), page);
    assert.equal(href.searchParams.get('view'), view);
    assert.equal(href.searchParams.get('paragraphId'), paragraph);
  }
});

test('只有排除条件时展示条件命中，空关键词浏览目录不虚构检索命中', () => {
  const copy = structuredClone(data);
  const rules = [{field: 'title', operator: 'NOT' as const, value: '保温瓶'}];
  copy.savedQueries.push({id:'exclude', ownerId:null, scope:'public', q:'', mode:'standard', rules, targetProjectId:null});
  const catalog = searchCatalog(copy, new URLSearchParams({queryId:'exclude'}));
  const shown = catalog.results.slice(0, 2);
  const graph = buildSearchNetwork(copy, shown, catalog.evidence, '', rules.map(searchRuleLabel));
  assert.equal(graph.nodes.find(n => n.kind === 'query')?.title, '排除题名“保温瓶”');
  const hits = graph.edges.filter(e => e.category === '筛选命中');
  assert.equal(hits.length, shown.length);
  assert.ok(hits.every(e => e.evidence[0].heading === '检索条件'));
  assert.ok(hits.every(e => e.evidence[0].quote === '排除题名“保温瓶”'));
  const browse = buildSearchNetwork(copy, shown, new Map(), '');
  assert.ok(browse.nodes.every(n => n.kind !== 'query'));
  assert.ok(browse.edges.every(e => !e.id.startsWith('hit:')));
});
