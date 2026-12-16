import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {AppData} from '../contracts/domain';
import fixtures from '../contracts/fixtures.json';
import papers from '../contracts/craft-paper-catalog.json';
import book from '../contracts/craft-book.json';
import index from '../contracts/craft-paper-pages.json';
import {withLocalImages} from '../src/local-images';
import {withLocalPapers} from '../src/local-papers';
import {searchCatalog,searchHitUrl} from '../src/search';

test('画集是单册图书，整册检索只计一次，题名、设计师、图注与原文件名可定位到页',()=>{
  const data=withLocalImages(withLocalPapers(structuredClone(fixtures) as AppData));
  const find=(params:Record<string,string>)=>searchCatalog(data,new URLSearchParams(params),index);
  const shelf=find({source:'craft_folder',sort:'catalog'});
  assert.deepEqual(shelf.results.map(item=>item.id),[book.id]);
  assert.deepEqual(shelf.typeCounts,{book:1});
  assert.ok(papers.every((row,i)=>row.order===i+1 && !data.resources.some(r=>r.id===row.id)));
  for(const name of ['匠韵炫彩','匠韵渲彩','《匠韵渲彩》']){
    assert.deepEqual(find({q:name}).results.map(item=>item.id),[book.id]);
  }
  for(const source of ['paper_folder','image_folder']){
    assert.ok(find({source}).results.every(item=>item.id!==book.id));
  }
  for(const [q,page] of [['1986年五月中旬',12],['16朱雀2.3.pdf',16],['周蕴华',16],['西北之行',12],['封三',51],
    ['青龙篇',3],['白虎篇',9],['朱雀篇',14],['玄武篇',43]] as const){
    const result=find({q,source:'craft_folder'});
    assert.deepEqual(result.results.map(r=>r.id),[book.id]);
    const hit=result.evidence.get(book.id);
    assert.equal(hit?.page,page,q);
    assert.equal(searchHitUrl(result.results[0],hit),'/resources/'+book.id+'/read?page='+page+'&view=pdf');
  }
  data.savedQueries.push({id:'designer',scope:'public',ownerId:null,q:'',mode:'standard',
    rules:[{field:'author',operator:'AND',value:'周蕴华'}]});
  assert.equal(find({source:'craft_folder',queryId:'designer'}).evidence.get(book.id)?.page,16);
  assert.equal(find({source:'craft_folder',subjects:'朱雀篇'}).evidence.get(book.id)?.page,14);
});
