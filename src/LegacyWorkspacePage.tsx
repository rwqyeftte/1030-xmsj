// Direct links from the previous workspace still open the user's saved content.
import {useState} from 'react';
import type {ObjectRef} from '../contracts/domain';
import CardWorkspace,{WorkspaceCardDetail,type CardApp} from './CardWorkspace';
import {ReaderChat} from './ReaderChat';
import {featuredMaterial,hasStudySource} from './featured';
import {resourceTitle} from './presentation';
import {useApp} from './store';
import {Link,nav,useLocation} from './ui';
import {workspaceCardUrl,workbenchUrl} from './workbench-navigation';

function ReadingChat() {
  const {data}=useApp();
  const resources=data.resources.filter(r=>r.visibility==='public'&&!r.isDemo&&featuredMaterial(r)&&hasStudySource(data,r));
  const [id,setId]=useState(resources[0]?.id||'');
  const resource=resources.find(r=>r.id===id);
  return <section className="desk-reading-chat"><h1>阅读问答</h1>
    <label>参考资料<select value={id} onChange={e=>setId(e.target.value)}>{resources.map(r=>
      <option key={r.id} value={r.id}>{resourceTitle(r)}</option>)}</select></label>
    {resource?<ReaderChat key={resource.id} resource={resource}/>:<p>暂无可用于问答的馆藏资料。</p>}
  </section>;
}

const savedApps:CardApp[]=['library','inbox','journal','tags','highlights'];
export default function LegacyWorkspacePage({projectId,boardId}:{projectId?:string;boardId?:string}) {
  const loc=useLocation();
  const app=loc.pathname.split('/').at(-1);
  const params=new URLSearchParams(loc.search);
  const openCard=(ref:ObjectRef)=>nav(workspaceCardUrl(ref));
  if(app==='chat')return <ReadingChat/>;
  if(app==='card'){
    const kind=params.get('kind'),id=params.get('id');
    if(id&&(kind==='idea'||kind==='note'||kind==='resource'))return <section className="desk-card-tab">
      <WorkspaceCardDetail key={kind+id} cardRef={{kind,id}} projectId={projectId} boardId={boardId} onOpenCard={openCard}/>
    </section>;
  }
  const saved=savedApps.find(item=>item===app);
  if(saved)return <CardWorkspace key={saved+':'+(params.get('tagId')||'')} app={saved} initialTag={params.get('tagId')||undefined}
    projectId={projectId} boardId={boardId} onOpenCard={openCard}/>;
  return <section className="desk-empty"><h1>页面未找到</h1><Link to={workbenchUrl}>返回研究空间</Link></section>;
}
