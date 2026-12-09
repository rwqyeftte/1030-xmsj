import {lazy,useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import type {AppData} from '../contracts/domain';
import {projectTitle} from './presentation';
import {uid,useApp} from './store';
import {boardReturnPath,Link,Modal,nav,returnPath,useLocation} from './ui';
import {whiteboardPath} from './whiteboards';
import {boardProjectId,canvasUrl,lastOpenedCanvas,literatureGraphUrl,workbenchUrl} from './workbench-navigation';
import Icon from './WorkspaceIcon';
import WorkspaceMap from './WorkspaceMap';

const LiteratureGraph=lazy(()=>import('./LiteratureGraph'));
const LegacyWorkspacePage=lazy(()=>import('./LegacyWorkspacePage'));

function BoardSwitcher({data,active,onCreate}:{data:AppData;active:string;onCreate:()=>void}) {
  const [open,setOpen]=useState(false);
  const region=useRef<HTMLDivElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    if(!open)return;
    function outside(event:Event) {
      if(event.target instanceof Node&&!region.current?.contains(event.target))setOpen(false);
    }
    function escape(event:KeyboardEvent) {
      if(event.key==='Escape'){event.preventDefault();setOpen(false);trigger.current?.focus();}
    }
    document.addEventListener('pointerdown',outside);
    document.addEventListener('focusin',outside);
    document.addEventListener('keydown',escape);
    return ()=>{
      document.removeEventListener('pointerdown',outside);
      document.removeEventListener('focusin',outside);
      document.removeEventListener('keydown',escape);
    };
  },[open]);
  const boards=open?data.projects.filter(p=>p.ownerId===data.session.userId&&p.status==='active').flatMap(p=>[
    {name:projectTitle(p),url:canvasUrl(p.id),nested:false},
    ...(data.whiteboards??[]).filter(b=>b.projectId===p.id).map(b=>({
      name:whiteboardPath(data,p.id,b.id).slice(1).map(part=>part.title).join(' / '),url:canvasUrl(p.id,b.id),nested:true,
    })).sort((a,b)=>a.name.localeCompare(b.name,'zh-CN')),
  ]):[];
  return <div className="canvas-switch" ref={region}>
    <button type="button" className="canvas-switch-trigger" ref={trigger} aria-label="切换白板" aria-expanded={open}
      aria-controls={open?'canvas-switch-menu':undefined} onClick={()=>setOpen(!open)}><span>切换白板</span><Icon name="down" size={13}/></button>
    {open&&<nav className="canvas-switch-menu" id="canvas-switch-menu" aria-label="切换白板">
      <div className="canvas-switch-list">{boards.map(b=><Link key={b.url} to={b.url} onClick={()=>setOpen(false)}
        aria-current={active===b.url?'page':undefined} className={b.nested?'nested':undefined}>
        <Icon name="board" size={16}/><span>{b.name}</span>{active===b.url&&<Icon name="check" size={14}/>}
      </Link>)}</div>
      <div className="canvas-switch-footer">
        <button onClick={()=>{setOpen(false);onCreate();}}><Icon name="plus" size={16}/>新建白板</button>
      </div>
    </nav>}
  </div>;
}

