import assert from 'node:assert/strict';
import test from 'node:test';
import type {Resource} from '../contracts/domain';
import fixtures from '../contracts/fixtures.json';
import {catalogNetwork} from '../src/context-network';

const source=fixtures.resources[0] as Resource;
function record(id:string,authors:string[],subjects:string[]):Resource {
  return {...source,id,authors,subjects};
}

test('两份资料共享的编目字段有各自的证据，重复条目和未署名不增加关联',()=>{
  const a=record('A',['张三','未署名'],['设计','地毯','演示']);
  const b=record('B',['佚名','张三'],['地毯','设计','演示']);
  const {nodes,edges}=catalogNetwork([a,a,b]);
  assert.deepEqual(nodes,[]);
  assert.deepEqual(edges.map(e=>e.category),['共同作者','共同主题标签']);
  assert.equal(edges[0].label,'张三');
  assert.deepEqual(edges[1].evidence.map(e=>[e.href,e.quote]),[
    ['/resources/A','设计、地毯、演示'],['/resources/B','地毯、设计、演示']
  ]);
  assert.deepEqual(catalogNetwork([record('C',['佚名'],['演示']),record('D',['佚名'],['演示'])]),{nodes:[],edges:[]});
});

test('三份及以上资料共用一个主题节点，只有两份共享的标签保留为直接连线',()=>{
  const records=['A','B','C'].map((id,i)=>record(id,[],i<2?['图案','地毯']:['图案']));
  const graph=catalogNetwork(records);
  assert.equal(graph.nodes.length,1);
  assert.equal(graph.nodes[0].title,'图案');
  assert.deepEqual(graph.edges.filter(e=>e.from===graph.nodes[0].id).map(e=>e.to),['A','B','C']);
  assert.ok(graph.edges.some(e=>e.from==='A' && e.to==='B' && e.label==='地毯'));
  assert.deepEqual(graph.edges.map(e=>e.id).sort(),catalogNetwork([...records].reverse()).edges.map(e=>e.id).sort());
});
