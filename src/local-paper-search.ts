import {useEffect,useMemo,useState} from 'react';
import {paperIndexUrl,craftIndexUrl} from './catalog-hosting';

export type LocalPaperIndex=Record<string,{version:string;pages:string[]}>;
const loaded=new Map<string,LocalPaperIndex>();
const pending=new Map<string,Promise<LocalPaperIndex>>();

function loadIndex(url:string) {
  const cached=loaded.get(url);
  if(cached)return Promise.resolve(cached);
  const existing=pending.get(url);
  if(existing)return existing;
  const request=fetch(url).then(async response=>{
    if(!response.ok)throw new Error('逐页索引不可用');
    const index:LocalPaperIndex=await response.json();
    loaded.set(url,index);
    return index;
  }).finally(()=>pending.delete(url));
  pending.set(url,request);
  return request;
}

// Only load the source folders in scope. An unavailable folder must not discard another folder's hits.
export function useLocalPaperIndex(enabled:boolean,source:string|null) {
  const urls=useMemo(()=>{
    if(!enabled)return [];
    if(source==='craft_folder')return [craftIndexUrl];
    if(source==='paper_folder')return [paperIndexUrl];
    return [paperIndexUrl,craftIndexUrl];
  },[enabled,source]);
  const [attempt,setAttempt]=useState(0);
  const [completed,setCompleted]=useState<{urls:string[];attempt:number}>();
  useEffect(()=>{
    if(!urls.length)return;
    let active=true;
    Promise.allSettled(urls.map(loadIndex)).then(()=>{
      if(active)setCompleted({urls,attempt});
    });
    return ()=>{active=false;};
  },[urls,attempt]);
  const index=useMemo(()=>{
    const sources=urls.flatMap(url=>loaded.has(url)?[loaded.get(url)!]:[]);
    return sources.length?Object.assign({},...sources) as LocalPaperIndex:undefined;
  },[urls,completed]);
  const missing=urls.some(url=>!loaded.has(url));
  const failed=missing&&completed?.urls===urls&&completed.attempt===attempt;
  return {index,loading:missing&&!failed,failed,retry:()=>setAttempt(value=>value+1)};
}
