import type {AppData,Whiteboard} from '../contracts/domain';
import {freeCardPosition,type BoardRect} from './board-geometry';

export const childTileSize={width:240,height:162};
export type ChildBoardTile=BoardRect & {board:Whiteboard};

export function childBoardTiles(data:AppData,projectId:string,parentId?:string,measured?:BoardRect[]):ChildBoardTile[] {
  const children=(data.whiteboards??[]).filter(b=>b.projectId===projectId && b.parentId===parentId);
  const nodes=data.boardNodes.filter(n=>n.projectId===projectId && n.boardId===parentId);
  // A board opened through the tree may have text or images taller than their
  // stored minimum heights. Without measurements, start beyond the last card.
  const originX=!measured?.length && nodes.length?Math.max(0,...nodes.map(n=>n.x+n.width+24-60)):0;
  const occupied:BoardRect[]=[...nodes,...(measured??[])];
  const placed=(b:Whiteboard)=>Number.isFinite(b.x)&&Number.isFinite(b.y);
  for(const board of children) {
    if(placed(board))occupied.push({x:board.x!,y:board.y!,...childTileSize});
  }
  return children.map(board=>{
    if(placed(board))return {board,x:board.x!,y:board.y!,...childTileSize};
    const point=freeCardPosition(occupied.map(r=>({...r,x:r.x-originX})),childTileSize.width,childTileSize.height);
    const rect={x:point.x+originX,y:point.y,...childTileSize};
    occupied.push(rect);
    return {board,...rect};
  });
}

export function arrangeChildBoards(data:AppData,projectId:string,parentId?:string,measured?:BoardRect[]) {
  for(const tile of childBoardTiles(data,projectId,parentId,measured)) {
    tile.board.x=tile.x;
    tile.board.y=tile.y;
  }
}

// Earlier local saves kept the hierarchy without coordinates for its canvas tiles.
export function upgradeWhiteboardLayout(data:AppData) {
  const missing=data.whiteboards?.filter(b=>!Number.isFinite(b.x)||!Number.isFinite(b.y));
  if(!missing?.length)return data;
  const next={...data,whiteboards:data.whiteboards!.map(b=>({...b}))};
  for(const board of missing)arrangeChildBoards(next,board.projectId,board.parentId);
  return next;
}
