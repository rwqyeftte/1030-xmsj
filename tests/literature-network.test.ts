import assert from 'node:assert/strict';
import test from 'node:test';
import fixture from '../contracts/fixtures.json';
import type {AppData} from '../contracts/domain';
import {withCourseFiles} from '../src/featured';
import {buildLiteratureGraph, type LiteratureEdge, type LiteratureGraph} from '../src/literature-relations';
import {graphScope, indexNetwork, matchingPapers, resolveLiteratureView, unlinkedGroup} from '../src/literature-network';

const data = withCourseFiles(structuredClone(fixture) as AppData);
const original = buildLiteratureGraph(data.resources, data.contents);
const [a,b,c,d] = ['A01','A02','A03','A04'].map(id => original.nodes.find(p => p.id === id)!);
const base = original.edges.find(e => e.id === 'object')!;
const link = (id:string, from:string, to:string, group:string):LiteratureEdge => ({...base,id,from,to,group});
const graph:LiteratureGraph = {
  nodes:[a,c,d,b], edges:[link('one',a.id,b.id,'对象'),link('two',b.id,a.id,'方法'),link('three',c.id,a.id,'方法')]
};

test('主题包含全部真实端点和连线，未连接文献可单独浏览', () => {
  const {members}=indexNetwork(graph);
  assert.deepEqual(graphScope(graph,members,'对象').edges.map(e => e.id),['one']);
  assert.deepEqual(graphScope(graph,members,'方法').nodes.map(n => n.id),[a.id,c.id,b.id]);
  assert.deepEqual(graphScope(graph,members,unlinkedGroup),{nodes:[d],edges:[]});
  assert.equal(graphScope(graph,members,'失效的旧范围'),graph);
});

test('目录可按作者、题名及连线主题查找，搜主题不会带入当前结果以外的文献', () => {
  const {members}=indexNetwork(graph);
  assert.deepEqual(matchingPapers([a,d],' 方 法 ',members).map(n => n.id),[a.id]);
  assert.ok(matchingPapers(graph.nodes,a.title,members).some(n => n.id === a.id));
  assert.ok(matchingPapers(graph.nodes,b.authors![0],members).some(n => n.id === b.id));
  assert.deepEqual(matchingPapers(graph.nodes,'不相符的词',members),[]);
});

test('研究空间从主题总览进入整图，搜索保留结果范围，旧选线链接仍能定位', () => {
  const {members} = indexNetwork(graph);
  function view(query:string, source:'workbench'|'search' = 'workbench') {
    return resolveLiteratureView(graph, members, new URLSearchParams(query), source);
  }
  assert.ok(view('').overview);
  assert.equal(view('paperGroup=方法').overview, false);
  assert.equal(view('paperGroup=方法').selection, undefined);
  assert.equal(view('paperRelation=three').group, '方法');
  assert.equal(view('paperRelation=three').selection?.id, 'three');
  assert.equal(view('paperGroup=对象&paperRelation=three').selection, undefined);
  assert.equal(view('paperFocus=' + d.id).group, unlinkedGroup);
  assert.equal(view('paperRelation=过期').overview, true);
  assert.equal(view('paperView=groups&paperRelation=one').selection, undefined);
  assert.deepEqual(view('', 'search'), {group:'', overview:false, selection:undefined});
  assert.equal(view('paperRelation=three', 'search').group, '');
  assert.equal(view('paperRelation=three', 'search').selection?.id, 'three');
  assert.equal(view('paperGroup=过期主题', 'search').group, '');
});
