import {useEffect,useState} from 'react';
import {paperIndexUrl} from './catalog-hosting';

export type LocalPaperIndex=Record<string,{version:string;pages:string[]}>;
let loaded:LocalPaperIndex|undefined;
let request:Promise<LocalPaperIndex>|undefined;

function loadIndex() {
  if(!request) {
    request=fetch(paperIndexUrl).then(async response=>{
      if(!response.ok)throw new Error('文献全文索引不可用');
      const index:LocalPaperIndex=await response.json();
      loaded=index;
      return index;
    }).finally(()=>{request=undefined;});
  }
  return request;
}

// Keep the full texts out of both the published site bundle and the user's writable project data.
export function useLocalPaperIndex(enabled:boolean) {
  const [index,setIndex]=useState(loaded);
  const [failed,setFailed]=useState(false);
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    if(!enabled)return;
    if(loaded){setIndex(loaded);return;}
    let active=true;
    setFailed(false);
    loadIndex().then(value=>{if(active)setIndex(value);},()=>{if(active)setFailed(true);});
    return ()=>{active=false;};
  },[enabled,attempt]);
  return {index:enabled?index:undefined,loading:enabled&&!index&&!failed,failed:enabled&&failed,
    retry:()=>{setFailed(false);setAttempt(n=>n+1);}};
}
