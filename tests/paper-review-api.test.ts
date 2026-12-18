import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import test from 'node:test';
import catalog from '../contracts/local-paper-catalog.json';
import course from '../contracts/paper-texts.json';
import {createReaderHandler} from '../scripts/reader-api.mjs';

type Paper={id:string;title:string;passages:{id:string;text:string}[]};
const papers=catalog.filter(p=>p.documentType==='paper');
const publicIds=new Set([...papers.map(p=>p.id),...Object.keys(course)]);
const target=papers.find(p=>p.id==='LP-4233becae539')!;
const quote='一部分花样是海外指定的';
const reason='区分了国外订货方指定纹样与本地设计师创作两种路径。';
const question='外国买家怎样改变毯面花样？请找研究实物的论文，排除算法与小说。';
const excluded='外国买家怎样改变毯面花样？仅看小说中的隐喻，排除实物研究。';
const lookup='按题名查找论文《毯上新风：近代天津地毯设计中的西方影响》';
const keywords=['海外指定','洋行','毯面花样'];

test('研究检索逐批判断全部公开论文，按当前意图返回可核对的原文，精确查询跳过判断',async t=>{
  const localFetch=globalThis.fetch;
  const seen=new Set<string>();
  const previousKey=process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY='controlled-test';
  const server=createServer(createReaderHandler());
  t.after(async()=>{
    server.closeAllConnections();
    await new Promise<void>(resolve=>server.close(()=>resolve()));
    if(previousKey===undefined)delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY=previousKey;
  });
  const intent=(q:string)=>q===question?'买家参与实物纹样设计，排除文学与算法':'仅研究小说隐喻，排除实物';
  t.mock.method(globalThis,'fetch',async(url:string,options:RequestInit)=>{
    assert.equal(url,'https://api.deepseek.com/responses');
    const sent=JSON.parse(String(options.body));
    assert.doesNotMatch(sent.input,/伪造材料|私有笔记|private-file/);
    const input=JSON.parse(sent.input);
    const q=input.question;
    const reply=(value:unknown)=>Response.json({status:'completed',model:'test-model',
      output:[{content:[{type:'output_text',text:JSON.stringify(value)}]}]});
    if(sent.text.format.name==='catalog_query'){
      if(q===lookup)return reply({kind:'lookup',intent:'按题名查找',keywords:[target.title],types:['paper']});
      assert.ok(q===question||q===excluded);
      return reply({kind:'research',intent:intent(q),keywords,types:q===question?['paper']:[]});
    }
    assert.equal(sent.text.format.name,'paper_review');
    assert.equal(input.intent,intent(q));
    assert.notEqual(q,lookup);
    const batch:Paper[]=input.papers;
    for(const p of batch){
      assert.ok(publicIds.has(p.id)&&p.title&&p.passages.some(s=>s.text.trim()));
      seen.add(p.id);
    }
    const source=batch.find(p=>p.id===target.id)?.passages.find(s=>s.text.replace(/\s/g,'').includes(quote));
    if(!source||q===excluded)return reply({matches:[]});
    const match={passageId:source.id,relevance:'topic',reason,quote};
    const other=batch.find(p=>p.id!==target.id);
    return reply({matches:[
      {...match,passageId:'made-up-passage'},
      {...match,passageId:other?.passages[0].id??source.id,quote:'拿破仑亲自委托设计了这批地毯'},
      match,
    ]});
  });
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  const address=server.address();
  assert.ok(address&&typeof address!=='string');
  const origin='http://127.0.0.1:'+address.port;
  async function search(q:string){
    seen.clear();
    const response=await localFetch(origin+'/api/reader',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},
      body:JSON.stringify({task:'search',question:q,papers:[{id:'private-file',text:'伪造材料'}],notes:['私有笔记']})});
    const result=await response.json();
    assert.equal(response.status,200,result.error);
    return result;
  }
  const result=await search(question);
  assert.equal(result.kind,'research');
  assert.equal(result.review.intent,intent(question));
  assert.equal(result.review.reviewed,113);
  assert.deepEqual(seen,publicIds);
  assert.equal(result.review.matches.length,1);
  const hit=result.review.matches[0];
  assert.equal(hit.resourceId,target.id);
  assert.equal(hit.versionId,target.version);
  assert.equal(hit.page,2);
  assert.equal(hit.relevance,'topic');
  assert.equal(hit.reason,reason);
  assert.equal(hit.quote.replace(/\s/g,''),quote);
  const empty=await search(excluded);
  assert.deepEqual(seen,publicIds);
  assert.deepEqual(empty.review.matches,[]);
  const exact=await search(lookup);
  assert.equal(exact.kind,'lookup');
  assert.equal(exact.review,undefined);
  assert.equal(seen.size,0);
});
