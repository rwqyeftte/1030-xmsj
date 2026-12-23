import {currentLocation,browserHref} from './routing';
import {allProjectsUrl, boardProjectId, canvasUrl, rememberCanvas, resolveBoardLocation} from './workbench-navigation';
import {lazy,Suspense,useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {AppData,ObjectRef,BoardNode,BoardView,BoardCardColor,EdgeBinding,Relation} from '../contracts/domain';
import {useApp,canRead,placeNode,uid,addMembers,mediaLabels,download} from './store';
import {Link,useQuery,useLocation,useDraft,Empty,Modal} from './ui';
import {citationCode,resourceMediaLabel,boardResourceTitle,projectTitle,projectRelationLabels as relLabels} from './presentation';
import {useBoardGestures} from './useBoardGestures';
import {BoardFind} from './BoardFind';
import {CanvasMenu,useWhiteboardShortcuts,type CanvasMenuLocation} from './WhiteboardTools';
import {boardBounds,fitBoard,fitIfOutside,centerNode,zoomBoard,freeCardPosition,screenToBoard} from './board-geometry';
import {addSummaryCard} from './board-summary';
import {BoardCardMenu,BoardSummaryDialog} from './BoardSummary';
import BoardConnection from './BoardConnection';
import BoardCanvasCard,{ideaLabels} from './BoardCanvasCard';
import BoardFocusDialog from './BoardFocusDialog';
import BoardInPlaceCard,{inPlaceFrame} from './BoardInPlaceCard';
import BoardFocusWriting from './BoardFocusWriting';
import {LegacyResourceDraft} from './BoardQuickNote';
import BoardFocusResource from './BoardFocusResource';
import {createPortal} from 'react-dom';
import Icon from './WorkspaceIcon';
import './SimpleBoard.css';
import {isWorkspaceCardTrashed} from './workspace-cards';
import BoardMaterials,{materialDragType} from './BoardMaterials';
import {childBoardTiles} from './board-layout';
import ChildBoardCard from './ChildBoardCard';
import {cardLocations} from './whiteboards';
import {addConnector,plainConnector,addResearchConnection} from './board-connectors';
import {deleteBoardPlacements} from './board-delete';
import {FreeObject,FreeObjectEditor,type ObjectDraft} from './BoardFreeObjects';
import {useBoardDirectTools} from './BoardDirectTools';
import type {Point} from './board-geometry';

const ProjectNetworkView=lazy(()=>import('./ProjectNetworkView'));

export default function Board(){
 const {pathname,search}=useLocation();
 const query=new URLSearchParams(search);
 const {data}=useApp();
 const projectId=boardProjectId(pathname);
 if(!projectId)return <Empty title="项目不存在或无权访问"><Link to={allProjectsUrl}>返回全部项目</Link></Empty>;
 const focusNodeId=query.get('focusNodeId');
 // Older source links carry only a placement ID, which is unique across boards.
 const boardId=query.get('boardId')||data.boardNodes.find(node=>node.id===focusNodeId && node.projectId===projectId)?.boardId;
 return <ProjectBoard key={pathname+'@'+(boardId??'')} pathname={pathname} pid={projectId} boardId={boardId}/>;
}
function ProjectBoard({pathname,pid,boardId}:{pathname:string;pid:string;boardId?:string}){
 const {data,commit,commitBoard,boardSteps,replayBoard,error,review,notify}=useApp();const q=useQuery();const project=data.projects.find(p=>p.id===pid&&p.ownerId===data.session.userId);
 const nodes=data.boardNodes.filter(n=>n.projectId===pid && n.boardId===boardId && !isWorkspaceCardTrashed(data,n.ref));
 const members=data.projectMembers.filter(m=>m.projectId===pid && !isWorkspaceCardTrashed(data,m.ref));
 const saved=data.boardViews.find(b=>b.projectId===pid && b.boardId===boardId);
 const initial=saved||{x:0,y:0,zoom:1,selectedNodeIds:[] as string[],mode:'overview' as const,view:'board' as const};
 const [viewport,setViewport]=useDraft('viewport:'+pid+(boardId?':'+boardId:''),{x:initial.x,y:initial.y,zoom:initial.zoom});
 // Use a temporary transform for a smaller screen. Visiting the board alone
 // must not replace the saved position or its session draft.
 const [screenFit,setScreenFit]=useState<typeof viewport|null>(null);
 const overviewViewport=screenFit??viewport;
 const state=review.split('__').pop()||'';
 const route=resolveBoardLocation(q,initial,nodes,state);
 const [view,setView]=useState(route.view);
 const [mode,setMode]=useState(route.mode);
 const [selected,setSelected]=useState(route.selected);
 const networkOpen=view==='network';
 const canvasOrNetwork=view==='board'||networkOpen;
 const lastRelation=useRef<string|null>(null);
 const relationId=q.get('networkRelation');
 useEffect(()=>{
   if(networkOpen)lastRelation.current=relationId;
 },[networkOpen,relationId]);
 const [compactBoard,setCompactBoard]=useState(()=>window.matchMedia('(max-width:760px)').matches);
 const [localViewport,setLocalViewport]=useState<typeof viewport|null>(null);
 const linkTarget=q.getAll('focusNodeId').length===1?q.get('focusNodeId'):null;
 const pendingLocate=useRef<BoardNode|null>(null);
 const revealLinkedCard=useRef(linkTarget && !initial.selectedNodeIds.includes(linkTarget)?linkTarget:null);
 useEffect(()=>{
   if(canvasOrNetwork&&project&&!review&&(!boardId||data.whiteboards?.some(b=>b.id===boardId&&b.projectId===pid)))rememberCanvas(project,data.session.userId,boardId);
 },[pid,project?.ownerId,project?.status,data.session.userId,review,canvasOrNetwork,boardId]);
 const [search,setSearch]=useState('');const [fileFilter,setFileFilter]=useState('all');const [fileOpen,setFileOpen]=useState(()=>!window.matchMedia("(max-width: 760px)").matches);
 const [modal,setModal]=useState('');const [title,setTitle]=useState('');const [reason,setReason]=useState('');const [relType,setRelType]=useState('compare');const [target,setTarget]=useState(nodes[1]?.id||'');
 const steps=boardSteps(pid,boardId);
 const beforeReplay=useRef<Set<string>|null>(null);
 const [cardMenu,setCardMenu]=useState<{x:number;y:number;nodeId:string;ids:string[]}|null>(null);
 const [inspectedRelationId,setInspectedRelationId]=useState<string|null>(null);
 const inspectedRelation=data.relations.find(r=>r.projectId===pid&&r.id===inspectedRelationId);
 const [summaryIds,setSummaryIds]=useState<string[]|null>(null);
 const [pending,setPending]=useState<((d:AppData)=>void)|null>(null);const [removeId,setRemoveId]=useState('');
 const readonly=project?.status==='archived';const sel=nodes.find(n=>n.id===selected[0]);const resource=sel?.ref.kind==='resource'&&canRead(data,sel.ref)?data.resources.find(r=>r.id===sel.ref.id):null;
 const objTitle=(ref:ObjectRef)=>{if(!canRead(data,ref))return;if(ref.kind==='resource'){const r=data.resources.find(r=>r.id===ref.id);return r?boardResourceTitle(r):undefined;}const card=ref.kind==='note'?data.notes.find(n=>n.id===ref.id):data.ideas.find(i=>i.id===ref.id);
   return card?card.title.trim()||'无标题笔记':undefined;};
 function apply(fn:(d:AppData)=>void,msg='工作版已保存在本机',queueRetry=true){
   if(readonly){notify('归档项目只读，请先在研究空间恢复');return false;}
   const ok=commitBoard(pid,boardId,fn,msg);
   if(ok)setPending(null);
   else if(queueRetry)setPending(()=>fn);
   return ok;
 }
 function boardCommit(fn:(d:AppData)=>void,message?:string){return apply(fn,message,false);}
 function updateView(v=view,m=mode,s=selected) {
   const params=new URLSearchParams(currentLocation().search);
   if(boardId)params.set('boardId',boardId);
   params.set('view',v);params.set('mode',m);
   if(s.length===1)params.set('focusNodeId',s[0]);else params.delete('focusNodeId');
   historyReplace(pathname+'?'+params);
   const changedSelection=s.length!==selected.length||s.some((id,index)=>id!==selected[index]);
   const keepWorkingPosition=mode==='inline' && m==='overview' && changedSelection;
   const nextViewport=keepWorkingPosition?workingViewport:viewport;
   if(keepWorkingPosition){setScreenFit(null);setViewport(nextViewport);}
   setLocalViewport(null);setView(v);setMode(m);setSelected(s);
   if(!readonly)commit(d=>{
     const position:BoardView={projectId:pid,boardId,...nextViewport,selectedNodeIds:s,
       view:v==='files'||v==='analysis'?v:'board',mode:m==='preview'||m==='deep'||m==='inline'?m:'overview'};
     const board=d.boardViews.find(b=>b.projectId===pid && b.boardId===boardId);
     if(board)Object.assign(board,position);
     else d.boardViews.push(position);
   },'');
 }
 function saveViewport(v:typeof viewport) {
   if(mode==='inline'){setLocalViewport(v);return;}
   setScreenFit(null);
   setViewport(v);
   if(!readonly)commit(d=>{
     const board=d.boardViews.find(b=>b.projectId===pid && b.boardId===boardId);
     if(board)Object.assign(board,v);
     else d.boardViews.push({projectId:pid,boardId,...v,selectedNodeIds:selected,view:'board',mode:'overview'});
   },'');
 }
 function undo(redo=false) {
   if(!readonly && replayBoard(pid,boardId,redo))beforeReplay.current=new Set(nodes.map(n=>n.id));
 }
 useLayoutEffect(()=>{
   const prior=beforeReplay.current;
   if(!prior)return;
   beforeReplay.current=null;
   const restored=nodes.filter(n=>!prior.has(n.id)).map(n=>n.id);
   const next=restored.length?restored:selected.filter(id=>nodes.some(n=>n.id===id));
   if(restored.length || next.length!==selected.length)updateView('board','overview',next);
 },[data]);
 function removePlacements(ids:string[]) {
   if(readonly||!ids.length)return;
   if(apply(d=>deleteBoardPlacements(d,pid,boardId,ids),'已从白板删除')){
     setCardMenu(null);
     updateView('board','overview',[]);
     canvasRef.current?.focus({preventScroll:true});
   }
 }
 function selectCard(id:string,shift:boolean) {
   if(linkStart){
     if(id!==linkStart)createConnector(linkStart,id);
     setLinkStart(null);
     return;
   }
   if (shift) {
     const next=selected.includes(id)?selected.filter(current=>current!==id):[...selected,id];
     updateView('board','overview',next);
     return;
   }
   if (mode==='relation' && sel && sel.id!==id) {setTarget(id);return;}

   if(mode!=='overview'||selected.length!==1||selected[0]!==id)updateView('board','overview',[id]);
 }
 function openCard(node:BoardNode,action:'edit'|'expand'|'look'='expand') {
   setCanvasMenu(null);setCardMenu(null);setFindOpen(false);setLinkStart(null);
   const editHere=action==='edit'&&!readonly&&node.ref.kind!=='resource';
   const next=editHere?'inline':action==='look'?'look':node.ref.kind==='resource'?'deep':'preview';
   updateView('board',next,[node.id]);
 }
 const childTiles=childBoardTiles(data,pid,boardId);
 function moveChild(id:string,point:Point) {
   apply(d=>{
     const child=d.whiteboards?.find(b=>b.id===id && b.projectId===pid && b.parentId===boardId);
     if(!child)throw Error('这张子白板已移走。');
     Object.assign(child,point);
   },'子白板位置已保存');
 }
 const objects=(data.boardObjects??[]).filter(o=>o.projectId===pid && o.boardId===boardId);
 const [objectDraft,setObjectDraft]=useState<ObjectDraft|null>(null);
 const [findOpen,setFindOpen]=useState(false);
 const [linkStart,setLinkStart]=useState<string|null>(null);
 const [headerHost,setHeaderHost]=useState<HTMLElement|null>(null);
 const [more,setMore]=useState(false);
 const moreBox=useRef<HTMLDivElement>(null);
 const moreButton=useRef<HTMLButtonElement>(null);
 useLayoutEffect(()=>{setHeaderHost(document.getElementById('board-header-actions'));},[]);
 useEffect(()=>{
   if(!more)return;
   function outside(event:PointerEvent){if(!moreBox.current?.contains(event.target as Node))setMore(false);}
   function escape(event:KeyboardEvent){if(event.key==='Escape'){event.preventDefault();setMore(false);moreButton.current?.focus();}}
   document.addEventListener('pointerdown',outside);
   document.addEventListener('keydown',escape);
   return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};
 },[more]);
 const [canvasMenu,setCanvasMenu]=useState<CanvasMenuLocation|null>(null);
 const [editingSection,setEditingSection]=useState<string|null>(null);
 const [cardHeights,setCardHeights]=useState<Record<string,number>>({});
 const [resizing,setResizing]=useState<{id:string;width:number}|null>(null);
 const [canvasSize,setCanvasSize]=useState({width:800,height:600});
 const inPlace=mode==='inline'&&!readonly&&!compactBoard&&canvasOrNetwork&&sel&&sel.ref.kind!=='resource'?inPlaceFrame(sel,overviewViewport,canvasSize.width,canvasSize.height,cardHeights[sel.id]):null;
 const workingViewport=inPlace?(localViewport??inPlace.view):overviewViewport;
 const sizedNodes=nodes.map(n=>{
   if(inPlace&&sel?.id===n.id)return {...n,width:inPlace.width/workingViewport.zoom,
     height:Math.min(cardHeights[n.id]??inPlace.maxHeight,inPlace.maxHeight)/workingViewport.zoom};
   return {...n,width:resizing?.id===n.id?resizing.width:n.width,height:cardHeights[n.id]??n.height};
 });
 function resizeCard(id:string,width:number|null,finish=false) {
   setResizing(!finish && width!==null?{id,width}:null);
   if(finish && width!==null && width!==nodes.find(n=>n.id===id)?.width){
     apply(d=>{const node=d.boardNodes.find(n=>n.id===id);if(node)node.width=width;},'卡片宽度已保存');
   }
 }
 function colorCards(ids:string[],color?:BoardCardColor){
   const ok=apply(d=>{
     for(const node of d.boardNodes){
       if(node.projectId!==pid || node.boardId!==boardId || !ids.includes(node.id))continue;
       if(color)node.color=color;else delete node.color;
     }
   },'卡片颜色已保存');
   if(ok)setCardMenu(null);
 }
 function createSection(ids:string[]) {
   if (readonly || !ids.length)return;
   updateView('board','overview',ids);setTitle('');setEditingSection(null);setModal('group');
 }
 function moveCards(ids:string[],delta:Point) {
   if (!ids.length || readonly || (!delta.x&&!delta.y))return;
   const moved=new Set(ids);
   if(apply(d=>{
     for(const node of d.boardNodes)if(moved.has(node.id)){node.x+=delta.x;node.y+=delta.y;}
   },'白板位置已保存'))updateView('board','overview',ids);
 }
 function blankClick() {
   if(linkStart)setLinkStart(null);
   if(!objectDraft&&(selected.length||mode!=='overview'))updateView('board','overview',[]);
 }
 const gestures=useBoardGestures(sizedNodes,workingViewport,readonly,{enabled:view==='board'&&['overview','inline','relation'].includes(mode),selected,
   popup:id=>{const node=nodes.find(n=>n.id===id);if(node)openCard(node);},
   quickLook:id=>{const node=nodes.find(n=>n.id===id);if(node)openCard(node,'look');},
   saveViewport,move:moveCards,clickNode:selectCard,select:ids=>updateView('board','overview',ids),blank:blankClick});
 const {motion,displayViewport,canvasRef}=gestures;
 useLayoutEffect(()=>{
   const frame=canvasRef.current;
   if(!frame||view!=='board')return;
   const measure=()=>setCanvasSize(size=>size.width===frame.clientWidth&&size.height===frame.clientHeight?size:{width:frame.clientWidth,height:frame.clientHeight});
   measure();
   const observer=new ResizeObserver(measure);observer.observe(frame);
   return ()=>observer.disconnect();
 },[view]);
 const inlineId=inPlace?sel?.id:undefined;
 const nodeIds=JSON.stringify(nodes.map(node=>node.id));
 useLayoutEffect(()=>{
   const cards=canvasRef.current?.querySelectorAll<HTMLElement>('[data-node-id]');
   if (view!=='board'||!cards?.length) return;
   function measure() {
     const heights=Object.fromEntries(Array.from(cards!,card=>[card.dataset.nodeId!,card.offsetHeight]));
     setCardHeights(previous=>Object.keys(heights).length===Object.keys(previous).length &&
       Object.keys(heights).every(id=>heights[id]===previous[id])?previous:heights);
   }
   measure();
   const observer=new ResizeObserver(measure);
   cards.forEach(card=>observer.observe(card));
   return ()=>observer.disconnect();
 },[canvasRef,nodeIds,view,inlineId]);
 const renderedNodes=sizedNodes.map(n=>motion?.ids.has(n.id)?{...n,x:n.x+motion.delta.x,y:n.y+motion.delta.y}:n);
 const highlighted=gestures.marqueeSelection??selected;
 function addIdea(type:Exclude<keyof typeof ideaLabels,'summary'>,cardTitle:string,body:string,point?:Point) {
   if (!cardTitle.trim() || readonly) return false;
   let created:BoardNode|undefined;
   const saved=apply(d=>{
     const id=uid('idea');
     d.ideas.push({id,projectId:pid,title:cardTitle.trim(),body,type,isDemo:false});
     created=placeNode(d,pid,{kind:'idea',id},boardId);
     Object.assign(created,point || freeCardPosition([...renderedNodes,...childTiles]));
   },'研究卡片已保存',false);
   if (saved && created) {
     if (point) updateView('board','overview',[created.id]); else locate(created);
   }
   return saved;
 }
 function createConnector(fromId:string,toId:string) {
   let edge:EdgeBinding|undefined;
   const ok=apply(d=>{edge=addConnector(d,pid,boardId,fromId,toId);},'连线已保存',false);
   return ok?edge:undefined;
 }
 function changeConnector(id:string,name:string|null) {
   return apply(d=>{
     const edge=plainConnector(d,pid,boardId,id);
     if(name===null)d.edgeBindings=d.edgeBindings.filter(item=>item.id!==id);
     else edge.label=name.trim();
   },name===null?'连线已删除':'连线名称已保存',false);
 }
 function connectCards(fromId:string,toId:string,type:Relation['type'],rationale:string,queueRetry=true,edgeId?:string) {
   if (type==='summary_source')return false;
   return apply(d=>addResearchConnection(d,pid,boardId,fromId,toId,type,rationale,edgeId),'研究关系已保存',queueRetry);
 }
 const direct=useBoardDirectTools({ideaDraftKey:['board-new-card',data.session.userId,pid,boardId??''].join(':'),canvas:canvasRef,viewport:displayViewport,readonly,panReady:gestures.panReady,nodes:renderedNodes,
   titleOf:n=>objTitle(n.ref)||'来源失效',labels:relLabels,saveIdea:addIdea,
   createConnector,changeConnector,saveRelation:(from,to,type,why,edgeId)=>connectCards(from,to,type,why,false,edgeId),
   chooseTarget:id=>{setLinkStart(id);updateView('board','overview',[id]);}
 });
 // Check once per measured frame size, never on pan, zoom or a card move.
 const checkedSize=useRef<typeof canvasSize>();
 useLayoutEffect(()=>{
   const frame=canvasRef.current;
   const {width,height}=canvasSize;
   if(view!=='board'||!frame||!width||!height||frame.clientWidth!==width||frame.clientHeight!==height)return;
   const previous=checkedSize.current;
   if(previous?.width===width && previous.height===height)return;
   checkedSize.current=canvasSize;
   if(mode!=='overview'||pendingLocate.current||revealLinkedCard.current||gestures.panning||
     motion||gestures.marquee||resizing||direct.editing||objectDraft)return;
   if(previous&&!screenFit&&width>=previous.width&&height>=previous.height)return;
   setScreenFit(fitIfOutside(boardRects(),viewport,width,height));
 },[canvasSize,view]);
 const latestBoard=useRef({initial,nodes,state,selected,mode});
 latestBoard.current={initial,nodes,state,selected,mode};
 useEffect(()=>{
   function applyRoute() {
     const location=currentLocation();
     if (location.pathname!==pathname) return;
     const latest=latestBoard.current;
     const params=new URLSearchParams(location.search);
     const route=resolveBoardLocation(params,latest.initial,latest.nodes,latest.state);
     setView(route.view);
     if(route.view==='network')return;
     const linked=params.getAll('focusNodeId').length===1?params.get('focusNodeId'):null;
     revealLinkedCard.current=linked && !latest.initial.selectedNodeIds.includes(linked)?linked:null;
     if(route.mode!==latest.mode||route.selected.length!==latest.selected.length||route.selected.some((id,i)=>id!==latest.selected[i]))setLocalViewport(null);
     setSelected(route.selected);
     setMode(route.mode);
   }
   window.addEventListener('popstate',applyRoute);
   window.addEventListener('hashchange',applyRoute);
   return ()=>{window.removeEventListener('popstate',applyRoute);window.removeEventListener('hashchange',applyRoute);};
 },[pathname]);
 function closePanel() {
   updateView('board','overview');
   requestAnimationFrame(()=>Array.from(canvasRef.current?.querySelectorAll<HTMLElement>('[data-node-id]')||[]).find(el=>el.dataset.nodeId===sel?.id)?.focus({preventScroll:true}));
 }
 useLayoutEffect(()=>{
   const frame=canvasRef.current;
   if(!sel || view!=='board' || !frame)return;
   if(pendingLocate.current?.id===sel.id) {
     pendingLocate.current=null;
     revealLinkedCard.current=null;
     saveViewport(centerNode(sel,frame.clientWidth,frame.clientHeight,overviewViewport.zoom));
     return;
   }
   if(inPlace){revealLinkedCard.current=null;return;}
   if(revealLinkedCard.current!==sel.id)return;
   revealLinkedCard.current=null;
   const card=Array.from(frame.querySelectorAll<HTMLElement>('[data-node-id]')).find(el=>el.dataset.nodeId===sel.id);
   if(!card)return;
   const box=card.getBoundingClientRect(),area=frame.getBoundingClientRect();
   if(box.right<=area.left || box.left>=area.right || box.bottom<=area.top || box.top>=area.bottom){
     saveViewport(centerNode(sel,frame.clientWidth,frame.clientHeight,overviewViewport.zoom));
   }
 },[selected,view]);
 function frameSize(){return {width:canvasRef.current?.clientWidth||800,height:canvasRef.current?.clientHeight||500};}
 function locate(n:BoardNode){pendingLocate.current=n;updateView('board','overview',[n.id]);}
 function boardRects(){
   const free=Array.from(canvasRef.current?.querySelectorAll<HTMLElement>('[data-board-object]')??[],el=>({
     x:el.offsetLeft,y:el.offsetTop,width:el.offsetWidth,height:el.offsetHeight
   }));
   return [...renderedNodes,...childTiles,...free];
 }
 function fit(){
   const {width,height}=frameSize();
   saveViewport(fitBoard(boardRects(),width,height));
 }
 function zoom(value:number){const {width,height}=frameSize();saveViewport(zoomBoard(workingViewport,value,width,height));}
 function openFind(){
   setFindOpen(true);
   const field=canvasRef.current?.querySelector<HTMLInputElement>('.whiteboard-find input');
   field?.focus({preventScroll:true});field?.select();
 }
 function closeFind(){setFindOpen(false);canvasRef.current?.focus({preventScroll:true});}
 function fitSelection(){const cards=renderedNodes.filter(node=>selected.includes(node.id));if(cards.length){const {width,height}=frameSize();saveViewport(fitBoard(cards,width,height));}}
 function writeCard(){
   if(readonly || direct.editing)return;
   if(compactBoard && materialLibraryVisible)setMaterialLibraryOpen(false);
   if(mode!=='overview')updateView('board','overview',[]);
   setCanvasMenu(null);setFindOpen(false);setObjectDraft(null);setLinkStart(null);
   requestAnimationFrame(()=>{
     const {width,height}=frameSize();
     direct.startCard(screenToBoard({x:Math.max(8,width/2-136),y:Math.max(8,height/2-84)},overviewViewport),true);
   });
 }
 useWhiteboardShortcuts({active:view==='board'&&mode==='overview'&&!modal&&!more&&!cardMenu&&!canvasMenu&&!summaryIds&&!direct.editing&&!objectDraft,
   write:writeCard,find:openFind,undo,remove:selected.length&&!readonly?()=>removePlacements(selected):undefined,fit,fitSelected:fitSelection,selectAll:()=>updateView('board','overview',nodes.map(node=>node.id)),
   dismiss:()=>{if(findOpen){closeFind();return;}setLinkStart(null);updateView('board','overview',[]);}});
 function openCanvasMenu(event:React.MouseEvent<HTMLDivElement>) {
   if ((event.target as Element).closest('[data-node-id],[data-board-object],[data-board-ui],form,.edge-action,[data-section-handle]'))return;
   event.preventDefault();
   if(performance.now()-gestures.lastRightDrag.current<200 || objectDraft || direct.editing)return;
   const frame=event.currentTarget,rect=frame.getBoundingClientRect();
   const board=screenToBoard({x:event.clientX-rect.left-frame.clientLeft,y:event.clientY-rect.top-frame.clientTop},displayViewport);
   setCanvasMenu({screen:{x:event.clientX,y:event.clientY},board});
 }
 const selectedIdea=sel?.ref.kind==='idea'?data.ideas.find(i=>i.id===sel.ref.id):undefined;
 function openSummary(ids:string[]){setCardMenu(null);if(readonly||ids.length<2)return;setSummaryIds(ids);}
 function openCardMenu(n:BoardNode,x:number,y:number){const ids=selected.includes(n.id)?selected:[n.id];setLinkStart(null);updateView('board',mode,ids);setCardMenu({x,y,nodeId:n.id,ids});}
 function createSummary(ids:string[],focus:string,summaryTitle:string){const id=uid('summary'),date=new Date().toISOString();let created:BoardNode|undefined;const ok=apply(d=>{created=addSummaryCard(d,pid,ids,focus,summaryTitle,id,date,[...renderedNodes,...childTiles]);},'汇总卡已保存');if(ok&&created){setSummaryIds(null);locate(created);openCard(created);}return ok;}


 const [dragMaterial,setDragMaterial]=useState<ObjectRef|null>(null);
 const libraryToggle=useRef<HTMLButtonElement>(null);
 const [libraryPreference,setLibraryPreference]=useState(saved?.materialLibrary??{});
 useEffect(()=>{
   const media=window.matchMedia('(max-width:760px)');
   const change=()=>setCompactBoard(media.matches);
   media.addEventListener('change',change);
   return ()=>media.removeEventListener('change',change);
 },[]);
 const librarySize=compactBoard?'compact':'desktop';
 const materialLibraryVisible=view==='board' && mode!=='relation' && (libraryPreference[librarySize]??false);

 function setMaterialLibraryOpen(open:boolean) {
   const preference={...libraryPreference,[librarySize]:open};
   setLibraryPreference(preference);
   if (readonly) return;
   commit(d=>{
     let board=d.boardViews.find(item=>item.projectId===pid && item.boardId===boardId);
     if (!board) {
       board={projectId:pid,boardId,...viewport,selectedNodeIds:selected,mode:'overview',view:'board'};
       d.boardViews.push(board);
     }
     board.materialLibrary={...board.materialLibrary,[librarySize]:open};
   });
 }

 function toggleMaterialLibrary() {
   setMaterialLibraryOpen(!materialLibraryVisible);
   if (mode==='relation') updateView('board','overview');
 }
 function closeMaterialLibrary() {
   setMaterialLibraryOpen(false);
   libraryToggle.current?.focus({preventScroll:true});
 }
 function place(ref:ObjectRef,point?:Point) {
   const existing=nodes.find(node=>node.ref.kind===ref.kind && node.ref.id===ref.id);
   if (!point && compactBoard && materialLibraryVisible) setMaterialLibraryOpen(false);
   if (existing && !point) {locate(existing);return;}
   let placed:BoardNode|undefined;
   if (!apply(d=>{
     placed=placeNode(d,pid,ref,boardId);
     Object.assign(placed,point??freeCardPosition([...renderedNodes,...childTiles]));
   },existing?'已移动画布上的卡片':'材料已放到画布') || !placed) return;
   if (point) updateView('board','overview',[placed.id]);
   else locate(placed);
 }
 function dropMaterial(event:React.DragEvent<HTMLDivElement>) {
   if (readonly || !dragMaterial || !event.dataTransfer.types.includes(materialDragType)) return;
   event.preventDefault();
   const frame=event.currentTarget,rect=frame.getBoundingClientRect();
   const point=screenToBoard({x:event.clientX-rect.left-frame.clientLeft,y:event.clientY-rect.top-frame.clientTop},displayViewport);
   place(dragMaterial,point);
   setDragMaterial(null);
 }
 useEffect(()=>{const handler=(e:BeforeUnloadEvent)=>{if(pending){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',handler);return()=>window.removeEventListener('beforeunload',handler)},[pending]);
 if(boardId && !data.whiteboards?.some(b=>b.id===boardId && b.projectId===pid))return <Empty title="白板不存在"><Link to={canvasUrl(pid)}>返回项目白板</Link></Empty>;
 if(!project)return <Empty title="项目不存在或无权访问"><Link to={allProjectsUrl}>返回全部项目</Link></Empty>;
 const filtered=members.filter(m=>(objTitle(m.ref)||'').includes(search)&&(fileFilter==='all'||m.ref.kind==='resource'&&data.resources.find(r=>r.id===m.ref.id)?.mediaType===fileFilter));
 const resources=members.filter(m=>m.ref.kind==='resource').map(m=>data.resources.find(r=>r.id===m.ref.id)).filter((r):r is NonNullable<typeof r>=>!!r);
 const focused=sel && view==='board' && (['preview','deep','look'].includes(mode)||(compactBoard||readonly||sel.ref.kind==='resource')&&mode==='inline')?sel:undefined;
 const kind=resource?resourceMediaLabel(resource):selectedIdea?ideaLabels[selectedIdea.type]:'研究笔记';
 const quick=mode==='inline'&&!readonly&&sel?.ref.kind!=='resource';
 const cardTitle=sel?objTitle(sel.ref)||'卡片':'';
 const occupied=[...renderedNodes,...childTiles];
 const content=sel&&(inPlace||focused)?<>
   {resource?<div key={sel.id}>
     <BoardFocusResource boardCommit={boardCommit} resource={resource} node={sel} occupied={occupied} onPlaced={locate} readonly={readonly||mode==='look'}/>
     {!readonly&&mode!=='look'&&<LegacyResourceDraft boardCommit={boardCommit} resource={resource} node={sel} occupied={occupied} onPlaced={locate}/>}
   </div>:
     <BoardFocusWriting key={sel.id} node={sel} projectId={pid} boardId={boardId} finishQuick={quick?closePanel:undefined} readonly={readonly||mode==='look'}
       boardCommit={boardCommit} expandQuick={quick?()=>openCard(sel):undefined} onLocate={id=>{const node=nodes.find(n=>n.id===id);if(node)locate(node);}}/>}
 </>:null;
 const placements=focused?cardLocations(data,focused.ref):[];
 function tabUrl(next:'board'|'network'){
   const params=new URLSearchParams(q);
   params.set('view',next);
   if(boardId)params.set('boardId',boardId);
   params.set('mode',mode);
   params.delete('focusNodeId');
   for(const id of selected)params.append('focusNodeId',id);
   const edge=networkOpen?relationId:lastRelation.current;
   if(next==='network'&&edge)params.set('networkRelation',edge);
   else params.delete('networkRelation');
   return pathname+'?'+params;
 }
 const boardControls=<div className="simple-board-tools" aria-label="白板操作" data-testid="board-mode">
   {canvasOrNetwork&&<nav className="board-view-switch" aria-label="白板视图">
     <Link to={tabUrl('board')} preserveContext={false} aria-current={!networkOpen?'page':undefined} onClick={event=>{if(!networkOpen)event.preventDefault();}}><Icon name="board" size={15}/>画布</Link>
     <Link to={tabUrl('network')} preserveContext={false} aria-current={networkOpen?'page':undefined} onClick={event=>{if(networkOpen)event.preventDefault();}}><Icon name="relations" size={15}/>项目关系网</Link>
   </nav>}
   {view==='board'?<>
     {!readonly&&<button className="board-write" onClick={writeCard}><Icon name="plus" size={16}/>写卡片</button>}
     <button ref={libraryToggle} className="board-material-trigger" onClick={toggleMaterialLibrary} aria-expanded={materialLibraryVisible} aria-controls="board-material-library"><Icon name="library" size={16}/>资料与摘录</button>
   </>:!networkOpen&&<button onClick={()=>updateView('board','overview')}><Icon name="left" size={15}/>返回白板</button>}
   {view==='board'&&<div className="board-more" ref={moreBox} onBlur={event=>{if(event.relatedTarget&&!event.currentTarget.contains(event.relatedTarget))setMore(false);}}>
     <button ref={moreButton} aria-label="更多" aria-expanded={more} aria-controls="board-more-options" title="更多" onClick={()=>setMore(!more)}><Icon name="more" size={18}/></button>
     {more&&<div className="board-more-options" id="board-more-options" onClick={event=>{if((event.target as Element).closest('button,a'))setMore(false);}}>
       <button onClick={openFind}><Icon name="search" size={15}/>查找当前白板</button>
     </div>}
   </div>}
 </div>;
 return <div className="project-page research-board" data-workspace-view={view}>{readonly&&<div className="notice">只读归档项目 · 可查看和导出，恢复后才能编辑。<Link to="/me/projects?status=archived">管理归档</Link></div>}
 {headerHost?createPortal(boardControls,headerHost):boardControls}
 {pending&&<div className="error" role="alert">工作版未保存：{error}。操作仍保留，可重试。<button onClick={()=>apply(pending)}>重试保存</button><button onClick={()=>{const draft=structuredClone(data);pending(draft);download('工作版未保存草稿.json',JSON.stringify(draft,null,2),'application/json')}}>导出草稿</button></div>}
 {networkOpen&&<Suspense fallback={<p role="status">正在打开项目关系网…</p>}>
   <ProjectNetworkView data={data} project={project} boardId={boardId}/>
 </Suspense>}
 <div hidden={networkOpen} onKeyDown={e=>{if(e.key==='Escape'&&!cardMenu&&!modal&&!summaryIds&&mode==='relation'){e.preventDefault();closePanel();}}} className={'workspace '+(fileOpen?'':'files-collapsed')+' '+(mode==='relation'&&view==='board'?'with-panel':'')}>
 {!canvasOrNetwork&&<aside className="project-files" aria-label="项目材料文件栏" data-testid="project-members"><div className="toolbar"><h3>项目文件 <span className="tag">{members.length}</span></h3><button onClick={()=>setFileOpen(false)} aria-label="收起项目文件">‹</button></div><label>搜索当前项目<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="资料、笔记或想法"/></label><div className="file-list">{filtered.map(m=>{const n=nodes.find(n=>n.ref.id===m.ref.id&&n.ref.kind===m.ref.kind);return <div className="file-item" key={m.id} data-resource-id={m.ref.id}><span className="eyebrow">{m.ref.kind==='resource'?'资料':m.ref.kind==='note'?'笔记':'想法'} · {n?'已放置':'未放上工作版'}</span><strong>{objTitle(m.ref)||'来源失效'}</strong><button disabled={readonly&&!n} onClick={()=>n?locate(n):place(m.ref)}>{n?'定位节点':'放到工作版'}</button></div>})}{!filtered.length&&<p>暂无项目材料。可查找资料或导入。</p>}</div><Link to={"/me/library?targetProjectId="+pid}>从我的资料选择 →</Link></aside>}
 <div className="work-center"><div className={"workspace-caption "+(view==='board'?'board-caption':'')}><button onClick={()=>setFileOpen(!fileOpen)}>{fileOpen?'收起文件栏':'展开文件栏'}</button><span>{view==='board'?'单击选择卡片，双击打开':view==='files'?'同一项目的去重材料':'当前项目 · 去重统计'}</span><span className="muted">{resources.length} 份资料 · {members.filter(m=>m.ref.kind==='note').length} 条笔记</span></div>
 {canvasOrNetwork?<><div ref={canvasRef} tabIndex={0} aria-label="研究画布" className={'board-canvas '+(dragMaterial?'material-drag-active ':'')+(gestures.panReady?'pan-ready ':'')+(gestures.panning?'panning':'')} data-testid="board-canvas" onDragOver={event=>{
   if (!readonly && dragMaterial && event.dataTransfer.types.includes(materialDragType)) {
     event.preventDefault();event.dataTransfer.dropEffect='move';
   }
 }} onDrop={dropMaterial} onDoubleClick={event=>{if(!objectDraft)direct.doubleClick(event);}} onContextMenu={openCanvasMenu} {...gestures.canvasProps}>
 <div className="board-space" style={{transform:`translate(${displayViewport.x}px,${displayViewport.y}px) scale(${displayViewport.zoom})`}}>{data.groups.filter(g=>g.projectId===pid && g.boardId===boardId).map(g=>{const cards=renderedNodes.filter(n=>n.groupId===g.id);const b=boardBounds(cards,18);return b?<div key={g.id} className="board-group" style={{left:b.x,top:b.y-27,width:b.width,height:b.height+27}}><button className="board-section-handle" data-section-handle={g.id} aria-label={'选择分区 '+g.title} title="拖动标题以移动分区；双击重命名"
  onClick={event=>{if(event.detail===0)updateView('board','overview',cards.map(n=>n.id));}}
  onDoubleClick={event=>{event.stopPropagation();if(!readonly){setEditingSection(g.id);setTitle(g.title);setModal('rename-section');}}}>{g.title}<small>{cards.length} 张卡片</small></button></div>:null;})}
 <svg className="edges board-connections" width="1" height="1" aria-label="卡片之间的关系">
   {data.edgeBindings.map(edge=>{
     const from=renderedNodes.find(n=>n.id===edge.sourceNodeId),to=renderedNodes.find(n=>n.id===edge.targetNodeId);
     const relation=data.relations.find(r=>r.id===edge.relationId);
     if(!from||!to)return null;
     if(edge.relationId===null){
       const edit=()=>direct.editConnector(edge,{x:(from.x+from.width/2+to.x+to.width/2)/2,y:(from.y+from.height/2+to.y+to.height/2)/2});
       return <BoardConnection key={edge.id} edgeId={edge.id} from={from} to={to} label={edge.label??''}
         actionLabel={'普通连线：'+(edge.label || objTitle(from.ref)+' — '+objTitle(to.ref))}
         selected={direct.selectedEdge===edge.id} dotted={false} disabled={readonly}
         onOpen={edit} onMenu={()=>{if(!readonly)edit();}} onDelete={()=>changeConnector(edge.id,null)}/>;
     }
     if(!relation)return null;
     const summary=relation.type==='summary_source';
     return <BoardConnection key={edge.id} edgeId={edge.id} from={from} to={to} label={relLabels[relation.type]}
       actionLabel={summary?'查看汇总卡：'+objTitle(to.ref):'查看连线：'+relLabels[relation.type]}
       dotted={summary||relation.type==='hypothesis'} selected={selected.includes(from.id)||selected.includes(to.id)} disabled={false}
       onOpen={()=>summary?openCard(to,'edit'):setInspectedRelationId(relation.id)}/>;
   })}
   {direct.preview}
 </svg>
 {renderedNodes.map(n=>inPlace&&n.id===sel?.id?
   <BoardInPlaceCard key={n.id} node={n} title={cardTitle} width={inPlace.width}
     maxHeight={inPlace.maxHeight} zoom={displayViewport.zoom} close={closePanel}>{content}</BoardInPlaceCard>:
   <BoardCanvasCard key={n.id} boardCommit={readonly?undefined:boardCommit} data={data} node={n} title={objTitle(n.ref)||'来源失效'} selected={highlighted.includes(n.id)} position={n}
   zoom={displayViewport.zoom} onResize={readonly?undefined:(width,finish)=>resizeCard(n.id,width,finish)} connectionTarget={direct.target===n.id}
   onEditCard={()=>openCard(n,'edit')} onOpenCard={()=>openCard(n)} onOpenSource={()=>updateView('board','overview',[n.id])} onSelect={shift=>selectCard(n.id,shift)} onMenu={(x,y)=>openCardMenu(n,x,y)}
   onMove={(dx,dy)=>moveCards(selected.includes(n.id)?selected:[n.id],{x:dx,y:dy})}
   onRemove={()=>removePlacements(selected.includes(n.id)?selected:[n.id])}>{direct.handle(n)}</BoardCanvasCard>)}
 {childTiles.map(tile=><ChildBoardCard key={tile.board.id} data={data} tile={tile} zoom={displayViewport.zoom} readonly={readonly} move={point=>moveChild(tile.board.id,point)}/>)}
 {objects.map(object=><FreeObject key={object.id} object={object} readonly={readonly} zoom={displayViewport.zoom} edit={setObjectDraft} apply={apply}/>)}
 {gestures.marquee&&<div className="whiteboard-marquee" aria-hidden="true" style={{left:gestures.marquee.x,top:gestures.marquee.y,width:gestures.marquee.width,height:gestures.marquee.height}}/>}
 </div>
 {findOpen&&<BoardFind data={data} nodes={renderedNodes} locate={locate} close={closeFind}/>}
 {canvasMenu&&<CanvasMenu location={canvasMenu} close={()=>{setCanvasMenu(null);canvasRef.current?.focus({preventScroll:true});}} actions={[
   {label:'在此新建卡片',key:'N',disabled:readonly,run:()=>direct.startCard(canvasMenu.board)},
   ...(selected.length>1?[{label:'将所选卡片分组',disabled:readonly,run:()=>createSection(selected)}]:[]),
   {label:'全选卡片',key:'⌘/Ctrl A',disabled:!nodes.length,run:()=>updateView('board','overview',nodes.map(n=>n.id))},
   {label:'适应整个白板',key:'⇧1',run:fit},{label:'聚焦所选卡片',key:'⇧2',disabled:!selected.length,run:fitSelection}
 ]}/>}
 {direct.editor}{objectDraft&&!readonly&&<FreeObjectEditor key={JSON.stringify(objectDraft)} draft={objectDraft} viewport={displayViewport} canvas={canvasRef} projectId={pid} boardId={boardId} apply={apply} close={()=>{setObjectDraft(null);canvasRef.current?.focus({preventScroll:true});}}/>}{!nodes.length&&!objects.length&&!childTiles.length&&!objectDraft&&!direct.editing&&<div className="board-empty"><h2>这块白板还是空的</h2><p>从「资料与摘录」拖入材料，或点「写卡片」记下想法。</p></div>}</div>
 <div className="board-footline">
 {linkStart&&!readonly&&<p className="board-guide"><span role="status">点另一张卡片完成连线</span><button onClick={()=>setLinkStart(null)}>取消</button></p>}
 <div className="board-bottom board-history-controls" role="group" aria-label="编辑历史">
   <button aria-label="撤销" title="撤销 (⌘/Ctrl Z)" disabled={readonly||!steps.undo} onClick={()=>undo()}>撤销</button>
   <button aria-label="重做" title="重做 (⌘/Ctrl Shift Z)" disabled={readonly||!steps.redo} onClick={()=>undo(true)}>重做</button>
 </div>
 <div className="board-bottom" aria-label="画布缩放"><button aria-label="缩小画布" disabled={workingViewport.zoom<=.1} onClick={()=>zoom(workingViewport.zoom-.1)}><Icon name="minus" size={14}/></button><span>{Math.round(workingViewport.zoom*100)}%</span><button aria-label="放大画布" disabled={workingViewport.zoom>=3} onClick={()=>zoom(workingViewport.zoom+.1)}><Icon name="plus" size={14}/></button><button onClick={fit}>适应画布</button></div></div></>:view==='files'?<div className="file-table"><div className="toolbar"><h2>项目文件</h2><select aria-label="筛选项目文件类型" value={fileFilter} onChange={e=>setFileFilter(e.target.value)}><option value="all">全部类型</option>{Object.entries(mediaLabels).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></div>{filtered.map(m=><div className="project-file-row" key={m.id}><div><strong>{objTitle(m.ref)}</strong><p className="muted">{citationCode(data,m.ref)} · {nodes.some(n=>n.ref.id===m.ref.id)?'已放置':'未放上工作版'}</p></div><label>阅读<select disabled={readonly} value={m.reading} onChange={e=>apply(d=>{d.projectMembers.find(x=>x.id===m.id)!.reading=e.target.value as typeof m.reading})}><option value="unread">未读</option><option value="reading">阅读中</option><option value="read">已读</option></select></label><label>选材<select disabled={readonly} value={m.selection} onChange={e=>apply(d=>{d.projectMembers.find(x=>x.id===m.id)!.selection=e.target.value as typeof m.selection})}><option value="candidate">候选</option><option value="included">纳入</option><option value="excluded">排除</option></select></label><button disabled={readonly} onClick={()=>place(m.ref)}>放到工作版</button><button disabled={readonly} onClick={()=>{setRemoveId(m.id);setModal('remove-member')}}>移出项目</button></div>)}{!filtered.length&&<Empty title="项目没有匹配材料"/>}</div>:<div className="analysis-view"><h2>项目材料构成</h2><p>统计 {resources.length} 份去重资料；{resources.filter(r=>!r.sourceDate).length} 份年代未详。画布重复引用不增加样本数。</p><div className="analysis-bars">{Object.entries(mediaLabels).map(([k,l])=>{const count=resources.filter(r=>r.mediaType===k).length;return <button key={k} onClick={()=>{setFileFilter(k);updateView('files')}}><span>{l}</span><span className="bar" style={{width:Math.max(3,resources.length?count/resources.length*60:0)+'%'}}/><strong>{count}</strong></button>})}</div><h3>主题分布</h3><p className="muted">非互斥标签；同一资料可在多个主题计数。</p><div className="row">{[...new Set(resources.flatMap(r=>r.subjects))].map(s=><span className="tag" key={s}>{s} · {resources.filter(r=>r.subjects.includes(s)).length}</span>)}</div><h3>已记录的研究关系</h3><p className="muted">以下关系由用户确认。相似或已采纳不代表历史事实已被证明。</p>{data.relations.filter(r=>r.projectId===pid).map(r=><div className="relation-row" key={r.id}><strong>{objTitle(r.from)} → {objTitle(r.to)}</strong><p>{relLabels[r.type]} · {r.rationale}</p><small>{r.state==='inactive'?'关联材料移出，关系失效':r.needsReview?'来源更新，需复核':'用户已确认'}</small><button disabled={readonly} onClick={()=>{setRemoveId(r.id);setModal('remove-relation')}}>删除研究关系</button></div>)}</div>}
 </div>
 {materialLibraryVisible&&<BoardMaterials data={data} projectId={pid} nodes={nodes} readonly={readonly}
   onClose={closeMaterialLibrary} onPlace={place} onDrag={setDragMaterial}/>}
 {view==='board'&&mode==='relation'&&<aside className="board-context" data-testid="context-panel" aria-label="建立研究关系">
   <div className="toolbar"><strong>建立研究关系</strong><button onClick={closePanel} aria-label="关闭任务面板">×</button></div>
   <div className="stack"><p>起点：{sel&&objTitle(sel.ref)}</p><label>终点<select value={target} onChange={e=>setTarget(e.target.value)}>{nodes.filter(n=>n.id!==sel?.id).map(n=><option key={n.id} value={n.id}>{objTitle(n.ref)}</option>)}</select></label><label>关系类型<select value={relType} onChange={e=>setRelType(e.target.value)}>{Object.entries(relLabels).filter(([v])=>v!=='summary_source').map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><label>关系理由（必填）<textarea value={reason} onChange={e=>setReason(e.target.value)} rows={5}/></label><p className="muted">这是研究者的关系判断，不代表历史事实已证实。</p><button className="primary" disabled={readonly||!sel||!target||target===sel.id||!reason.trim()} onClick={()=>{if(sel&&connectCards(sel.id,target,relType as Relation['type'],reason))updateView('board','overview')}}>确认建立关系</button></div>
 </aside>}
 </div>
 {focused&&<BoardFocusDialog key={focused.id} title={objTitle(focused.ref)||'卡片'}
   boardName={data.whiteboards?.find(b=>b.id===boardId)?.title||projectTitle(project)}
   kind={kind} wide={!!resource} quickNote={quick} quickLook={mode==='look'} onClose={closePanel}>
   {content}
   {!quick&&placements.length>1&&<details className="board-card-locations"><summary>所在白板</summary>
     {placements.map(location=><Link key={location.nodeId} to={canvasUrl(location.projectId,location.boardId,location.nodeId)}>{location.title}</Link>)}
   </details>}
 </BoardFocusDialog>}
 {!networkOpen&&cardMenu&&<BoardCardMenu {...cardMenu} selectedIds={cardMenu.ids} colors={nodes.filter(n=>cardMenu.ids.includes(n.id)).map(n=>n.color)} onColor={color=>colorCards(cardMenu.ids,color)} readonly={readonly} onClose={()=>setCardMenu(null)} onSummary={openSummary} onRemove={()=>removePlacements(cardMenu.ids)} onPreview={()=>{const node=nodes.find(n=>n.id===cardMenu.nodeId);if(node)openCard(node,'edit');}}/>}
 {!networkOpen&&inspectedRelation&&<Modal title={relLabels[inspectedRelation.type]} onClose={()=>setInspectedRelationId(null)}>
   <p className="relation-endpoints">{objTitle(inspectedRelation.from)} → {objTitle(inspectedRelation.to)}</p>
   <p className="board-observation">{inspectedRelation.rationale}</p>
 </Modal>}
 {!networkOpen&&summaryIds&&<BoardSummaryDialog data={data} projectId={pid} nodeIds={summaryIds} readonly={readonly} error={error} onClose={()=>setSummaryIds(null)} onCreate={createSummary}/>}
 {!networkOpen&&modal&&<Modal title={{group:'将选中节点分组','rename-section':'重命名分区','remove-member':'移出项目','remove-relation':'删除研究关系'}[modal]||''} onClose={()=>setModal('')}>
 {modal==='rename-section'?<form className="stack" onSubmit={event=>{
    event.preventDefault();if(!title.trim())return;
    if(apply(d=>{const group=d.groups.find(g=>g.id===editingSection);if(group)group.title=title.trim();},'分区名称已保存'))setModal('');
  }}><label>分区名称<input autoFocus value={title} onChange={event=>setTitle(event.target.value)}/></label><button disabled={readonly||!title.trim()} className="primary">保存名称</button></form>:modal==='group'?<div className="stack"><p>将 {selected.length} 个选中节点加入组，不复制原始材料。</p><label>组名<input value={title} onChange={e=>setTitle(e.target.value)}/></label><button disabled={!title.trim()||readonly} onClick={()=>{if(apply(d=>{const id=uid('group');d.groups.push({id,projectId:pid,boardId,title,memberRefs:nodes.filter(n=>selected.includes(n.id)).map(n=>n.ref),sourceCollectionId:null,sourceCollectionRevision:null});d.boardNodes.filter(n=>selected.includes(n.id)).forEach(n=>n.groupId=id)}))setModal('')}}>确认分组</button></div>:<div className="stack"><p>{modal==='remove-member'?'移除项目引用及对应摆放，相关关系失效、计划引用标待复核；个人资料和原件保留。':'删除这条研究关系及其所有可视绑定。资料保留，可撤销。'}</p><button autoFocus onClick={()=>setModal('')}>取消</button><button disabled={readonly} onClick={()=>{if(apply(d=>{if(modal==='remove-member'){const m=d.projectMembers.find(m=>m.id===removeId);if(!m)return;const ids=d.boardNodes.filter(n=>n.projectId===pid&&n.ref.id===m.ref.id).map(n=>n.id);d.projectMembers=d.projectMembers.filter(m=>m.id!==removeId);d.boardNodes=d.boardNodes.filter(n=>!ids.includes(n.id));d.edgeBindings=d.edgeBindings.filter(e=>!ids.includes(e.sourceNodeId)&&!ids.includes(e.targetNodeId));d.relations.filter(r=>r.projectId===pid&&(r.from.id===m.ref.id||r.to.id===m.ref.id)).forEach(r=>r.state='inactive');const plan=d.researchPlans.find(p=>p.projectId===pid);if(plan)Object.values(plan.sections).filter(s=>s.refs.some(r=>r.id===m.ref.id)).forEach(s=>s.needsReview=true);}else{d.relations=d.relations.filter(r=>r.id!==removeId);d.edgeBindings=d.edgeBindings.filter(e=>e.relationId!==removeId);}})){setModal('');setSelected([]);setMode('overview')}}}>确认{modal==='remove-member'?'移出项目':'删除关系'}</button></div>}
 </Modal>}
 {!canvasOrNetwork&&<div className="group-list">{data.groups.filter(g=>g.projectId===pid && g.boardId===boardId).map(g=>{const c=data.collections.find(c=>c.id===g.sourceCollectionId);return <div className="row" key={g.id}><span>组：{g.title} · {g.memberRefs.length} 项</span>{c&&c.revision!==g.sourceCollectionRevision&&<><strong>收藏夹已有变更，未同步</strong><button disabled={readonly} onClick={()=>apply(d=>{const a=d.groups.find(x=>x.id===g.id)!;addMembers(d,pid,c.members);a.memberRefs=structuredClone(c.members);a.sourceCollectionRevision=c.revision;})}>确认同步当前成员</button></>}<button disabled={readonly} onClick={()=>apply(d=>{d.groups=d.groups.filter(x=>x.id!==g.id);d.boardNodes.filter(n=>n.groupId===g.id).forEach(n=>n.groupId=null)})}>解组（保留材料）</button></div>})}</div>}
 </div>;
}
function historyReplace(url:string){window.history.replaceState({},'',browserHref(url));}


