import type {AppData, BoardNode, BoardView, ObjectRef, Project} from '../contracts/domain';

export const workbenchUrl = '/me/projects';
export const literatureGraphUrl = '/me/literature';
export const allProjectsUrl = workbenchUrl+'?view=all';

export function boardProjectId(path:string) {
  const segment=path.match(/^\/me\/projects\/([^/]+)\/(?:archive|plan)$/)?.[1];
  if(!segment)return;
  try {return decodeURIComponent(segment);} catch {return;}
}

export function projectNetworkUrl(projectId:string,boardId?:string) {
  const query=new URLSearchParams({view:'network'});
  if(boardId)query.set('boardId',boardId);
  return archiveUrl(projectId,query);
}

export function legacyProjectNetworkUrl(path:string,search:string,originPath?:string) {
  const query=new URLSearchParams(search);
  let projectId;
  if(path.endsWith('/relations')) {
    projectId=boardProjectId(path.replace(/\/relations$/, '/archive'));
  } else if(path===literatureGraphUrl && originPath!=='/search/results' &&
    !['paperGroup','paperRelation','paperFocus','paperView'].some(key=>query.has(key))) {
    projectId=query.get('projectId');
  }
  if(!projectId)return;
  query.delete('projectId');
  query.set('view','network');
  return archiveUrl(projectId,query);
}

export function workspaceCardUrl(ref:ObjectRef) {
  return '/me/workspace/card?'+new URLSearchParams({kind:ref.kind,id:ref.id});
}

export function canvasUrl(projectId:string,boardId?:string,focusNodeId?:string) {
  const query=new URLSearchParams({view:'board'});
  if (boardId) query.set('boardId',boardId);
  if (focusNodeId) {query.set('mode','preview');query.set('focusNodeId',focusNodeId);}
  return archiveUrl(projectId,query);
}

function archiveUrl(projectId:string,query:URLSearchParams) {
  return workbenchUrl+'/'+encodeURIComponent(projectId)+'/archive?'+query;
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
  const focus = query.getAll('focusNodeId');
  const valid = new Set(nodes.map(node=>node.id));
  const selected = [...new Set(focus.length ? focus : saved.selectedNodeIds)].filter(id=>valid.has(id));
  if (!selected.length && reviewPanel && nodes[0]) selected.push(nodes[0].id);
  const view = ['files', 'analysis'].includes(reviewState) ? reviewState : query.get('view') || saved.view;
  const mode = reviewPanel && query.get('mode') === 'overview' ? reviewState : query.get('mode') || saved.mode;
  return {view, mode: selected.length ? mode : 'overview', selected};
}
