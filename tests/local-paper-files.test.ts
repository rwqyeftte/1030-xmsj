import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,mkdir,rm,symlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Writable} from 'node:stream';
import {localPaperHandler} from '../scripts/local-paper-files.mjs';

test('local paper service checks exact content, duplicate copies, file bounds and caller',async t=>{
  const root=await mkdtemp(join(tmpdir(),'catalog-file-test-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const paperRoot=join(root,'papers'),cacheRoot=join(root,'cache'),catalogFile=join(root,'catalog.json');
  await Promise.all([mkdir(paperRoot),mkdir(cacheRoot)]);
  const pdf=Buffer.from('%PDF-1.7\n0123456789'),hash=(data:Buffer|string)=>createHash('sha256').update(data).digest('hex');
  const version=hash(pdf),id='LP-'+version.slice(0,12);
  const original={id,version,filename:'论文.pdf',aliases:['副本.pdf']};
  const publish=(record:object)=>writeFile(catalogFile,JSON.stringify([record]));
  await publish(original);
  const searchIndexFile=join(root,'pages.json');
  const publishedRoot=join(root,'published');
  const handler=localPaperHandler({catalogFile,paperRoot,cacheRoot,searchIndexFile,publishedRoot});
  async function request(headers:Record<string,string>={},method='GET',url='/api/local-papers/'+id+'.pdf') {
    const chunks:Buffer[]=[],fields:Record<string,string>={};
    const res=Object.assign(new Writable({write(bytes,_encoding,done){chunks.push(bytes);done();}}),{
      statusCode:200,setHeader(name:string,value:string){fields[name]=String(value);},
    });
    await handler({url,method,headers:{host:'127.0.0.1',...headers},socket:{remoteAddress:'127.0.0.1'}},res,()=>assert.fail());
    return {status:res.statusCode,fields,body:Buffer.concat(chunks).toString()};
  }
  await writeFile(join(paperRoot,original.filename),pdf);
  assert.equal((await request()).body,pdf.toString());
  const head=await request({},'HEAD');
  assert.equal(head.status,200);
  assert.equal(head.body,'');
  assert.equal(head.fields['Content-Length'],String(pdf.length));
  const coverPath='/api/local-papers/'+id+'-cover.jpg';
  const cover=Buffer.from([0xff,0xd8,0xff,0xd9]);
  const coverFile=join(cacheRoot,id+'-cover.jpg');
  await writeFile(coverFile,cover);
  assert.equal((await request({},'HEAD',coverPath)).status,404);
  await publish({...original,coverVersion:hash(cover)});
  const coverHead=await request({},'HEAD',coverPath);
  assert.equal(coverHead.status,200);
  assert.equal(coverHead.fields['Content-Type'],'image/jpeg');
  assert.equal(coverHead.fields['Content-Length'],String(cover.length));
  assert.equal(coverHead.fields.ETag,'"'+hash(cover)+'"');
  await writeFile(coverFile,'changed thumbnail');
  assert.equal((await request({},'GET',coverPath)).status,404);
  for(const [range,expected] of [['bytes=0-3','%PDF'],['bytes=-3','789'],['bytes=17-','89']]){
    const response=await request({range});
    assert.equal(response.status,206);
    assert.equal(response.body,expected);
  }
  for(const range of ['bytes=20-','bytes=4-1','bytes=1-2,4-5','bytes=-0']) assert.equal((await request({range})).status,416);
  assert.equal((await request({origin:'https://elsewhere.example'})).status,403);
  assert.equal((await request({host:'elsewhere.example'})).status,403);
  assert.equal((await request({},'POST')).status,405);
  assert.equal((await request({},'GET','/api/local-papers/file.pdf')).status,404);
  const indexPath='/api/local-papers/search-index';
  assert.equal((await request({},'GET',indexPath)).status,503);
  const index=JSON.stringify({[id]:{version,pages:['第一张原页']}});
  await writeFile(searchIndexFile,index);
  const loaded=await request({},'GET',indexPath);
  assert.equal(loaded.body,index);
  assert.equal((await request({'if-none-match':loaded.fields.ETag},'GET',indexPath)).status,304);
  assert.equal((await request({origin:'https://elsewhere.example'},'GET',indexPath)).status,403);
  assert.equal((await request({},'HEAD',indexPath)).body,'');

  await writeFile(join(paperRoot,original.filename),'different original');
  assert.equal((await request()).status,404);
  await writeFile(join(paperRoot,original.aliases[0]),pdf);
  assert.equal((await request()).body,pdf.toString());
  await writeFile(join(root,'outside.pdf'),pdf);
  await symlink(join(root,'outside.pdf'),join(paperRoot,'link.pdf'));
  await publish({...original,filename:'link.pdf',aliases:['../outside.pdf']});
  assert.equal((await request()).status,404);

  const converted={...original,filename:'source.caj',pdfCache:id+'.pdf',pdfVersion:hash('%PDF-converted')};
  await publish(converted);
  await writeFile(join(cacheRoot,converted.pdfCache),'%PDF-converted');
  assert.equal((await request()).body,'%PDF-converted');
  await writeFile(join(cacheRoot,converted.pdfCache),'%PDF-edited');
  assert.equal((await request()).status,404);

  await mkdir(publishedRoot);
  await publish({...converted,coverVersion:hash(cover)});
  await writeFile(join(publishedRoot,id+'.caj'),pdf);
  await writeFile(join(publishedRoot,id+'.pdf'),'%PDF-converted');
  await writeFile(join(publishedRoot,id+'-cover.jpg'),cover);
  assert.equal((await request()).body,'%PDF-converted');
  assert.equal((await request({},'HEAD',coverPath)).fields.ETag,'"'+hash(cover)+'"');
  assert.equal((await request({},'GET','/api/local-papers/'+id+'.caj')).body,pdf.toString());
  await publish({...original,filename:'absent.pdf',aliases:[]});
  assert.equal((await request()).status,404);
  await writeFile(join(publishedRoot,id+'.pdf'),pdf);
  assert.equal((await request({range:'bytes=0-3'})).body,'%PDF');
  assert.equal((await request({},'GET','/api/local-papers/'+id+'.caj')).status,404);
});
