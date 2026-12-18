import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from '../contracts/fixtures.json';
import index from '../contracts/local-paper-pages.json';
import type {AppData,PaperJudgment,QueryRecord} from '../contracts/domain';
import {withCourseFiles} from '../src/featured';
import {withLocalPapers} from '../src/local-papers';
import {searchCatalog,searchHitUrl} from '../src/search';
import {buildSearchNetwork} from '../src/search-network';

const catalog=withCourseFiles(withLocalPapers(structuredClone(fixture) as AppData));
const q='国外买家怎么影响产品外观？只看手工艺史论文，排除算法。';
const id='LP-4233becae539';
const buyer:PaperJudgment={resourceId:id,versionId:index[id].version,page:2,relevance:'passage',
  quote:'一部分花样是海外指定的',reason:'海外订单直接指定了部分地毯花样。'};
const packaging:PaperJudgment={resourceId:'A02',versionId:'A02-catalog-v1',page:1,paragraphId:'A02-p1-abstract',
  relevance:'topic',quote:'研究叙事学在老字号包装设计上的创新应用',reason:'论文讨论传统品牌如何通过包装叙事表达文化内涵。'};
function search(matches:PaperJudgment[],rules:QueryRecord['rules']=[],params:Record<string,string>={},data=catalog,keywords=['算法']){
  const query:QueryRecord={id:'review',ownerId:null,targetProjectId:null,mode:'ai',scope:'public',q,rules,
    interpretation:{kind:'research',keywords,types:['paper'],review:{intent:q,reviewed:113,matches,discarded:0}}};
  return searchCatalog({...data,savedQueries:[query]},new URLSearchParams({queryId:query.id,...params}),index);
}

test('论文以模型选出的可核对原文为准，零命中不会回退为按字检索或全部论文',()=>{
  const result=search([buyer]);
  assert.deepEqual(result.results.map(r=>r.id),[id]);
  assert.equal(result.research?.passages,1);
  assert.deepEqual(search([]).results,[]);
  assert.deepEqual(search([],[],{},catalog,[]).results,[]);
  assert.equal(search([buyer],[],{source:'image_folder'}).results.length,0);
  const literal=searchCatalog(catalog,new URLSearchParams({types:'paper',q:'算法'}),index);
  assert.ok(literal.results.length>0);
  assert.equal(literal.research,undefined);
});

test('判据与页码同步到检索关系网，课内文字节选保留段落，主题排在局部讨论之前',()=>{
  const result=search([buyer,packaging]);
  assert.deepEqual(result.results.map(r=>r.id),['A02',id]);
  assert.equal(result.research?.topics,1);
  const hit=result.evidence.get(id)!;
  assert.equal(hit.reason,buyer.reason);
  assert.ok(hit.text.includes(buyer.quote));
  const url=searchHitUrl(result.results[1],hit);
  assert.equal(url,'/resources/'+id+'/read?page=2&view=pdf');
  assert.equal(searchHitUrl(result.results[0],result.evidence.get('A02')),'/resources/A02/read?page=1&view=text&paragraphId=A02-p1-abstract');
  const edge=buildSearchNetwork(catalog,result.results,result.evidence,q).edges.find(e=>e.id==='hit:'+id)!;
  assert.equal(edge.category,'正文线索');
  assert.ok(edge.summary.includes(buyer.reason));
  assert.ok(edge.explanation.includes(buyer.reason));
  assert.equal(edge.evidence[0].href,url);
  assert.equal(edge.evidence[0].quote,hit.text);
});

test('拒绝错误版本、错误页码、错误段落和伪造原文，已设私密的资源不再显示',()=>{
  for(const match of [{...buyer,versionId:'old'},{...buyer,page:99},{...buyer,quote:'没有出现在该页的虚构句子'},
    {...packaging,paragraphId:'not-the-original'}]){
    assert.equal(search([match]).results.length,0);
  }
  const privateData=structuredClone(catalog);
  privateData.resources.find(r=>r.id===id)!.visibility='private';
  assert.equal(search([buyer],[],{},privateData).results.length,0);
});

test('高级条件与 AI 判断可以组合，OR 额外选中的论文没有 AI 推荐标签',()=>{
  const title=(operator:'AND'|'NOT'|'OR',value='毯上新风')=>search([buyer],[{field:'title',value,operator}]);
  assert.deepEqual(title('AND').results.map(r=>r.id),[id]);
  assert.equal(title('NOT').results.length,0);
  const extra=title('OR','论知识');
  assert.ok(extra.results.some(r=>r.id==='LP-1a678563fcae'));
  assert.equal(extra.evidence.get('LP-1a678563fcae')?.relevance,undefined);
});
