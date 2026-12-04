import type {AppData} from '../contracts/domain';
import {assertWritable} from './store';

export function deleteBoardPlacements(d:AppData,projectId:string,boardId:string|undefined,ids:string[]) {
  assertWritable(d,projectId);
  const requested=new Set(ids);
  const removed=d.boardNodes.filter(n=>n.projectId===projectId && n.boardId===boardId && requested.has(n.id));
  const removedIds=new Set(removed.map(n=>n.id));
  d.boardNodes=d.boardNodes.filter(n=>!removedIds.has(n.id));
  d.edgeBindings=d.edgeBindings.filter(e=>!removedIds.has(e.sourceNodeId) && !removedIds.has(e.targetNodeId));
  // Collection-backed groups also store a project membership snapshot.
  d.groups=d.groups.filter(group=>{
    if(group.projectId!==projectId || group.boardId!==boardId || group.sourceCollectionId)return true;
    const refs=removed.filter(n=>n.groupId===group.id).map(n=>n.ref);
    if(!refs.length)return true;
    group.memberRefs=group.memberRefs.filter(ref=>!refs.some(r=>r.kind===ref.kind && r.id===ref.id));
    return group.memberRefs.length>0;
  });
}
