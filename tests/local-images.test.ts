import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {AppData} from '../contracts/domain';
import fixtures from '../contracts/fixtures.json';
import legacyImages from '../contracts/local-image-catalog.json';
import albumImages from '../contracts/craft-image-catalog.json';
const records=[...legacyImages,...albumImages];
import {localImage,localImageMedia,localImagePath,withLocalImages} from '../src/local-images';
import {localImageHandler} from '../scripts/local-image-files.mjs';

test('图片目录保留原始文件名和实物题注，刷新后每个版本只有一张图和一个阅读内容',()=>{
  const base=structuredClone(fixtures) as AppData;
  const once=withLocalImages(base);
  const twice=withLocalImages(once);
  assert.equal(twice.resources.length,base.resources.length+records.length);
  assert.equal(twice.contents.length,base.contents.length+records.length);
  assert.deepEqual(once,twice);
  for(const image of records){
    const resource=twice.resources.find(r=>r.id===image.id)!;
    const source=twice.contents.find(c=>c.id===resource.contentId)!;
    assert.equal(resource.versionId,image.version);
    assert.equal(source.kind,'image');
    if(source.kind==='image')assert.deepEqual([source.width,source.height],[image.width,image.height]);
    assert.ok(resource.provenance.sourceLabel.includes(image.filename));
    assert.equal(localImageMedia(resource)?.file,localImagePath(image));
    assert.equal(localImageMedia({...resource,versionId:'old-version'}),undefined);
  }
  const single=localImage('LI-e3cefc5f68c1')!;
  assert.equal(single.filename,'p25.jpg');
  assert.ok(single.title.includes('单图'));
  assert.equal(single.date,null);
  assert.ok(records.some(row=>row.filename==='组合 1_Page_18.jpg'&&row.date==='20世纪40年代'));
  const location=Object.getOwnPropertyDescriptor(globalThis,'location');
  try {
    Object.defineProperty(globalThis,'location',{configurable:true,value:{hostname:'example.test'}});
    const publicCopy=withLocalImages(twice);
    assert.deepEqual(publicCopy.resources,base.resources);
    assert.deepEqual(publicCopy.contents,base.contents);
  } finally {
    if(location)Object.defineProperty(globalThis,'location',location);
    else Reflect.deleteProperty(globalThis,'location');
  }
});

test('原图及缩略图按各自文件版本提供，缺失缩略图可从原图显示',async()=>{
  const root=await mkdtemp(join(tmpdir(),'local-image-files-'));
  const hash=(text:string)=>createHash('sha256').update(text).digest('hex');
  const version=hash('source image'),id='LI-'+version.slice(0,12);
  const catalogFile=join(root,'index.json');
  const publishedRoot=join(root,'published');
  const handler=localImageHandler({imageRoot:root,catalogFile,thumbRoot:root,publishedRoot});
  const server=createServer((req,res)=>handler(req,res,()=>{res.writeHead(404);res.end();}));
  try{
    await writeFile(catalogFile,JSON.stringify([{version,id,thumbVersion:hash('thumbnail'),filename:'原图.jpg',aliases:[],mime:'image/jpeg'}]));
    await writeFile(join(root,'原图.jpg'),'source image');
    await writeFile(join(root,id+'.jpg'),'thumbnail');
    await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
    const address=server.address();assert.ok(address && typeof address!=='string');
    const path='http://127.0.0.1:'+address.port+'/api/local-images/'+id;
    const original=await fetch(path+'.jpg');
    assert.equal(original.headers.get('Content-Type'),'image/jpeg');
    assert.equal(await original.text(),'source image');
    assert.equal(await (await fetch(path+'-thumb.jpg')).text(),'thumbnail');
    await rm(join(root,id+'.jpg'));
    assert.equal(await (await fetch(path+'-thumb.jpg')).text(),'source image');
    await writeFile(join(root,'原图.jpg'),'new image');
    assert.equal((await fetch(path+'.jpg')).status,404);
    await mkdir(publishedRoot);
    await writeFile(join(publishedRoot,id+'.jpg'),'source image');
    await writeFile(join(publishedRoot,id+'-thumb.jpg'),'thumbnail');
    assert.equal(await (await fetch(path+'.jpg')).text(),'source image');
    assert.equal(await (await fetch(path+'-thumb.jpg')).text(),'thumbnail');
    await writeFile(join(publishedRoot,id+'.jpg'),'unverified original');
    await writeFile(join(publishedRoot,id+'-thumb.jpg'),'unverified thumbnail');
    assert.equal((await fetch(path+'.jpg')).status,404);
    assert.equal((await fetch(path+'-thumb.jpg')).status,404);
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve=>server.close(()=>resolve()));
    await rm(root,{recursive:true,force:true});
  }
});
