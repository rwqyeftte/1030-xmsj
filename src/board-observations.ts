import type {AppData,BoardNode,ObjectRef,Resource} from '../contracts/domain';
import {freeCardPosition,type BoardRect} from './board-geometry';
import {placeNode} from './store';

export function projectSourceNotes(data:AppData,projectId:string,resource:Resource) {
  const anchors=new Set(data.anchors.filter(a=>a.resourceId===resource.id&&a.resourceVersionId===resource.versionId).map(a=>a.id));
  const members=new Set(data.projectMembers.filter(m=>m.projectId===projectId&&m.ref.kind==='note').map(m=>m.ref.id));
  return data.notes.filter(note=>note.ownerId===data.session.userId&&!note.trashedAt&&(note.originProjectId===projectId||members.has(note.id))&&
    note.revisions.find(r=>r.revision===note.currentRevision)?.anchorIds.some(id=>anchors.has(id)));
}

export function placeSourceNote(data:AppData,source:BoardNode,ref:ObjectRef,occupied:BoardRect[]) {
  const {projectId,boardId}=source;
  const existing=data.boardNodes.find(n=>n.projectId===projectId&&n.boardId===boardId&&n.ref.kind===ref.kind&&n.ref.id===ref.id);
  if(existing)return existing;
  const note=placeNode(data,projectId,ref,boardId);
  const gap=44;
  const right={x:source.x+source.width+gap,y:source.y};
  const siblings=occupied.filter(r=>r.x===right.x&&r.y>=source.y&&r.y<=source.y+source.height)
    .sort((a,b)=>a.y-b.y);
  const candidates=[
    right,...siblings.map(r=>({x:right.x,y:r.y+r.height+gap})),
    {x:source.x-note.width-gap,y:source.y},
    {x:source.x,y:source.y+source.height+gap},
    {x:source.x,y:source.y-note.height-gap},
  ];
  const position=candidates.find(p=>occupied.every(r=>p.x+note.width+16<=r.x||p.x>=r.x+r.width+16||
    p.y+note.height+16<=r.y||p.y>=r.y+r.height+16));
  Object.assign(note,position??freeCardPosition(occupied,note.width,note.height));
  return note;
}
