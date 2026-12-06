import type {AppData,ObjectRef,Resource,SourceAnchor} from '../contracts/domain';
import {resourceMediaLabel,boardResourceTitle,resourceTitle} from './presentation';
import {anchorLabel,canRead} from './store';
import {cardKey,displayCardBody,isWorkspaceCardTrashed,workspaceCards} from './workspace-cards';

export type MaterialScope='resources'|'excerpts';
type Material={ref:ObjectRef;title:string;kind:string;description:string;searchText:string;resource?:Resource};

function normalizedLine(text:string) {
  return text.trim().replace(/\s+/g,' ');
}

// Use one distinct paragraph on the board. Keep the original text in the editor and search index.
export function boardTextPreview(title:string,body:string) {
  const heading=normalizedLine(title);
  return displayCardBody(body).split(/\r?\n/).map(line=>line.trim())
    .find(line=>line && normalizedLine(line)!==heading)??'';
}

export function sourceExcerpt(anchor:SourceAnchor|undefined) {
  if(anchor?.kind==='text')return anchor.quote;
  if(anchor?.kind==='pdf')return anchor.selection?.quote;
}

export function materialInfo(data:AppData,ref:ObjectRef):Material|undefined {
  if(!canRead(data,ref)||isWorkspaceCardTrashed(data,ref))return;
  if(ref.kind==='resource') {
    const resource=data.resources.find(item=>item.id===ref.id)!;
    const title=boardResourceTitle(resource);
    const kind=resourceMediaLabel(resource);
    return {ref,title,kind,description:resource.description,resource,
      searchText:[title,resourceTitle(resource),kind,resource.description,...resource.subjects].join(' ')};
  }
  if(ref.kind==='idea') {
    const idea=data.ideas.find(item=>item.id===ref.id)!;
    const description=displayCardBody(idea.body);
    return {ref,title:idea.title,kind:'研究卡片',description,searchText:[idea.title,description,'研究卡片'].join(' ')};
  }
  const note=data.notes.find(item=>item.id===ref.id)!;
  const revision=note.revisions.find(item=>item.revision===(ref.revision??note.currentRevision));
  if(!revision)return;
  const anchors=revision.anchorIds.flatMap(id=>data.anchors.find(a=>a.id===id)??[]);
  const sourceNames=anchors.flatMap(anchor=>{
    const source=data.resources.find(r=>r.id===anchor.resourceId);
    return source&&canRead(data,{kind:'resource',id:source.id})?[boardResourceTitle(source)]:[];
  });
  const firstSource=sourceNames[0];
  const kind=firstSource?'摘录 · '+firstSource:anchors.length?'摘录':'笔记';
  const observation=displayCardBody(revision.body);
  const description=sourceExcerpt(anchors[0])||observation||(anchors[0]&&anchorLabel(anchors[0]))||'';
  return {ref,title:note.title,kind,description,
    searchText:[note.title,kind,observation,...sourceNames,...anchors.map(sourceExcerpt)].join(' ')};
}

export function projectMaterialRefs(data:AppData,projectId:string):ObjectRef[] {
  if(!data.session.userId || !data.projects.some(p=>p.id===projectId&&p.ownerId===data.session.userId))return [];
  return [
    ...data.projectMembers.filter(m=>m.projectId===projectId).map(m=>m.ref),
    ...data.boardNodes.filter(n=>n.projectId===projectId).map(n=>n.ref),
    ...data.notes.filter(n=>n.originProjectId===projectId).map(n=>({kind:'note' as const,id:n.id})),
    ...data.ideas.filter(i=>i.projectId===projectId).map(i=>({kind:'idea' as const,id:i.id})),
  ];
}

export function boardShelfMaterials(data:AppData,projectId:string) {
  if(!data.session.userId || !data.projects.some(p=>p.id===projectId&&p.ownerId===data.session.userId))return [];
  const projectRefs=projectMaterialRefs(data,projectId);
  const projectKeys=new Set(projectRefs.map(cardKey));
  const seen=new Set<string>();
  const materials=[];
  for(const ref of [...projectRefs,...workspaceCards(data).map(card=>card.ref)]) {
    const key=cardKey(ref);
    if(seen.has(key))continue;
    const info=materialInfo(data,ref);
    if(!info)continue;
    seen.add(key);
    materials.push({...info,project:projectKeys.has(key)});
  }
  // Keep each project's explicit note revision when a personal copy also exists.
  // Real holdings come before synthetic fixture materials within each section.
  return materials.sort((a,b)=>Number(b.project)-Number(a.project)
    || Number(!!a.resource?.isDemo)-Number(!!b.resource?.isDemo));
}
