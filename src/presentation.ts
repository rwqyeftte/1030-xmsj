import {resourceCode} from './resource-code';
import {localPaper,localPaperTypes} from './local-papers';
import type { AppData, MediaType, Project, Relation, Resource, ObjectRef } from '../contracts/domain';

export const mediaLabels: Record<MediaType,string> = {book:'图书',paper:'论文',article:'文章',image:'图片',video:'视频'};

export const projectRelationLabels:Record<Relation['type'],string>={
  same_source:'同一来源',compare:'比较',supports:'支持',contradicts:'反驳',background:'背景',hypothesis:'待验证联系',summary_source:'汇总来源',
};

export function resourceMediaLabel(resource:Resource) {
  const paper=resource.catalogOrigin==='local_catalog'?localPaper(resource.id):undefined;
  return paper?localPaperTypes[paper.documentType]:mediaLabels[resource.mediaType];
}

// Navigation needs a clickable label even when the note itself has no heading.
export function noteLinkLabel(title:string,preview='') {
  if(title.trim())return title;
  const text=Array.from(preview.trim().replace(/\s+/g,' '));
  return text.length>32?text.slice(0,32).join('')+'…':text.join('')||'无标题笔记';
}

export {resourceCode};

export function citationCode(data:AppData,ref:ObjectRef) {
  if(ref.kind!=='resource') return ref.id.replace(/^(note|idea)-demo-/, '$1-');
  const resource=data.resources.find(item=>item.id===ref.id);
  return resource?resourceCode(resource):'—';
}

export function resourceTitle(resource: Pick<Resource, 'id' | 'title'>): string {
  return resource.title;
}

export function boardResourceTitle(resource: Pick<Resource, 'id' | 'title'>): string {
  if(resource.id==='DEMO-TEXT' && resource.title==='保温瓶研究准备｜文本笔记')return '保温瓶研究准备';
  if(resource.id==='DEMO-IMAGE' && resource.title==='保温瓶版面｜图片笔记')return '保温瓶版面示意图';
  return resourceTitle(resource);
}

export function projectTitle(project: Pick<Project, 'id' | 'title'>): string {
  return project.title;
}

export function resourceDateLabel(resource: Resource): string {
  const label = resource.sourceDateType === 'publication' ? '出版日期'
    : resource.sourceDateType === 'object' ? '对象年代'
    : resource.sourceDateType === 'recording' ? '录制日期' : '原始日期';
  return `${label}：${resource.sourceDate || '未详'}`;
}
