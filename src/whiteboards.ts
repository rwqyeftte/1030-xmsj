import type {AppData, ObjectRef, Whiteboard} from '../contracts/domain';
import type {BoardRect} from './board-geometry';
import {arrangeChildBoards} from './board-layout';
import {projectTitle} from './presentation';
import {assertWritable, canRead, uid} from './store';

export function createWhiteboard(data:AppData,projectId:string,parentId:string|undefined,title:string,measured?:BoardRect[]):Whiteboard {
  const project=assertWritable(data,projectId);
  const name=title.trim();
  if (!name) throw Error('请输入白板名称。');
  if (parentId && !data.whiteboards?.some(board=>board.id===parentId && board.projectId===projectId)) {
    throw Error('上一级白板不存在。');
  }
  const board:Whiteboard={id:uid('board'),projectId,parentId,title:name};
  (data.whiteboards??=[]).push(board);
  arrangeChildBoards(data,projectId,parentId,measured);
  project.updatedAt=new Date().toISOString();
  return board;
}

export function whiteboardPath(data:AppData,projectId:string,boardId?:string) {
  const project=data.projects.find(p=>p.id===projectId && p.ownerId===data.session.userId);
  const path:{id?:string;title:string}[]=[];
  if (!project) return path;
  const boards=new Map(data.whiteboards?.filter(b=>b.projectId===projectId).map(b=>[b.id,b]));
  const seen=new Set<string>();
  let board=boardId?boards.get(boardId):undefined;
  while (board && !seen.has(board.id)) {
    path.unshift({id:board.id,title:board.title});
    seen.add(board.id);
    board=board.parentId?boards.get(board.parentId):undefined;
  }
  path.unshift({title:projectTitle(project)});
  return path;
}

export function cardLocations(data:AppData,ref:ObjectRef) {
  if (!canRead(data,ref)) return [];
  const owned=new Set(data.projects.filter(p=>p.ownerId===data.session.userId).map(p=>p.id));
  return data.boardNodes.filter(n=>owned.has(n.projectId) && n.ref.id===ref.id && n.ref.kind===ref.kind)
    .map(node=>({projectId:node.projectId,boardId:node.boardId,nodeId:node.id,
      title:whiteboardPath(data,node.projectId,node.boardId).map(part=>part.title).join(' / ')}));
}

function writableBoard(data:AppData,projectId:string,boardId:string) {
  const project=assertWritable(data,projectId);
  const board=data.whiteboards?.find(b=>b.id===boardId && b.projectId===projectId);
  if (!board) throw Error('这张白板已不存在。');
  return {project,board};
}

export function renameWhiteboard(data:AppData,projectId:string,boardId:string,title:string) {
  const {project,board}=writableBoard(data,projectId,boardId);
  const name=title.trim();
  if (!name) throw Error('请输入白板名称。');
  board.title=name;
  project.updatedAt=new Date().toISOString();
}

export function moveWhiteboard(data:AppData,projectId:string,boardId:string,parentId?:string) {
  const {project,board}=writableBoard(data,projectId,boardId);
  if (parentId) {
    if (!data.whiteboards?.some(b=>b.projectId===projectId && b.id===parentId)) throw Error('目标白板不存在。');
    if (whiteboardPath(data,projectId,parentId).some(b=>b.id===boardId)) throw Error('不能移到自己或其子白板。');
  }
  if(board.parentId===parentId)return;
  board.parentId=parentId;
  delete board.x;delete board.y;
  arrangeChildBoards(data,projectId,parentId);
  project.updatedAt=new Date().toISOString();
}

export function deleteWhiteboard(data:AppData,projectId:string,boardId:string) {
  const {project,board}=writableBoard(data,projectId,boardId);
  const onBoard=(row:{projectId:string;boardId?:string})=>row.projectId===projectId && row.boardId===boardId;
  const nodeIds=new Set(data.boardNodes.filter(onBoard).map(n=>n.id));
  data.edgeBindings=data.edgeBindings.filter(edge=>!nodeIds.has(edge.sourceNodeId)&&!nodeIds.has(edge.targetNodeId));
  data.boardNodes=data.boardNodes.filter(n=>!onBoard(n));
  data.groups=data.groups.filter(g=>!onBoard(g));
  if(data.boardObjects)data.boardObjects=data.boardObjects.filter(item=>!onBoard(item));
  data.boardViews=data.boardViews.filter(v=>!onBoard(v));
  for(const child of data.whiteboards!) {
    if(child.projectId===projectId && child.parentId===boardId) {
      child.parentId=board.parentId;
      delete child.x;delete child.y;
    }
  }
  data.whiteboards=data.whiteboards!.filter(b=>b.id!==boardId || b.projectId!==projectId);
  arrangeChildBoards(data,projectId,board.parentId);
  project.updatedAt=new Date().toISOString();
}
