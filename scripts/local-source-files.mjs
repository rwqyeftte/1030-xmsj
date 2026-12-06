import {constants} from 'node:fs';
import {open,realpath} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {isAbsolute,relative,resolve,sep} from 'node:path';

export function isLocal(req) {
  const addr=req.socket.remoteAddress;
  if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(addr)) return false;
  const host=req.headers.host||'';
  if(!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host)) return false;
  return !req.headers.origin || req.headers.origin==='http://'+host || req.headers.origin==='https://'+host;
}

export function createSourceVerifier() {
  const verified=new Map();
  return async function matchingFile(root,filename,version) {
    let file;
    try {
      if(!filename||isAbsolute(filename)||!/^[0-9a-f]{64}$/.test(version)) return;
      const parent=await realpath(root);
      const path=await realpath(resolve(parent,filename));
      const subpath=relative(parent,path);
      if(!subpath||subpath==='..'||subpath.startsWith('..'+sep)||isAbsolute(subpath)) return;
      file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW);
      const stat=await file.stat();
      if(!stat.isFile()||!stat.size) throw Error();
      const stamp=[stat.dev,stat.ino,stat.size,stat.mtimeMs,stat.ctimeMs,version].join('/');
      if(verified.get(path)!==stamp) {
        const hash=createHash('sha256');
        for await(const chunk of file.createReadStream({start:0,autoClose:false})) hash.update(chunk);
        if(hash.digest('hex')!==version) throw Error();
        verified.set(path,stamp);
      }
      return {file,size:stat.size};
    } catch {
      await file?.close();
    }
  };
}