export default function KnowledgeWorkspace({children,screen}:{children?:ReactNode;screen:string}) {
  const {data,commit,openProjectPicker}=useApp();
  const loc=useLocation();
  const params=new URLSearchParams(loc.search);
  const projectId=boardProjectId(loc.pathname);
  const focusId=params.get('focusNodeId');
  const boardId=params.get('boardId')||data.boardNodes.find(n=>n.projectId===projectId&&n.id===focusId)?.boardId;
  const boardPath=projectId?whiteboardPath(data,projectId,boardId):[];
  const isBoard=screen==='P14';
  const isMap=screen==='P13';
  const isLibrary=screen==='P10';
  const isLiterature=screen==='literature';
  const origin=(isLiterature||isBoard)?new URL(returnPath('/'),window.location.origin):undefined;
  const isIndex=isMap||isLibrary||isLiterature;
  const literatureResources=useMemo(()=>isLiterature
    ? data.resources.filter(r=>r.visibility==='public'&&(r.mediaType==='paper'||r.catalogOrigin==='local_catalog'))
    : [],[isLiterature,data.resources]);
  const graphProjectId=isLiterature?params.get('projectId'):null;
  const graphProject=graphProjectId&&data.session.userId?data.projects.find(p=>p.id===graphProjectId&&p.ownerId===data.session.userId):undefined;
  const graphBoardId=graphProject&&data.whiteboards?.find(b=>b.projectId===graphProject.id&&b.id===params.get('boardId'))?.id;
  const graphBack=graphProject?boardReturnPath(graphProject.id):null;
  const recent=lastOpenedCanvas(data);
  const listLocation=useRef<string>();
  const libraryLocation=useRef<string>();
  const archived=data.projects.some(p=>p.id===projectId&&p.ownerId===data.session.userId&&p.status==='archived');
  const listUrl=origin?.pathname===workbenchUrl?origin.pathname+origin.search:
    listLocation.current??(archived||graphProject?.status==='archived'?workbenchUrl+'?status=archived':workbenchUrl);
  const libraryUrl=origin?.pathname==='/me/library'?origin.pathname+origin.search:libraryLocation.current??'/me/library';
  const [creating,setCreating]=useState(false);
  const [name,setName]=useState('');
  useEffect(()=>{
    if(isMap)listLocation.current=loc.pathname+loc.search;
    if(isLibrary)libraryLocation.current=loc.pathname+loc.search;
  },[isMap,isLibrary,loc.pathname,loc.search]);
  function createBoard() {
    if(!name.trim())return;
    const id=uid('project');
    const saved=commit(d=>{
      d.projects.push({id,ownerId:d.session.userId!,title:name.trim(),question:'',status:'active',updatedAt:new Date().toISOString(),isDemo:false});
    },'白板已创建');
    if(saved){setCreating(false);nav(canvasUrl(id));}
  }
  function newBoard(){setName('');setCreating(true);}
  const parent=boardId&&boardPath.length>1?boardPath.at(-2):undefined;
  const backTo=projectId?canvasUrl(projectId,boardId):recent&&canvasUrl(recent.project.id,recent.board?.id);
  return <div className={'knowledge-desk whiteboard-desk'+(isIndex?' workbench-index':'')}>
    {!isIndex&&<header className="canvas-topbar">
      <nav className="canvas-home" aria-label="全站导航" data-testid="global-nav">
        <Link to="/" aria-label="首页" title="返回网站首页"><Icon name="home" size={17}/><span>首页</span></Link>
        <Link className="workbench-crumb" to={listUrl} aria-label="研究空间"><Icon name="grid" size={15}/><span>研究空间</span></Link>
      </nav>
      {isBoard?<div className="canvas-board-heading">
        {parent&&<Link className="canvas-parent" aria-label={'上一级白板：'+parent.title} title={parent.title} to={canvasUrl(projectId!,parent.id)}><Icon name="left" size={13}/><span>{parent.title}</span></Link>}
        <h1 title={boardPath.map(p=>p.title).join(' / ')}>{boardPath.at(-1)?.title||'白板'}</h1>
        <BoardSwitcher key={projectId+'@'+boardId} data={data} active={canvasUrl(projectId!,boardId)} onCreate={newBoard}/>
      </div>:backTo?<Link className="canvas-back" to={backTo}><Icon name="left" size={14}/>返回白板</Link>:null}
      {isBoard&&<div id="board-header-actions" className="canvas-header-actions"/>}
    </header>}
    <div className="desk-surface">{isIndex?<div className="workbench-content">
      <header className="desk-page-head">
        <h1>研究空间</h1>
        {origin?.pathname==='/search/results'
          ? <Link className="canvas-back" to={origin.pathname+origin.search}><Icon name="left" size={15}/>返回搜索结果</Link>
          : graphBack&&<Link className="canvas-back" to={graphBack}><Icon name="left" size={15}/>返回白板</Link>}
        {isMap&&<button className="desk-primary" onClick={newBoard}><Icon name="plus" size={16}/>新建白板</button>}
      </header>
      <nav className="workbench-views" aria-label="研究空间视图">
        <Link to={isMap?loc.pathname+loc.search:listUrl} aria-current={isMap?'page':undefined}><Icon name="board" size={17}/>我的白板</Link>
        <Link to={isLibrary?loc.pathname+loc.search:libraryUrl} aria-current={isLibrary?'page':undefined}><Icon name="folder" size={17}/>我的资料</Link>
        <Link to={isLiterature?loc.pathname+loc.search:literatureGraphUrl} preserveContext={!isLiterature} aria-current={isLiterature?'page':undefined}>
          <Icon name="relations" size={17}/>主题文献关联图
        </Link>
      </nav>
      {isMap?<WorkspaceMap/>:isLiterature?<LiteratureGraph
        resources={literatureResources}
        onAddToProject={params.has('projectId')&&graphProject?.status!=='active'?undefined:
          refs=>openProjectPicker(refs,graphProject&&graphBoardId?{projectId:graphProject.id,boardId:graphBoardId}:undefined)}
      />:children}
    </div>
      :screen==='workspace'?<LegacyWorkspacePage projectId={recent?.project.id} boardId={recent?.board?.id}/>
      :children}</div>
    {creating&&<Modal title="新建白板" onClose={()=>setCreating(false)}><form className="canvas-create-form" onSubmit={e=>{e.preventDefault();createBoard();}}>
      <label>白板名称<input data-initial-focus="" autoFocus required value={name} onChange={e=>setName(e.target.value)}/></label>
      <div className="actions"><button type="button" onClick={()=>setCreating(false)}>取消</button><button className="primary" disabled={!name.trim()}>创建白板</button></div>
    </form></Modal>}
  </div>;
}
