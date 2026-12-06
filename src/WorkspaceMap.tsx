import {useState} from 'react';
import type {Project} from '../contracts/domain';
import {projectTitle} from './presentation';
import BoardThumbnail from './BoardThumbnail';
import {useApp} from './store';
import {Link,Modal,useQuery,nav} from './ui';
import {canvasUrl,lastOpenedCanvas,projectNetworkUrl} from './workbench-navigation';
import Icon from './WorkspaceIcon';
import WhiteboardActions from './WhiteboardActions';
import {whiteboardPath} from './whiteboards';
import {isWorkspaceCardTrashed} from './workspace-cards';
import './WorkspaceMap.css';

export default function WorkspaceMap() {
  const {data,commit,review,reviewState}=useApp();
  const params=useQuery();
  const query=params.get('q')||'';
  const term=query.trim().toLocaleLowerCase();
  const archived=params.has('status')?params.get('status')==='archived':reviewState==='archived';
  function search(value:string) {
    const next=new URLSearchParams(params);
    if(value)next.set('q',value);else next.delete('q');
    nav('/me/projects'+(next.size?'?'+next:''),{replace:true,preserveScroll:true});
  }
  function show(archive:boolean) {
    if(archive===archived)return;
    const next=new URLSearchParams(params);
    next.set('status',archive?'archived':'active');
    nav('/me/projects?'+next);
  }
  const [edit,setEdit]=useState<{project:Project;archive:boolean}|null>(null);
  const [title,setTitle]=useState('');
  const [question,setQuestion]=useState('');
  const recent=!archived&&!term&&!review?lastOpenedCanvas(data):undefined;
  const recentTitle=recent&&whiteboardPath(data,recent.project.id,recent.board?.id).map(part=>part.title).join(' / ');
  const projects=data.projects.filter(p=>p.ownerId===data.session.userId&&(p.status==='archived')===archived)
    .sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))
    .flatMap(project=>{
      const children=(data.whiteboards??[]).filter(b=>b.projectId===project.id);
      if(!term)return [{project,children,expand:false}];
      const matching=children.filter(b=>b.title.toLocaleLowerCase().includes(term));
      const matchesProject=(projectTitle(project)+' '+project.question).toLocaleLowerCase().includes(term);
      if(!matchesProject&&!matching.length)return [];
      return [{project,children:matchesProject?children:matching,expand:matching.length>0}];
    });
  return <section className="whiteboard-map">
    {recent&&<Link className="map-resume" to={canvasUrl(recent.project.id,recent.board?.id)} aria-label={'继续上次白板 '+recentTitle}>
      <span>继续上次白板</span><strong>{recentTitle}</strong><Icon name="right" size={15}/>
    </Link>}
    <div className="map-controls"><button aria-pressed={!archived} onClick={()=>show(false)}>进行中</button><button aria-pressed={archived} onClick={()=>show(true)}>已归档</button>
      <label className="desk-search-field"><Icon name="search" size={15}/><input type="search" aria-label="搜索白板" placeholder="搜索白板" value={query} onChange={e=>search(e.target.value)}/></label>
    </div>
    <div className="project-card-grid map-cards">{projects.map(({project:p,children,expand})=><article key={p.id}>
      <Link className="map-card-link" aria-label={projectTitle(p)} to={canvasUrl(p.id)}><BoardThumbnail data={data} projectId={p.id}/><h2><Icon name="board" size={18}/>{projectTitle(p)}</h2></Link>
      <div className="map-card-meta"><small>{data.boardNodes.filter(n=>n.projectId===p.id&&!n.boardId&&!isWorkspaceCardTrashed(data,n.ref)).length} 张卡片 · {p.updatedAt.slice(0,10)}</small>
        <Link className="map-network-link" to={projectNetworkUrl(p.id)} aria-label={projectTitle(p)+'的项目关系网'}><Icon name="relations" size={14}/>项目关系网</Link>
        <details><summary aria-label={projectTitle(p)+'的更多操作'}><Icon name="more" size={17}/></summary><div>
          <Link to={`/me/projects/${p.id}/archive?view=files`}>项目文件</Link>
          <Link to={`/me/projects/${p.id}/archive?view=analysis`}>资料分析</Link>
          <Link to={`/me/projects/${p.id}/plan`}>研究计划</Link>
          {!archived&&<button onClick={()=>{setTitle(projectTitle(p));setQuestion(p.question);setEdit({project:p,archive:false});}}>重命名</button>}<button onClick={()=>setEdit({project:p,archive:true})}>{archived?'恢复白板':'归档白板'}</button></div></details>
      </div>
      {!!children.length&&<details className="map-children" open={expand}><summary>子白板（{children.length}）</summary><ul>
        {children.map(b=><li key={b.id}><Link to={canvasUrl(p.id,b.id)}>{whiteboardPath(data,p.id,b.id).slice(1).map(part=>part.title).join(' / ')}</Link>
          {!archived&&<WhiteboardActions board={b}/>}</li>)}
      </ul></details>}
    </article>)}</div>
    {!projects.length&&<div className="desk-empty"><Icon name="board" size={30}/><h2>{term?'没有匹配的白板':archived?'还没有归档白板':'还没有白板'}</h2></div>}
    {edit&&<Modal title={edit.archive?(archived?'恢复白板':'归档白板'):'重命名白板'} onClose={()=>setEdit(null)}><form onSubmit={e=>{e.preventDefault();if(commit(d=>{const p=d.projects.find(x=>x.id===edit.project.id&&x.ownerId===d.session.userId);if(!p)throw Error('白板已不可用');if(edit.archive)p.status=archived?'active':'archived';else {p.title=title.trim();p.question=question.trim();}p.updatedAt=new Date().toISOString();},'白板已更新'))setEdit(null);}}>
      {edit.archive?<p>{archived?'恢复后可以继续编辑':'归档后可继续查看'}「{projectTitle(edit.project)}」及其子白板。</p>:<><label>白板名称<input required value={title} onChange={e=>setTitle(e.target.value)}/></label><label>研究问题<textarea rows={3} value={question} onChange={e=>setQuestion(e.target.value)}/></label></>}
      <div className="actions"><button type="button" onClick={()=>setEdit(null)}>取消</button><button className="primary" disabled={!edit.archive&&!title.trim()}>确认</button></div>
    </form></Modal>}
  </section>;
}
