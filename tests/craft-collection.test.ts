import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {AppData} from '../contracts/domain';
import fixtures from '../contracts/fixtures.json';
import papers from '../contracts/craft-paper-catalog.json';
import covers from '../contracts/craft-image-catalog.json';
import index from '../contracts/craft-paper-pages.json';
import {withLocalImages} from '../src/local-images';
import {withLocalPapers} from '../src/local-papers';
import {searchCatalog,searchHitUrl} from '../src/search';

test('同册分件按装订顺序检索，书名与目录别名均有效，原页命中可回读',()=>{
  const data=withLocalImages(withLocalPapers(structuredClone(fixtures) as AppData));
  const find=(params:Record<string,string>)=>searchCatalog(data,new URLSearchParams(params),index);
  const expected=[...papers,...covers].sort((a,b)=>a.order-b.order).map(item=>item.id);
  assert.deepEqual(find({source:'craft_folder',sort:'catalog'}).results.map(item=>item.id),expected);
  for(const name of ['匠韵炫彩','匠韵渲彩']){
    assert.deepEqual(new Set(find({q:name}).results.map(item=>item.id)),new Set(expected));
  }
  for(const source of ['paper_folder','image_folder']){
    assert.ok(find({source}).results.every(item=>!expected.includes(item.id)));
  }
  const query=find({q:'1986年五月中旬',source:'craft_folder'});
  const northwest=query.results.find(item=>item.title.includes('西北之行'));
  assert.ok(northwest);
  assert.equal(query.evidence.get(northwest.id)?.page,1);
  assert.match(searchHitUrl(northwest,query.evidence.get(northwest.id))!,/read\?page=1&view=pdf$/);
  data.savedQueries.push({id:'designer',scope:'public',ownerId:null,q:'',mode:'standard',
    rules:[{field:'author',operator:'AND',value:'周蕴华'}]});
  assert.ok(find({source:'craft_folder',queryId:'designer'}).results.some(item=>item.title==='周蕴华地毯图案'));
  assert.equal(find({q:'16朱雀2.3.pdf'}).results[0].title,'周蕴华地毯图案');
});
