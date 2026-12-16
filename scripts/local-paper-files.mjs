import {craftRoot,craftCovers,craftReadings,hasCraftOriginals} from './craft-collection.mjs';
import {craftBook,writeCraftBook} from './craft-book.mjs';
import {createSourceVerifier,isLocal} from './local-source-files.mjs';
import {pdfPartNames,readMultipartPdf} from './catalog-parts.mjs';
import {randomUUID} from 'node:crypto';
import {mkdir,open,readFile,rename,rm,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {pipeline} from 'node:stream/promises';

// PDF pages and citations use an immutable source hash, even when a file is renamed.
function validRange(header,size) {
  const m=/^bytes=(\d*)-(\d*)$/.exec(header);
  if (!m || (!m[1]&&!m[2])) return;
  const from=m[1]?Number(m[1]):Math.max(0,size-Number(m[2]));
  const to=m[1]&&m[2]?Math.min(size-1,Number(m[2])):size-1;
  if (Number.isSafeInteger(from)&&Number.isSafeInteger(to)&&from>=0&&from<=to) return {from,to};
}

export function localPaperHandler({catalogFile,paperRoot,cacheRoot,searchIndexFile,publishedRoot,readingFiles,bookCache,prefix='/api/local-papers/'}) {
  const matchingFile=createSourceVerifier();
  const restoring=new Map();
  async function restoreParts(filename,version) {
    const bytes=await readMultipartPdf(publishedRoot,filename,version);
    await mkdir(cacheRoot,{recursive:true});
    const temporary=join(cacheRoot,filename+'.'+randomUUID()+'.tmp');
    try {
      await writeFile(temporary,bytes,{flag:'wx'});
      await rename(temporary,join(cacheRoot,filename));
    } finally {
      await rm(temporary,{force:true});
    }
  }
  async function readCached(directory,filename,version,restore) {
    const cached=await matchingFile(directory,filename,version);
    if(cached)return cached;
    if(!restoring.has(filename)) {
      restoring.set(filename,restore().finally(()=>restoring.delete(filename)));
    }
    await restoring.get(filename);
    return matchingFile(directory,filename,version);
  }
  async function readPublished(filename,version) {
    if(!pdfPartNames(filename).length)return matchingFile(publishedRoot,filename,version);
    return readCached(cacheRoot,filename,version,()=>restoreParts(filename,version));
  }
  return async (req,res,next)=>{
    const path=(req.url||'').split('?')[0];
    if(!path.startsWith(prefix)) return next();
    const stop=(status)=>{
      res.statusCode=status;
      res.setHeader('Cache-Control','no-store');
      res.end();
    };
    if(!isLocal(req)) return stop(403);
    if(path===prefix+'search-index' && searchIndexFile) {
      if(req.method!=='GET'&&req.method!=='HEAD') {
        res.setHeader('Allow','GET, HEAD');
        return stop(405);
      }
      let file;
      try {
        file=await open(searchIndexFile,'r');
        const stat=await file.stat();
        const etag='"'+stat.size+'-'+stat.mtimeMs+'"';
        res.setHeader('ETag',etag);
        res.setHeader('Cache-Control','private, no-cache');
        res.setHeader('Cross-Origin-Resource-Policy','same-origin');
        res.setHeader('Content-Type','application/json; charset=utf-8');
        res.setHeader('X-Content-Type-Options','nosniff');
        if(req.headers['if-none-match']===etag){res.statusCode=304;return res.end();}
        res.setHeader('Content-Length',stat.size);
        res.statusCode=200;
        if(req.method==='HEAD')return res.end();
        await pipeline(file.createReadStream({autoClose:false}),res);
      } catch {
        if(!res.headersSent&&!res.destroyed)stop(503);
      } finally {
        await file?.close();
      }
      return;
    }
    const isBook=bookCache&&path===prefix+craftBook.id+'.pdf';
    const match=/^(LP-[0-9a-f]{12})(\.pdf|\.caj|-cover\.jpg)$/.exec(path.slice(prefix.length));
    if(!match&&!isBook) return stop(404);
    const id=isBook?craftBook.id:match[1];
    const extension=isBook?'.pdf':match[2];
    const cover=extension==='-cover.jpg';
    if(req.method!=='GET'&&req.method!=='HEAD') {
      res.setHeader('Allow','GET, HEAD');
      return stop(405);
    }
    let source;
    try {
      const paper=isBook?craftBook:JSON.parse(await readFile(catalogFile,'utf8'))
        .find(item=>item.id===id&&item.id==='LP-'+item.version.slice(0,12));
      if(!paper) return stop(404);
      if(extension==='.caj'&&!paper.filename.toLowerCase().endsWith('.caj'))return stop(404);
      const converted=extension==='.pdf'&&paper.pdfCache===id+'.pdf'&&paper.pdfVersion;
      const reading=extension==='.pdf' && readingFiles?.[id];
      if(reading && reading.original!==paper.version) return stop(404);
      const version=cover?paper.coverVersion:reading?.reading||converted||paper.version;
      if(isBook) {
        source=await readCached(bookCache,id+extension,version,()=>writeCraftBook(bookCache));
      } else if(cover||converted) {
        source=await matchingFile(cacheRoot,id+extension,version);
      } else if(!reading) {
        for(const name of [paper.filename,...paper.aliases]) {
          if(!name.toLowerCase().endsWith(extension)) continue;
          source=await matchingFile(paperRoot,name,version);
          if(source) break;
        }
      }
      if(!source&&publishedRoot&&!isBook)source=await readPublished(id+extension,version);
      if(!source) return stop(404);
      const {file,size}=source;
      res.setHeader('Content-Type',cover?'image/jpeg':extension==='.caj'?'application/octet-stream':'application/pdf');
      res.setHeader('Accept-Ranges','bytes');
      res.setHeader('Cache-Control','private, no-cache');
      res.setHeader('Cross-Origin-Resource-Policy','same-origin');
      res.setHeader('X-Content-Type-Options','nosniff');
      res.setHeader('ETag','"'+version+'"');
      const header=req.headers.range;
      const range=header?validRange(header,size):{from:0,to:size-1};
      if(!range) {
        res.setHeader('Content-Range','bytes */'+size);
        return stop(416);
      }
      res.statusCode=header?206:200;
      if(header) res.setHeader('Content-Range','bytes '+range.from+'-'+range.to+'/'+size);
      res.setHeader('Content-Length',range.to-range.from+1);
      if(req.method==='HEAD') return res.end();
      await pipeline(file.createReadStream({start:range.from,end:range.to}),res);
    } catch {
      if(!res.headersSent&&!res.destroyed) stop(404);
    } finally {
      await source?.file.close();
    }
  };
}

export function localPaperFilesPlugin() {
  const root=fileURLToPath(new URL('../',import.meta.url));
  const middleware=localPaperHandler({
    catalogFile:resolve(root,'contracts/local-paper-catalog.json'),
    searchIndexFile:resolve(root,'contracts/local-paper-pages.json'),
    paperRoot:resolve(root,'../论文'),
    cacheRoot:resolve(root,'.local-paper-cache'),
    publishedRoot:resolve(root,'catalog-assets/papers'),
  });
  const register=async server=>{
    server.middlewares.use(middleware);
    server.middlewares.use(localPaperHandler({
      prefix:'/api/craft-papers/',catalogFile:resolve(root,'contracts/craft-paper-catalog.json'),
      searchIndexFile:resolve(root,'contracts/craft-paper-pages.json'),paperRoot:craftRoot,cacheRoot:craftCovers,
      publishedRoot:craftReadings,bookCache:resolve(root,'.local-paper-cache'),
      readingFiles:hasCraftOriginals?undefined:JSON.parse(await readFile(join(craftReadings,'manifest.json'),'utf8')),
    }));
    // Scans may use JBIG2/JPEG2000 and CJK fonts may require external CMaps.
    server.middlewares.use('/api/local-pdf-engine',async(req,res)=>{
      const path=(req.url||'').split('?')[0];
      const allowed=/^\/(cmaps\/[\w.-]+\.bcmap|standard_fonts\/[\w.-]+\.(pfb|ttf)|wasm\/[\w.-]+\.(wasm|js))$/.test(path);
      if(!isLocal(req)||!allowed||!['HEAD','GET'].includes(req.method)) {
        res.statusCode=404;
        return res.end();
      }
      try {
        const asset=await readFile(resolve(root,'node_modules/pdfjs-dist',path.slice(1)));
        res.setHeader('Content-Type',path.endsWith('.wasm')?'application/wasm':path.endsWith('.js')?'text/javascript':'application/octet-stream');
        res.setHeader('Content-Length',asset.length);
        res.setHeader('Cache-Control','private, max-age=86400');
        res.end(req.method==='HEAD'?undefined:asset);
      } catch {
        res.statusCode=404;
        res.end();
      }
    });
  };
  return {
    name:'local-paper-files',
    configResolved(config){
      config.server.fs.deny.push('**/.local-paper-cache/**','**/论文/**','**/匠韵炫彩/**','**/craft-paper-pages.json','**/catalog-assets/craft-covers/**','**/catalog-assets/craft-reading/**','**/local-paper-pages.json','**/catalog-assets/papers/**');
    },
    configureServer:register,
    configurePreviewServer:register,
  };
}
