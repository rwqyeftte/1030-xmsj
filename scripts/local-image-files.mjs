import {craftRoot,craftCovers,craftReadings} from './craft-collection.mjs';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {pipeline} from 'node:stream/promises';
import {createSourceVerifier,isLocal} from './local-source-files.mjs';

const extensions={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};

export function localImageHandler({imageRoot,catalogFile,thumbRoot,publishedRoot,prefix='/api/local-images/'}) {
  const matchingFile=createSourceVerifier();
  return async (req,res,next)=>{
    const path=(req.url||'').split('?')[0];
    if(!path.startsWith(prefix))return next();
    const stop=status=>{res.statusCode=status;res.setHeader('Cache-Control','no-store');res.end();};
    if(!isLocal(req))return stop(403);
    if(req.method!=='GET'&&req.method!=='HEAD'){res.setHeader('Allow','GET, HEAD');return stop(405);}
    const match=/^(LI-[a-f0-9]{12})(-thumb)?\.(jpg|png|webp)$/.exec(path.slice(prefix.length));
    if(!match)return stop(404);
    const [,id,thumbnail,ext]=match;
    let source;
    try {
      const records=JSON.parse(await readFile(catalogFile,'utf8'));
      const record=records.find(item=>item.id===id&&id==='LI-'+item.version.slice(0,12));
      if(!record || !(record.mime in extensions) || ext!==(thumbnail?'jpg':extensions[record.mime]))return stop(404);
      let version=record.version,mime=record.mime;
      if(thumbnail) {
        source=await matchingFile(thumbRoot,id+'.jpg',record.thumbVersion);
        if(!source&&publishedRoot)source=await matchingFile(publishedRoot,id+'-thumb.jpg',record.thumbVersion);
        if(source){version=record.thumbVersion;mime='image/jpeg';}
      }
      if(!source) {
        for (const filename of [record.filename,...record.aliases]) {
          source=await matchingFile(imageRoot,filename,record.version);
          if(source)break;
        }
        if(!source&&publishedRoot)source=await matchingFile(publishedRoot,id+'.'+extensions[record.mime],record.version);
      }
      if(!source)return stop(404);
      res.setHeader('Content-Type',mime);
      res.setHeader('Cache-Control','private, no-cache');
      res.setHeader('ETag','"'+version+'"');
      res.setHeader('Cross-Origin-Resource-Policy','same-origin');
      res.setHeader('X-Content-Type-Options','nosniff');
      if(req.headers['if-none-match']==='"'+version+'"'){res.statusCode=304;return res.end();}
      res.setHeader('Content-Length',source.size);
      if(req.method==='HEAD')return res.end();
      await pipeline(source.file.createReadStream({autoClose:false}),res);
    } catch {
      if(!res.headersSent&&!res.destroyed)stop(404);
    } finally {
      await source?.file.close();
    }
  };
}

export function localImageFilesPlugin() {
  const root=fileURLToPath(new URL('../',import.meta.url));
  const handler=localImageHandler({
    catalogFile:resolve(root,'contracts/local-image-catalog.json'),
    imageRoot:resolve(root,'../图片'),thumbRoot:resolve(root,'.local-image-cache'),publishedRoot:resolve(root,'catalog-assets/images'),
  });
  const register=server=>{
    server.middlewares.use(handler);
    server.middlewares.use(localImageHandler({
      prefix:'/api/craft-images/',catalogFile:resolve(root,'contracts/craft-image-catalog.json'),
      imageRoot:craftRoot,thumbRoot:craftCovers,publishedRoot:craftReadings,
    }));
  };
  return {
    name:'local-image-files',
    configResolved(config){config.server.fs.deny.push('**/图片/**','**/.local-image-cache/**','**/catalog-assets/images/**');},
    configureServer:register,configurePreviewServer:register,
  };
}
