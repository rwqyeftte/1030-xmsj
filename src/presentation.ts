import {localPaper,localPaperTypes} from './local-papers';
import type { MediaType, Project, Relation, Resource } from '../contracts/domain';

export const mediaLabels: Record<MediaType,string> = {book:'图书',paper:'论文',article:'文章',image:'图片',video:'视频'};

export const projectRelationLabels:Record<Relation['type'],string>={
  same_source:'同一来源',compare:'比较',supports:'支持',contradicts:'反驳',background:'背景',hypothesis:'待验证联系',summary_source:'汇总来源',
};

export function resourceMediaLabel(resource:Resource) {
  const paper=resource.catalogOrigin==='local_catalog'?localPaper(resource.id):undefined;
  return paper?.collection?'图册分件':paper?localPaperTypes[paper.documentType]:mediaLabels[resource.mediaType];
}

// Navigation needs a clickable label even when the note itself has no heading.
export function noteLinkLabel(title:string,preview='') {
  if(title.trim())return title;
  const text=Array.from(preview.trim().replace(/\s+/g,' '));
  return text.length>32?text.slice(0,32).join('')+'…':text.join('')||'无标题笔记';
}

// Figma's revised display names; source records and stable references stay intact.
// Exact source-name checks keep user edits and imports authoritative.
const resourceNames: Record<string, [string, string, string?]> = {
  'DEMO-TEXT': ['保温瓶研究准备｜合成阅读测试文本', '保温瓶研究准备｜文本笔记', '保温瓶研究准备'],
  'DEMO-IMAGE': ['保温瓶版面｜合成选区测试图', '保温瓶版面｜图片笔记', '保温瓶版面示意图'],
  'DEMO-VIDEO': ['资料观察过程｜合成时间轴', '资料观察过程｜视频笔记', '资料观察过程'],
  'DEMO-RESTRICTED': ['受限资料｜权限演示记录', '受限资料｜权限限制'],
  'PRIVATE-DEMO': ['私人上传｜隐私隔离测试记录', '私人上传｜测试'],
};

export function resourceTitle(resource: Pick<Resource, 'id' | 'title'>): string {
  const names = resourceNames[resource.id];
  return names && resource.title === names[0] ? names[1] : resource.title;
}

export function boardResourceTitle(resource: Pick<Resource, 'id' | 'title'>): string {
  const names = resourceNames[resource.id];
  return names && names[2] && resource.title === names[0] ? names[2] : resourceTitle(resource);
}

export function projectTitle(project: Pick<Project, 'id' | 'title'>): string {
  return project.id === 'project-demo-01' && project.title === '日用品广告研究（演示项目）'
    ? '日用品广告研究' : project.title;
}

export function resourceDateLabel(resource: Resource): string {
  const label = resource.sourceDateType === 'publication' ? '出版日期'
    : resource.sourceDateType === 'object' ? '对象年代'
    : resource.sourceDateType === 'recording' ? '录制日期' : '原始日期';
  return `${label}：${resource.sourceDate || '未详'}`;
}
