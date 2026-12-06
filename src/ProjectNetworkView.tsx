import {useLayoutEffect,useMemo,useRef} from 'react';
import type {AppData,Project} from '../contracts/domain';
import ContextNetwork from './ContextNetwork';
import {projectTitle} from './presentation';
import {buildProjectNetwork} from './project-network';
import {useQuery} from './ui';

export default function ProjectNetworkView({data,project,boardId}:{data:AppData;project:Project;boardId?:string}) {
  const graph=useMemo(()=>buildProjectNetwork(data,project.id),[data,project.id]);
  const surface=useRef<HTMLElement>(null);
  const selected=useQuery().get('networkRelation');
  const currentEdge=useRef(selected);
  currentEdge.current=selected;
  const scrollKey='board-network:scroll:'+JSON.stringify([data.session.userId,project.id,boardId]);

  useLayoutEffect(()=>{
    const el=surface.current;
    if(!el)return;
    let top=0;
    const track=()=>{top=el.scrollTop;};
    el.addEventListener('scroll',track,{passive:true});
    // The diagram measures its responsive layout before the nested scroller can be restored.
    const frame=requestAnimationFrame(()=>{
      let saved;
      try {saved=JSON.parse(sessionStorage.getItem(scrollKey)||'null');} catch {}
      if(saved && saved.edge===currentEdge.current && Number.isFinite(saved.top)){
        el.scrollTop=saved.top;
      } else if(currentEdge.current) {
        el.querySelector('.lit-evidence')?.scrollIntoView({block:'nearest'});
      }
      track();
    });
    return ()=>{
      cancelAnimationFrame(frame);
      el.removeEventListener('scroll',track);
      try {sessionStorage.setItem(scrollKey,JSON.stringify({edge:currentEdge.current,top}));} catch {}
    };
  },[scrollKey]);
  return <section ref={surface} className="board-network-surface" aria-label="白板内的项目关系网">
    <ContextNetwork graph={graph} title={projectTitle(project)+' · 项目关系网'}
      emptyText="项目里还没有文献或资料。将资料加入这个项目后，就能在这里查看关联。"/>
  </section>;
}
