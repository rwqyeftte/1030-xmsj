import type {AppData,ObjectRef,SourceAnchor,WorkspaceTag} from '../contracts/domain';
import {personalResourceIds} from './personal-library';
import {bookRef} from './craft-book-migration';
import {resourceMediaLabel,noteLinkLabel,resourceTitle} from './presentation';

export interface WorkspaceCard {
  ref:ObjectRef;
  title:string;
  body:string;
  type:string;
  anchors:SourceAnchor[];
  journalDate?:string;
  trashedAt?:string;
}
export const cardKey=(ref:ObjectRef)=>ref.kind+':'+ref.id;
export const sameCard=(first:ObjectRef,second:ObjectRef)=>first.kind===second.kind&&first.id===second.id;
export function isWorkspaceCardTrashed(data:AppData,ref:ObjectRef) {
  if(ref.kind==='note')return !!data.notes.find(n=>n.id===ref.id)?.trashedAt;
  if(ref.kind==='idea')return !!data.ideas.find(i=>i.id===ref.id)?.trashedAt;
  return false;
}
export function updateCardTrash(data:AppData,ref:ObjectRef,trashedAt:string|null) {
  const owner=data.session.userId;
  const note=ref.kind==='note'?data.notes.find(n=>n.id===ref.id&&n.ownerId===owner):undefined;
  const idea=ref.kind==='idea'?data.ideas.find(i=>i.id===ref.id):undefined;
  const project=idea&&data.projects.find(p=>p.id===idea.projectId&&p.ownerId===owner);
  const record=note??(project?.status==='active'?idea:undefined);
  if(!owner||!record)throw Error('这张卡片为只读。');
  if(trashedAt)record.trashedAt??=trashedAt;
  else delete record.trashedAt;
}
export function workspaceCards(data:AppData,scope:'active'|'trash'='active'):WorkspaceCard[] {
  const owner=data.session.userId;
  if(!owner)return [];
  const projectIds=new Set(data.projects.filter(p=>p.ownerId===owner).map(p=>p.id));
  const resourceIds=personalResourceIds(data);
  for(const item of [...data.projectMembers,...data.boardNodes])
    if(projectIds.has(item.projectId)&&item.ref.kind==='resource')resourceIds.add(item.ref.id);
  const trash=scope==='trash';
  const notes=data.notes.filter(n=>n.ownerId===owner&&!!n.trashedAt===trash);
  const anchorById=new Map(data.anchors.map(anchor=>[anchor.id,anchor]));
  const noteCards=notes.map(note=>{
    const revision=note.revisions.find(r=>r.revision===note.currentRevision);
    const anchors=(revision?.anchorIds??[]).flatMap(id=>anchorById.get(id)??[]);
    anchors.forEach(a=>resourceIds.add(a.resourceId));
    return {ref:{kind:'note' as const,id:note.id},title:note.title,body:revision?.body??'',journalDate:note.journalDate,trashedAt:note.trashedAt,
      type:note.journalDate?'日记':anchors.length?'摘录':'笔记',anchors};
  });
  return [...noteCards,...data.ideas.filter(i=>projectIds.has(i.projectId)&&!!i.trashedAt===trash).map(i=>({
    ref:{kind:'idea' as const,id:i.id},title:i.title,body:i.body,trashedAt:i.trashedAt,type:{question:'研究问题',memo:'备忘',tentative_claim:'待验证观点',summary:'汇总'}[i.type],anchors:[],
  })),...data.resources.filter(r=>!trash&&resourceIds.has(r.id)&&(r.visibility==='public'||r.ownerId===owner)).map(r=>({
    ref:{kind:'resource' as const,id:r.id},title:resourceTitle(r),body:r.description,type:resourceMediaLabel(r),anchors:[],
  }))];
}

