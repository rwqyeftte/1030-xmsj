import {BoardHistory,type BoardCommit} from './board-history';
import {childBoardTiles,upgradeWhiteboardLayout} from './board-layout';
import {videoAnchorLabel} from './video-annotations';
import {currentLocation} from './routing';
import {freeCardPosition} from './board-geometry';
import React, {createContext, useContext, useEffect, useMemo, useRef, useState} from 'react';
import seed from '../contracts/fixtures.json';
import {paperParagraphs} from './paper-text';
import {hasStudySource, withCourseFiles} from './featured';
import {withLocalPapers} from './local-papers';
import {withLocalImages} from './local-images';
import {retireOpenCollection} from './open-collection';
import cases from '../contracts/review_cases.json';
import type {AppData, ObjectRef, SourceAnchor} from '../contracts/domain';
import {Modal, Link} from './ui';
import {resourceTitle,projectTitle} from './presentation';
import {isWorkspaceCardTrashed} from './workspace-cards';
import {upgradeReleaseCopy} from './release-copy';
import {upgradeDemoSearchExample} from './query-presets';
import {upgradeDemoReadingExample} from './reader-example';
import {upgradeCraftBook,upgradeCraftDrafts} from './craft-book-migration';

export const STORAGE_KEY = 'literature-center:v1:data';
export {mediaLabels} from './presentation';
export const uid = (prefix='id') => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,8)}`;
export function assertWritable(d:AppData, id:string) {
  const p=d.projects.find(x=>x.id===id);
  if(!p || p.ownerId!==d.session.userId) throw new Error('目标项目不存在或不可访问。');
  if(p.status==='archived') throw new Error('项目已归档，只读。请在研究空间明确恢复后再修改。');
  return p;
}
export function requireCollection(d:AppData,id:string) {
  const collection=d.collections.find(c=>c.id===id&&c.ownerId===d.session.userId);
  if(!collection)throw Error('收藏夹不存在或不可访问。');
  return collection;
}
export function canRead(d:AppData, ref:ObjectRef) {
  if(ref.kind==='resource') {const r=d.resources.find(x=>x.id===ref.id);return !!r && (r.visibility==='public'||r.ownerId===d.session.userId);}
  if(ref.kind==='note') return d.notes.some(x=>x.id===ref.id&&x.ownerId===d.session.userId);
  return d.ideas.some(x=>x.id===ref.id&&d.projects.some(p=>p.id===x.projectId&&p.ownerId===d.session.userId));
}
export function addMembers(d:AppData, pid:string, refs:ObjectRef[]) {
  const p=assertWritable(d,pid);
  for(const ref of refs) {
    if(isWorkspaceCardTrashed(d,ref))throw Error('请先从回收站恢复卡片。');
    if(!canRead(d,ref)) throw new Error('所选对象已失效或无权限，未提交本次操作。');
    if(!d.projectMembers.some(m=>m.projectId===pid&&m.ref.kind===ref.kind&&m.ref.id===ref.id)) d.projectMembers.push({id:uid('member'),projectId:pid,ref:{...ref},selection:'candidate',reading:'unread',reason:''});
  }
  p.updatedAt=new Date().toISOString();
}
export function placeNode(d:AppData,pid:string,ref:ObjectRef,boardId?:string) {
  if (boardId && !d.whiteboards?.some(board=>board.projectId===pid && board.id===boardId)) {
    throw Error('目标白板不存在。');
  }
  addMembers(d,pid,[ref]);
  const existing=d.boardNodes.find(n=>n.projectId===pid && n.boardId===boardId && n.ref.kind===ref.kind && n.ref.id===ref.id);
  if(existing) return existing;
  const occupied=d.boardNodes.filter(n=>n.projectId===pid && n.boardId===boardId);
  const node={id:uid('node'),projectId:pid,boardId,ref:{...ref},...freeCardPosition([...occupied,...childBoardTiles(d,pid,boardId)]),width:260,height:160,groupId:null};
  d.boardNodes.push(node);return node;
}
export function anchorLabel(a:SourceAnchor) {
  if(a.kind==='text'){
    const paragraphs=paperParagraphs(a.resourceId);
    const start=paragraphs.find(p=>p.id===a.paragraphId)?.page,end=paragraphs.find(p=>p.id===a.endParagraphId)?.page;
    if(start)return `论文节选第 ${start}${end&&end!==start?'–'+end:''} 页 · 选文`;
  }
  if(a.kind==='text') return a.endParagraphId&&a.endParagraphId!==a.paragraphId?`选文 ${a.paragraphId} — ${a.endParagraphId}`:`选文 ${a.paragraphId}`;
  if(a.kind==='pdf') return `PDF 第 ${a.page} 页`+(a.selection?' · 原页选段':'');
  if(a.kind==='image') return `图像选区 (${Math.round(a.x*100)}%, ${Math.round(a.y*100)}%) · ${Math.round(a.width*100)}% × ${Math.round(a.height*100)}%`;
  if(a.kind==='video') return (a.point?'时间点 ':'时间片段 ')+videoAnchorLabel(a);
  return a.label;
}
export function download(name:string,body:string,type='text/plain;charset=utf-8') {
  const url=URL.createObjectURL(new Blob([body],{type}));const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
export function makeReviewData(id:string):AppData {
  const d=structuredClone(seed) as AppData;
  const [page,state]=id.split('__');
  if(state==='guest') d.session.userId=null;
  if(state==='empty-projects'||(page==='P13'&&state==='empty')) {d.projects=[];d.projectMembers=[];d.boardNodes=[];d.researchPlans=[];}
  if(page==='P10'&&state==='empty') {d.personalSaves=[];d.collections=[];d.resources=d.resources.filter(r=>r.ownerId!==d.session.userId);}
  if(page==='P10'&&state==='folder-empty') d.collections.forEach(c=>c.members=[]);
  if(page==='P11'&&state==='empty') d.notes=[];
  if(page==='P14'&&['empty','members-unplaced'].includes(state)) {
    d.boardNodes=d.boardNodes.filter(x=>x.projectId!=='project-demo-01');d.edgeBindings=[];
    if(state==='empty') {d.projectMembers=d.projectMembers.filter(x=>x.projectId!=='project-demo-01');d.groups=[];d.relations=[];}
  }
  if(page==='P15'&&state==='empty') d.researchPlans.filter(p=>p.projectId==='project-demo-01').forEach(p=>Object.values(p.sections).forEach(s=>{s.body='';s.refs=[];}));
  if(state==='read-only'||state==='target-read-only') d.projects.find(x=>x.id==='project-demo-01')!.status='archived';
  if(state==='restricted') {const r=d.resources.find(x=>x.id==='I05');if(r) r.access='restricted';}
  if(state==='source-missing') {
    if(page==='P07') {const r=d.resources.find(x=>x.id==='I05');if(r){r.contentId=null;r.access='metadata_only';r.availabilityNote='来源已失效，保留目录和来源记录。';}}
    else {d.contents=d.contents.filter(x=>x.resourceId!=='DEMO-TEXT'); const r=d.resources.find(x=>x.id==='DEMO-TEXT');if(r){r.contentId=null;r.access='metadata_only';r.availabilityNote='来源已失效，仅保留目录和来源位置。';}}
  }
  if(state==='anchor-invalid') d.anchors.forEach(a=>a.resourceVersionId='invalid-version');
  if(state==='shared-impact') d.projectMembers.push({id:'review-shared-note',projectId:'project-empty',ref:{kind:'note',id:'note-demo-01',revision:1},selection:'included',reading:'read',reason:'同一笔记用于两个项目'});
  if(page==='P09'&&state==='one-unavailable') {d.contents=d.contents.filter(x=>x.resourceId!=='DEMO-IMAGE');d.resources.find(x=>x.id==='DEMO-IMAGE')!.contentId=null;}
  if(page==='P04'&&state==='stale-resource') {const r=d.resources.find(x=>x.id==='DEMO-IMAGE')!;r.contentId=null;r.access='metadata_only';r.availabilityNote='推荐来源已失效，仍可查看目录。';}
  if(page==='P12'&&state==='independent') {const n=d.notes.find(x=>x.id==='note-demo-01')!;n.type='independent';n.revisions.forEach(r=>r.anchorIds=[]);n.title='尚待核查的研究想法';}
  if(page==='P13'&&state==='empty-project') d.projects=d.projects.filter(p=>p.id==='project-empty');
  if(page==='P16'&&['selected','review','duplicate','partial','storage-error','target-read-only'].includes(state)) d.importJobs.push({id:'review-import-text',targetProjectId:'project-demo-01',state:state==='selected'?'selected':'review',fileName:'导入练习.txt',blobKey:null,resourceId:null,error:null,recognitionIsMock:true});
  if(page==='P16'&&['partial','unsupported'].includes(state)) d.importJobs.push({id:'review-import-unsupported',targetProjectId:'project-demo-01',state:'failed',fileName:'未支持格式.pdf',blobKey:null,resourceId:null,error:'暂不支持导入 PDF，请转换为 TXT 后重试。',recognitionIsMock:false});
  return d;
}
export function guardArchived(before:AppData,after:AppData) {
  const tables=['projectMembers','ideas','boardNodes','groups','relations','researchPlans','whiteboards','boardObjects'] as const;
  before.projects.filter(p=>p.status==='archived'&&after.projects.find(x=>x.id===p.id)?.status==='archived').forEach(p=>{
    const nodes=new Set(before.boardNodes.filter(n=>n.projectId===p.id).map(n=>n.id));
    const edges=(d:AppData)=>d.edgeBindings.filter(e=>nodes.has(e.sourceNodeId)||nodes.has(e.targetNodeId));
    if(JSON.stringify(edges(before))!==JSON.stringify(edges(after)))throw Error('归档白板的连线为只读。');
    for(const table of tables) if(JSON.stringify((before[table]??[]).filter(x=>x.projectId===p.id))!==JSON.stringify((after[table]??[]).filter(x=>x.projectId===p.id))) throw new Error('归档项目只读；此次修改未保存。');
  });
}
// Live placements follow the note when its current version changes. Citations in
// summaries, explicitly older placements and archived boards retain their version.
function syncEditedNotes(before:AppData,after:AppData) {
  const versions=new Map(before.notes.map(n=>[n.id,n.currentRevision]));
  const changed=new Map(after.notes.filter(n=>versions.has(n.id) && versions.get(n.id)!==n.currentRevision)
    .map(n=>[n.id,n.currentRevision]));
  if(!changed.size)return;
  const editable=new Set(after.projects.filter(p=>p.ownerId===after.session.userId && p.status==='active').map(p=>p.id));
  for(const node of after.boardNodes) {
    if(node.ref.kind==='note' && editable.has(node.projectId) && changed.has(node.ref.id) && node.ref.revision===versions.get(node.ref.id)) {
      node.ref={...node.ref,revision:changed.get(node.ref.id)};
    }
  }
}
export function commitData(before:AppData,recipe:(draft:AppData)=>void,persist:(serialized:string)=>void):AppData {
  const draft=structuredClone(before);recipe(draft);syncEditedNotes(before,draft);guardArchived(before,draft);persist(JSON.stringify(draft));return draft;
}
type PlacementBoard={projectId:string;boardId:string};
type CanvasDestination={makeNoteRef:(data:AppData,projectId:string)=>ObjectRef;onPlaced:(projectId:string,ref:ObjectRef)=>void};
type Ctx={commitBoard:(projectId:string,boardId:string|undefined,recipe:Parameters<BoardCommit>[0],message?:string)=>boolean; boardSteps:(projectId:string,boardId?:string)=>{undo:number;redo:number}; replayBoard:(projectId:string,boardId:string|undefined,redo:boolean)=>boolean; chooseCanvasProject:(destination:CanvasDestination)=>void;data:AppData;commit:(recipe:(draft:AppData)=>void,message?:string)=>boolean;status:string;error:string;notify:(msg:string)=>void;requireLogin:(action:()=>void)=>void;openProjectPicker:(refs:ObjectRef[],placementBoard?:PlacementBoard)=>void;saveResource:(id:string)=>void;openCollectionPicker:(refs:ObjectRef[])=>void;review:string;reviewId:string;reviewState:string;reset:()=>void};
function createAppContext() {
  if(!import.meta.env?.DEV)return createContext<Ctx|null>(null);
  // Vite can load the store again under a new URL after the provider mounts.
  // Share the context identity within this page; the provider still owns all data.
  const key=Symbol.for('literature-center.app-context');
  const page=globalThis as {[key]?:React.Context<Ctx|null>};
  return page[key]??=createContext<Ctx|null>(null);
}
const Context=createAppContext();
export const useApp=()=>{const x=useContext(Context);if(!x)throw new Error('AppProvider is required');return x;};
export function AppProvider({children}:{children:React.ReactNode}) {
  const initialReview=new URLSearchParams(currentLocation().search).get('review')||'';
  const [reviewId,setReviewId]=useState(initialReview);const review=reviewId.split('__')[1]||'';
  const [data,setData]=useState<AppData>(()=>load(initialReview));const current=useRef(data);current.current=data;
  const [status,setStatus]=useState('idle');const [error,setError]=useState('');const [notice,setNotice]=useState('');
  const [login,setLogin]=useState(false);const pending=useRef<null|(()=>void)>(null);
  const [picker,setPicker]=useState<{type:'project'|'collection';refs:ObjectRef[];canvas?:CanvasDestination;placementBoard?:PlacementBoard}|null>(null);
  const [target,setTarget]=useState('');const [newName,setNewName]=useState('');const [alsoPlace,setAlsoPlace]=useState(false);const [localError,setLocalError]=useState('');
  const serialized=useRef('');
  const boardHistory=useRef(new BoardHistory());
  function load(id:string):AppData {
    if(!id)try{upgradeCraftDrafts(sessionStorage);}catch{/* Session storage may be unavailable. */}
    try {const store=id?sessionStorage:localStorage;const raw=store.getItem(id?`${STORAGE_KEY}:review:${id}`:STORAGE_KEY);if(raw){const parsed=JSON.parse(raw);if(parsed.schemaVersion===1&&Array.isArray(parsed.resources)){
      const updated=upgradeReleaseCopy(parsed);
      if(id)return upgradeWhiteboardLayout(updated);
      const previous=upgradeWhiteboardLayout(retireOpenCollection(upgradeDemoReadingExample(upgradeDemoSearchExample(updated))));
      const next=upgradeCraftBook(previous);
      const refreshed=withLocalImages(withLocalPapers(next));
      // Persist the replacement catalogue together with migrated references only for legacy albums.
      if(next!==parsed){try{store.setItem(STORAGE_KEY,JSON.stringify(next===previous?next:refreshed));}catch{/* Keep the readable snapshot in memory. */}}
      return refreshed;
    }}}
    catch{/* A readable seed remains available when browser storage is disabled. A write reports the error. */}
    return id?makeReviewData(id):withLocalImages(withLocalPapers(structuredClone(seed) as AppData));
  }
  useEffect(()=>{serialized.current=JSON.stringify(data);},[data]);
  useEffect(()=>{const fn=()=>{const id=new URLSearchParams(currentLocation().search).get('review')||'';setReviewId(prev=>{if(prev!==id){const next=load(id);current.current=next;setData(next);setError('');setStatus('idle');setPicker(null);setLogin(false);}return id;});};window.addEventListener('popstate',fn);window.addEventListener('hashchange',fn);return()=>{window.removeEventListener('popstate',fn);window.removeEventListener('hashchange',fn);};},[]);
  useEffect(()=>{const fn=(e:StorageEvent)=>{if(!reviewId&&e.key===STORAGE_KEY&&e.newValue!==serialized.current){setError('另一标签页更新了本地数据。为避免覆盖，请先导出当前草稿，然后刷新读取最新版本。');setStatus('conflict');}};window.addEventListener('storage',fn);return()=>window.removeEventListener('storage',fn);},[reviewId]);
  const commit=(recipe:(d:AppData)=>void,message='已保存在本机')=>{
    try {
      if(status==='conflict') throw new Error('检测到另一标签页的新版本；请导出草稿并刷新，避免静默覆盖。');
      const draft=structuredClone(current.current);recipe(draft);syncEditedNotes(current.current,draft);guardArchived(current.current,draft);
      if(['save-error','storage-error'].includes(review))throw new Error('保存失败。草稿已保留，可重试或导出。');
      const raw=JSON.stringify(draft);(reviewId?sessionStorage:localStorage).setItem(reviewId?`${STORAGE_KEY}:review:${reviewId}`:STORAGE_KEY,raw);
      current.current=draft;serialized.current=raw;setData(draft);setStatus('saved');setError('');setNotice(message);return true;
    } catch(e) {setNotice('');setError(e instanceof Error?e.message:'保存失败，草稿未丢弃。');setStatus('error');return false;}
  };
  const historyKey=(pid:string,boardId?:string)=>JSON.stringify([current.current.session.userId,reviewId,pid,boardId]);
  function commitBoard(pid:string,boardId:string|undefined,recipe:Parameters<BoardCommit>[0],message?:string) {
    const before=current.current;
    const ok=commit(d=>{
      const project=assertWritable(d,pid);
      if(boardId&&!d.whiteboards?.some(b=>b.projectId===pid&&b.id===boardId))throw Error('白板不存在。');
      recipe(d);
      project.updatedAt=new Date().toISOString();
    },message);
    if(ok)boardHistory.current.record(historyKey(pid,boardId),before,current.current);
    return ok;
  }
  function boardSteps(pid:string,boardId?:string) {
    const stack=boardHistory.current.get(historyKey(pid,boardId));
    return {undo:stack.undo.length,redo:stack.redo.length};
  }
  function replayBoard(pid:string,boardId:string|undefined,redo:boolean) {
    return boardHistory.current.replay(historyKey(pid,boardId),redo,(recipe,message)=>commit(d=>{
      const project=assertWritable(d,pid);
      if(boardId&&!d.whiteboards?.some(b=>b.projectId===pid&&b.id===boardId))throw Error('白板已移除。');
      recipe(d);project.updatedAt=new Date().toISOString();
    },message));
  }
  const requireLogin=(action:()=>void)=>{if(current.current.session.userId)action();else{pending.current=action;setLogin(true);}};
  const openPicker=(type:'project'|'collection',refs:ObjectRef[],canvas?:CanvasDestination,placementBoard?:PlacementBoard)=>requireLogin(()=>{
    const d=current.current;
    const qs=new URLSearchParams(currentLocation().search);
    const requested=canvas?null:placementBoard?.projectId||qs.get('targetProjectId')||qs.get('projectId');
    const projects=d.projects.filter(p=>p.ownerId===d.session.userId&&p.status==='active');
    const initialTarget=type==='collection'?d.collections.find(c=>c.ownerId===d.session.userId):
      requested?projects.find(p=>p.id===requested):projects[0];
    setPicker({type,refs,canvas,placementBoard});
    setTarget(initialTarget?.id||'');
    setNewName('');setAlsoPlace(false);setLocalError('');
  });
  const saveResource=(id:string)=>requireLogin(()=>commit(d=>{if(!canRead(d,{kind:'resource',id}))throw new Error('资料不可访问。');if(!d.personalSaves.some(s=>s.userId===d.session.userId&&s.resourceId===id))d.personalSaves.push({userId:d.session.userId!,resourceId:id,savedAt:new Date().toISOString()});},'已保存到我的资料。'));
  const reset=async()=>{
    if(!window.confirm('确定要重置研究空间吗？当前浏览器中的导入资料、笔记、项目、收藏和草稿将被清除，无法撤销。电脑上的原始文件不会受影响。'))return;
    try {await new Promise<void>((resolve,reject)=>{const req=indexedDB.deleteDatabase('literature-center-imports-v1');req.onsuccess=()=>resolve();req.onerror=()=>reject(req.error||new Error('本地文件仓库重置失败'));req.onblocked=()=>reject(new Error('本地文件仓库仍被其他标签页使用，请关闭其他标签页后重试。'));});for(const storage of [localStorage,sessionStorage]){Object.keys(storage).filter(k=>k.startsWith('literature-center:')).forEach(k=>storage.removeItem(k));}const next=load(reviewId);boardHistory.current.clear();current.current=next;setData(next);setStatus('idle');setError('');setNotice('已重置本机研究空间。');}catch(e){setError(String(e));}
  };
  const placementBoardId=picker?.placementBoard?.projectId===target?picker?.placementBoard?.boardId:undefined;
  const placementBoardName=placementBoardId&&data.whiteboards?.find(board=>board.projectId===target&&board.id===placementBoardId)?.title;
  const confirmPicker=()=>{
    if(!picker)return;if(!target&&!newName.trim()){setLocalError('请选择目标或输入新名称。');return;}
    let pid=target;let added=0;let existing=0;
    let placement:ReturnType<typeof placeNode>|undefined;
    const before=current.current;
    const ok=commit(d=>{
      if(newName.trim()) {pid=uid(picker.type);if(picker.type==='project'){d.projects.push({id:pid,ownerId:d.session.userId!,title:newName.trim(),question:'',status:'active',updatedAt:new Date().toISOString(),isDemo:true});d.boardViews.push({projectId:pid,x:0,y:0,zoom:1,selectedNodeIds:[],mode:'overview',view:'board'});}else d.collections.push({id:pid,ownerId:d.session.userId!,title:newName.trim(),description:'',members:[],revision:1});}
      if(picker.canvas) placement=placeNode(d,pid,picker.canvas.makeNoteRef(d,pid));
      else if(picker.type==='project') {existing=picker.refs.filter(ref=>d.projectMembers.some(m=>m.projectId===pid&&m.ref.id===ref.id&&m.ref.kind===ref.kind)).length;addMembers(d,pid,picker.refs);if(alsoPlace)picker.refs.forEach(ref=>placeNode(d,pid,ref,placementBoardId));}
      else {
        const collection=requireCollection(d,pid);
        for(const ref of picker.refs){
          if(!canRead(d,ref))throw Error('所选资料已失效');
          if(collection.members.some(m=>m.id===ref.id&&m.kind===ref.kind))existing++;
          else collection.members.push({...ref});
        }
        if(existing<picker.refs.length)collection.revision++;
      }
      added=picker.refs.length-existing;
    });
    if(ok && picker.type==='project' && (picker.canvas||alsoPlace))boardHistory.current.record(historyKey(pid,placementBoardId),before,current.current);
    if(ok&&picker.canvas&&placement){setNotice('卡片已放到项目画布');picker.canvas.onPlaced(pid,placement.ref);setPicker(null);return;}
    if(ok){setNotice(`${picker.type==='project'?'项目':'收藏夹'}：新增 ${added} 项，已有 ${existing} 项。${picker.type==='project'&&!alsoPlace?'资料已进入项目文件，尚未新增画布摆放。':''}`);setPicker(null);}
  };
  const displayedData=useMemo(()=>reviewId?data:withCourseFiles(data),[data,reviewId]);
  const value:Ctx={commitBoard,boardSteps,replayBoard,chooseCanvasProject:destination=>openPicker('project',[],destination),data:displayedData,commit,status,error,notify:setNotice,requireLogin,openProjectPicker:(refs,board)=>openPicker('project',refs,undefined,board),saveResource,openCollectionPicker:refs=>openPicker('collection',refs),review:reviewId,reviewId,reviewState:review,reset};
  return <Context.Provider value={value}>{children}
    {reviewId&&!cases.cases.some(c=>c.id===reviewId)&&<div className="notice" role="alert">无法识别评审状态“{reviewId}”。本次操作仅保存在独立会话中。<Link to="/__review">返回评审目录选择有效状态</Link></div>}
    {notice&&<div className="app-toast" role="status"><span>{notice}</span><button aria-label="关闭反馈" onClick={()=>setNotice('')}>×</button></div>}
    {error&&<div className="persistence-error" role="alert"><strong>未保存</strong> · {error}<button onClick={()=>download('文献研究中心_当前已存数据.json',JSON.stringify(current.current,null,2),'application/json')}>导出已存数据</button><button aria-label="关闭保存错误" onClick={()=>setError('')}>×</button></div>}
    {login&&<Modal title="进入本机研究空间" onClose={()=>{pending.current=null;setLogin(false);}}><p>无需注册或登录。个人资料、笔记和项目仅保存在当前浏览器中，无法跨设备同步。清除浏览器数据前请先导出重要内容。</p><div className="actions"><button onClick={()=>{pending.current=null;setLogin(false);}}>取消并保留当前内容</button><button className="primary" onClick={()=>{const action=pending.current;if(commit(d=>{d.session.userId='demo-user';},'已进入本机研究空间')){pending.current=null;setLogin(false);action?.();}}}>进入并继续</button></div></Modal>}
    {picker&&<Modal title={picker.canvas?'选择项目画布':picker.type==='project'?'加入项目':'加入收藏夹'} onClose={()=>setPicker(null)}>
      <div data-testid="project-picker">
        {!picker.canvas&&<p>选中 {picker.refs.length} 项。引用原记录，不复制原件。{picker.type==='project'?'默认仅加入项目文件栏。':''}</p>}
        <label>选择{picker.type==='project'?'项目':'收藏夹'}<select value={target} onChange={e=>{setTarget(e.target.value);setNewName('');}}><option value="">请选择</option>{picker.type==='project'?data.projects.filter(p=>p.ownerId===data.session.userId&&(!picker.canvas||p.status==='active')).map(p=><option key={p.id} value={p.id} disabled={p.status==='archived'}>{projectTitle(p)}{p.status==='archived'?'（归档只读）':''}</option>):data.collections.filter(c=>c.ownerId===data.session.userId).map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
        <label>或新建{picker.type==='project'?'项目':'收藏夹'}<input value={newName} onChange={e=>{setNewName(e.target.value);if(e.target.value)setTarget('');}} placeholder={picker.canvas?'输入新项目名称':'名称（必填）'}/></label>
        {picker.type==='project'&&!picker.canvas&&<label className="check"><input type="checkbox" checked={alsoPlace} onChange={e=>setAlsoPlace(e.target.checked)}/>同时放到{placementBoardName?'「'+placementBoardName+'」':'工作版'}（可选）</label>}
        {!picker.canvas&&<div className="picker-summary">{picker.refs.map(ref=>{const resource=ref.kind==='resource'?displayedData.resources.find(r=>r.id===ref.id):undefined;const r=ref.kind==='resource'?resource:displayedData.notes.find(n=>n.id===ref.id);const exists=picker.type==='project'?data.projectMembers.some(m=>m.projectId===target&&m.ref.id===ref.id&&m.ref.kind===ref.kind):data.collections.find(c=>c.id===target&&c.ownerId===data.session.userId)?.members.some(m=>m.id===ref.id&&m.kind===ref.kind);return <p key={`${ref.kind}:${ref.id}`}>{r?resourceTitle(r):'来源失效'} <span className="badge">{exists?'已存在，不重复添加':ref.kind==='resource'&&!hasStudySource(displayedData, resource)?'新增目录引用':'新增引用'}</span></p>;})}</div>}
        {localError&&<p role="alert">{localError}</p>}{error&&<p role="alert">{error}</p>}
        <div className="actions"><button onClick={()=>setPicker(null)}>取消</button><button className="primary" onClick={confirmPicker}>{picker.canvas?'放入画布':'确认加入'}</button></div>
        {picker.type==='project'&&!picker.canvas&&<small>归档项目只读。<Link to="/me/projects">前往研究空间管理项目</Link></small>}
      </div></Modal>}
  </Context.Provider>;
}
export const reviewCases=cases;
