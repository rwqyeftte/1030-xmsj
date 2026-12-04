import type {AppData, Note, ObjectRef, Resource, SourceAnchor} from '../contracts/domain';
import {anchorLabel,canRead,uid} from './store';
import {resourceTitle} from './presentation';

export interface ReadingDraft {title:string; body:string; type:string; ai:boolean;quickResourceId?:string}

function location(anchor:SourceAnchor) {
  switch (anchor.kind) {
    case 'text': return [anchor.paragraphId,anchor.endParagraphId??anchor.paragraphId,anchor.startOffset,anchor.endOffset,anchor.quote];
    case 'pdf': return [anchor.page,anchor.selection?.quote,anchor.selection?.rects.map(r=>[r.x,r.y,r.width,r.height])];
    case 'image': return [anchor.pageIndex??0,anchor.x,anchor.y,anchor.width,anchor.height];
    case 'video': return [!!anchor.point,anchor.startSec,anchor.endSec];
    case 'record': return [anchor.label];
  }
}

export function sameReadingLocation(first:SourceAnchor,second:SourceAnchor) {
  return first.kind===second.kind && first.resourceId===second.resourceId && first.resourceVersionId===second.resourceVersionId
    && JSON.stringify(location(first))===JSON.stringify(location(second));
}

export function excerptTitle(resource:Resource,anchor:SourceAnchor) {
  const excerpt=anchor.kind==='text'?anchor.quote:anchor.kind==='pdf'?anchor.selection?.quote:'';
  const text=Array.from((excerpt??'').trim().replace(/\s+/g,' ')).slice(0,32).join('');
  if(text)return text;
  const label=anchor.kind==='image'?(anchor.width===1&&anchor.height===1?'整图':'局部摘录'):anchorLabel(anchor);
  return resourceTitle(resource)+' · '+label;
}

export function readingCardRef(data:AppData,projectId:string,resource:Resource,anchor:SourceAnchor,draft?:ReadingDraft,noteId?:string):ObjectRef {
  const userId=data.session.userId;
  const source=data.resources.find(r=>r.id===anchor.resourceId);
  if (!userId || !source || source.id!==resource.id || source.versionId!==anchor.resourceVersionId || !canRead(data,{kind:'resource',id:source.id}))
    throw Error('来源已变更或无法访问，请重新选择。');
  const matches=data.anchors.filter(a=>sameReadingLocation(a,anchor));
  const anchorIds=new Set(matches.map(a=>a.id));
  if (noteId) {
    const note=data.notes.find(n=>n.id===noteId && !n.trashedAt && n.ownerId===userId &&
      n.revisions.find(rev=>rev.revision===n.currentRevision)?.anchorIds.some(id=>anchorIds.has(id)));
    if (!note) throw Error('这条笔记已无法访问。');
    return {kind:'note',id:note.id,revision:note.currentRevision};
  }
  if (!draft) throw Error('请选择一处来源。');
  const customTitle=draft.title.trim();
  const title=customTitle||excerptTitle(resource,anchor);
  const body=draft.body.trim();
  const type:Note['type']=draft.type==='interpretation'?'interpretation':draft.type==='observation'?'observation':draft.type==='independent'?'independent':'excerpt';
  const titles=new Set([title]);
  if(!customTitle){
    // Recognize older automatic names when the revision, source position and observation also match.
    if(body){
      titles.add(Array.from(body.replace(/\s+/g,' ')).slice(0,32).join(''));
      if(anchor.kind==='image'||anchor.kind==='video')titles.add(Array.from(body).slice(0,24).join(''));
    }else if(anchor.kind==='image')titles.add(resourceTitle(resource)+' · '+anchorLabel(anchor));
  }
  const existing=data.notes.find(n=>!n.trashedAt && n.ownerId===userId && titles.has(n.title) && n.type===type && n.revisions.some(rev=>
    rev.revision===n.currentRevision && rev.body.trim()===body && rev.aiAssisted===draft.ai && rev.anchorIds.length===1 && anchorIds.has(rev.anchorIds[0])));
  if (existing) return {kind:'note',id:existing.id,revision:existing.currentRevision};
  const origin=matches[0]??anchor;
  if (!matches.length) data.anchors.push(anchor);
  const id=uid('note');
  data.notes.push({id,title,type,ownerId:userId,originProjectId:projectId,currentRevision:1,relatedNoteIds:[],
    ...(draft.quickResourceId===resource.id?{quickResourceId:resource.id}:{}),
    revisions:[{revision:1,body,anchorIds:[origin.id],aiAssisted:draft.ai,createdAt:new Date().toISOString()}]});
  return {kind:'note',id,revision:1};
}
