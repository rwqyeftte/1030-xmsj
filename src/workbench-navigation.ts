import type {AppData, BoardNode, BoardView, ObjectRef, Project} from '../contracts/domain';

export const workbenchUrl = '/me/projects';
export const allProjectsUrl = workbenchUrl+'?view=all';

export function workspaceCardUrl(ref:ObjectRef) {
  return '/me/workspace/card?'+new URLSearchParams({kind:ref.kind,id:ref.id});
}

export function canvasUrl(projectId:string,boardId?:string,focusNodeId?:string) {
  const query=new URLSearchParams({view:'board'});
  if (boardId) query.set('boardId',boardId);
  if (focusNodeId) {query.set('mode','preview');query.set('focusNodeId',focusNodeId);}
  return '/me/projects/'+encodeURIComponent(projectId)+'/archive?'+query;
}

type WorkspaceData=Pick<AppData,'projects'|'session'|'whiteboards'>;
const lastCanvasKey=(userId:string)=>'literature-center:last-canvas:'+userId;

function readBookmark(userId:string):{projectId:string;boardId?:string}|undefined {
  try {
    const stored=localStorage.getItem(lastCanvasKey(userId));
    if (!stored) return;
    if (!stored.startsWith('{')) return {projectId:stored};
    const value=JSON.parse(stored);
    if (value && typeof value.projectId==='string') return {projectId:value.projectId,boardId:typeof value.boardId==='string'?value.boardId:undefined};
  } catch {/* The list of boards is still available if browser storage is disabled. */}
}

export function rememberCanvas(project:Project,userId:string|null,boardId?:string) {
  if (!userId || project.ownerId!==userId || project.status!=='active') return;
  try {localStorage.setItem(lastCanvasKey(userId),JSON.stringify({projectId:project.id,boardId}));}
  catch {/* Saving a bookmark is optional. */}
}

export function lastOpenedCanvas(data:WorkspaceData) {
  const userId=data.session.userId;
  if(!userId)return;
  const bookmark=readBookmark(userId);
  if(!bookmark)return;
  const project=data.projects.find(p=>p.id===bookmark.projectId&&p.ownerId===userId&&p.status==='active');
  if(!project)return;
  const board=data.whiteboards?.find(b=>b.id===bookmark.boardId&&b.projectId===project.id);
  return {project,board};
}

export function lastOpenedProject(data:WorkspaceData) {
  return lastOpenedCanvas(data)?.project;
}

export function lastCanvasUrl(data:WorkspaceData) {
  const recent=lastOpenedCanvas(data);
  return recent&&canvasUrl(recent.project.id,recent.board?.id);
}

export function resolveBoardLocation(query: URLSearchParams, saved: Pick<BoardView, 'view' | 'mode' | 'selectedNodeIds'>, nodes: BoardNode[], reviewState = '') {
  const reviewPanel = ['preview', 'deep', 'relation'].includes(reviewState);
  const focus = query.get('focusNodeId');
  const ids = saved.selectedNodeIds.filter(id => nodes.some(node => node.id === id));
  // A saved multi-selection can share its first node with a deep link. Restore all
  // selected cards only when returning to their saved board, not a link to one card.
  const selected = focus ? nodes.filter(node => node.id === focus).map(node => node.id) : ids;
  if (!selected.length && reviewPanel && nodes[0]) selected.push(nodes[0].id);
  const view = ['files', 'analysis'].includes(reviewState) ? reviewState : query.get('view') || saved.view;
  const mode = reviewPanel && query.get('mode') === 'overview' ? reviewState : query.get('mode') || saved.mode;
  return {view, mode: selected.length ? mode : 'overview', selected};
}