export function newWorkspaceNote(data:AppData,id:string,date:string,title:string,body:string,journalDate?:string):ObjectRef {
  const owner=data.session.userId;
  if(!owner)throw Error('请先登录研究空间');
  if(journalDate) {
    const existing=data.notes.find(n=>n.ownerId===owner&&n.journalDate===journalDate);
    if(existing?.trashedAt)throw Error('请先恢复这一天的日记。');
    if(existing)return {kind:'note',id:existing.id};
  }
  data.notes.push({id,ownerId:owner,originProjectId:null,type:'independent',title:title.trim(),journalDate,revisions:[{revision:1,
    body,anchorIds:[],createdAt:date,aiAssisted:false}],currentRevision:1,relatedNoteIds:[]});
  return {kind:'note',id};
}
export function saveWorkspaceText(data:AppData,ref:ObjectRef,title:string,body:string,now:string) {
  if(isWorkspaceCardTrashed(data,ref))throw Error('请先从回收站恢复卡片。');
  if(ref.kind==='idea'){
    if(!title.trim())throw Error('请输入卡片标题');
    const idea=data.ideas.find(i=>i.id===ref.id);
    const project=idea && data.projects.find(p=>p.id===idea.projectId&&p.ownerId===data.session.userId);
    if(!idea||!project||project.status==='archived')throw Error('这张研究卡片为只读');
    Object.assign(idea,{title:title.trim(),body});
    return;
  }
  const note=ref.kind==='note'&&data.notes.find(n=>n.id===ref.id&&n.ownerId===data.session.userId);
  if(!note)throw Error('无法编辑这张卡片');
  const last=note.revisions.find(r=>r.revision===note.currentRevision);
  if(note.title===title.trim()&&last?.body===body)return;
  note.title=title.trim();
  note.currentRevision++;
  note.revisions.push({revision:note.currentRevision,body,anchorIds:[...(last?.anchorIds??[])],createdAt:now,aiAssisted:last?.aiAssisted??false});
  const activeIds=new Set(data.projects.filter(p=>p.status==='active'&&p.ownerId===data.session.userId).map(p=>p.id));
  for(const relation of data.relations){
    if(activeIds.has(relation.projectId)&&(sameCard(relation.from,ref)||sameCard(relation.to,ref)))relation.needsReview=true;
  }
  for(const plan of data.researchPlans)if(activeIds.has(plan.projectId))
    for(const section of Object.values(plan.sections))if(section.refs.some(r=>sameCard(r,ref)))section.needsReview=true;
}
export function ownTags(data:AppData) {return (data.cardTags??[]).filter(t=>t.ownerId===data.session.userId);}
export function createTag(data:AppData,id:string,name:string):WorkspaceTag {
  const owner=data.session.userId;
  const label=name.trim();
  if(!owner||!label)throw Error('请输入标签名称');
  const existing=ownTags(data).find(t=>t.name.toLocaleLowerCase()===label.toLocaleLowerCase());
  if(existing)return existing;
  const tag={id,ownerId:owner,name:label,cards:[]};
  (data.cardTags??=[]).push(tag);
  return tag;
}
export function toggleCardTag(data:AppData,tagId:string,ref:ObjectRef) {
  const tag=ownTags(data).find(t=>t.id===tagId);
  if(!tag||!workspaceCards(data).some(card=>sameCard(card.ref,ref)))throw Error('找不到卡片或标签');
  if(tag.cards.some(r=>sameCard(r,ref))){
    tag.cards=tag.cards.filter(r=>!sameCard(r,ref));
    if(tag.values)tag.values=tag.values.filter(cell=>!sameCard(cell.card,ref));
  }
  else tag.cards.push({kind:ref.kind,id:ref.id});
}
const mentionRegex=()=>/@\[([^\]\n]*)\]\((resource|idea|note):([^()\s]+)\)/g;
export const mentionMarkup=(card:WorkspaceCard)=>'@['+noteLinkLabel(card.title,card.body).replace(/\]/g,'］')+']('+cardKey(card.ref)+')';
// Resolve old @-links on read so that historical note bodies are never rewritten.
export function cardMentionRef(match:RegExpMatchArray):ObjectRef {
  return bookRef({kind:match[2] as ObjectRef['kind'],id:match[3]});
}
export function cardMentions(body:string):ObjectRef[]{
  return Array.from(body.matchAll(mentionRegex()),cardMentionRef);
}
export function displayCardBody(body:string) {return body.replace(mentionRegex(),(_match,title)=>'@'+title);}
export function anchorQuote(a:SourceAnchor) {return a.kind==='text'?a.quote:a.kind==='pdf'?a.selection?.quote:undefined;}

export function addTagProperty(data:AppData,tagId:string,id:string,name:string,type:'text'|'select',options:string[]) {
  const tag=ownTags(data).find(t=>t.id===tagId);
  const clean=name.trim(), choices=[...new Set(options.map(item=>item.trim()).filter(Boolean))];
  if(!tag||!clean)throw Error('请输入属性名称');
  if(tag.properties?.some(p=>p.name.toLocaleLowerCase()===clean.toLocaleLowerCase()))throw Error('已有同名属性');
  if(type==='select'&&!choices.length)throw Error('请至少添加一个选项');
  (tag.properties??=[]).push({id,name:clean,type,options:type==='select'?choices:[]});
}
export function setTagValue(data:AppData,tagId:string,ref:ObjectRef,propertyId:string,value:string) {
  const tag=ownTags(data).find(t=>t.id===tagId);
  const property=tag?.properties?.find(p=>p.id===propertyId);
  if(!tag||!property||!tag.cards.some(c=>sameCard(c,ref)))throw Error('卡片已移出这个标签');
  if(property.type==='select'&&value!==''&&!property.options.includes(value))throw Error('所选属性值不可用');
  tag.values=(tag.values??[]).filter(cell=>cell.propertyId!==propertyId||!sameCard(cell.card,ref));
  if(value)tag.values.push({card:{kind:ref.kind,id:ref.id},propertyId,value});
}
