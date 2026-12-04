import type {AppData,BoardNode,ObjectRef,Resource,SourceAnchor} from '../contracts/domain';
import {addMembers,assertWritable,canRead} from './store';
import {projectSourceNotes,placeSourceNote} from './board-observations';
import {readingCardRef,sameReadingLocation,type ReadingDraft} from './reading-card';
import type {BoardRect} from './board-geometry';

// Both destinations reference the same library card. Decide placement within the same commit as the note.
export function saveBoardExcerpt(data:AppData,node:BoardNode,resource:Resource,anchor:SourceAnchor,draft:Pick<ReadingDraft,'title'|'body'>,
  destination:'library'|'board',occupied:BoardRect[],noteId?:string) {
  const project=assertWritable(data,node.projectId);
  const source=data.boardNodes.find(n=>n.id===node.id&&n.projectId===node.projectId&&n.boardId===node.boardId&&
    n.ref.kind==='resource'&&n.ref.id===resource.id);
  if(!source||!canRead(data,source.ref))throw Error('资料已移出这张白板。');
  if(noteId&&!projectSourceNotes(data,project.id,resource).some(n=>n.id===noteId&&
    n.revisions.find(r=>r.revision===n.currentRevision)?.anchorIds.includes(anchor.id)))throw Error('摘录已变更，请重新选择。');
  const ref:ObjectRef=readingCardRef(data,project.id,resource,anchor,{...draft,type:'excerpt',ai:false},noteId);
  const note=data.notes.find(n=>n.id===ref.id);
  const revision=note?.revisions.find(r=>r.revision===note.currentRevision);
  const origin=data.anchors.find(a=>revision?.anchorIds.includes(a.id)&&sameReadingLocation(a,anchor));
  if(!origin)throw Error('摘录的来源位置已变更，请重新选择。');
  if(destination==='board')return {ref,anchor:origin,placed:placeSourceNote(data,source,ref,occupied)};
  addMembers(data,project.id,[ref]);
  return {ref,anchor:origin};
}
