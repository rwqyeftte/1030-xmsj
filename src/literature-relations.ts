import localComparisons from '../contracts/local-paper-relations.json';
import catalogComparisons from '../contracts/catalog-evidence-relations.json';
import {coursePdf, featuredMaterial} from './featured';
import {craftBookId, craftBookPath, craftCover, craftCoverThumb, craftPageForId, craftPagePreviewUrl, isCatalogEntry} from './craft-book';
import {localImageMedia} from './local-images';
import {localPaperCover, localPaperFor} from './local-papers';
import type {ContextEvidence} from './context-network';
import type {DemoContent, Resource} from '../contracts/domain';

type TextContent = Extract<DemoContent, {kind: 'text'}>;

interface Quotation {
  paperId: string;
  paragraphId: string;
  quote: string;
  highlights: string[];
}

export interface LiteratureEvidence extends ContextEvidence {
  paragraphId?: string;
  highlights: string[];
  href: string;
}

interface Comparison {
  id: string;
  category: string;
  label: string;
  summary: string;
  explanation: string;
}

export interface LiteratureReading extends Comparison {
  evidence: [LiteratureEvidence, LiteratureEvidence];
}

export interface LiteratureEdge extends LiteratureReading {
  group?: string;
  direction?: 'cites';
  from: string;
  to: string;
  alternatives?: LiteratureReading[];
}

export interface LiteratureGraph {
  nodes: Resource[];
  edges: LiteratureEdge[];
}

const comparisons: (Comparison & {evidence: [Quotation, Quotation]})[] = [
  {
    id: 'object', category: '共同对象', label: '包装设计',
    summary: '朱和平梳理包装设计的历史价值，薛艳敏、武优考察老字号如何借包装叙事。',
    explanation: '朱和平从历史演变讨论包装设计的价值，薛艳敏、武优把研究范围聚焦到老字号包装如何叙事。',
    evidence: [
      {
        paperId: 'A01', paragraphId: 'A01-p2-intro',
        quote: '在历史反思的基础上，对包装设计的价值问题展开讨论与研究',
        highlights: ['历史反思', '包装设计的价值问题']
      },
      {
        paperId: 'A02', paragraphId: 'A02-p1-abstract',
        quote: '研究叙事学在老字号包装设计上的创新应用。',
        highlights: ['叙事学', '老字号包装设计']
      }
    ]
  },
  {
    id: 'method', category: '方法相近', label: '归纳设计特征',
    summary: '两篇都从案例中归纳设计特征，一篇看包装叙事，一篇看虚拟展馆交互。',
    explanation: '两篇都从已有设计中归纳特征。一篇提炼老字号包装的叙事共性，另一篇归纳虚拟博物馆的交互设计原则。',
    evidence: [
      {
        paperId: 'A02', paragraphId: 'A02-p2-features',
        quote: '本文对现有的案例进行分析提炼，总结得出包装叙事性设计蕴含的共性',
        highlights: ['分析提炼', '共性']
      },
      {
        paperId: 'A03', paragraphId: 'A03-p1-abstract',
        quote: '归纳分析国内外的虚拟博物馆展示中交互设计的特征与原则',
        highlights: ['归纳分析', '特征与原则']
      }
    ]
  },
  {
    id: 'theme', category: '主题交集', label: '人机交互',
    summary: '吕屏等研究观众如何与虚拟展馆交互，徐江把人机交互列为设计研究主题。',
    explanation: '吕屏等具体研究参观者怎样与虚拟展馆互动。徐江从学科层面把人机交互列为设计研究的八个主题之一。',
    evidence: [
      {
        paperId: 'A03', paragraphId: 'A03-p1-abstract',
        quote: '针对虚拟现实技术的特点，探讨沉浸式虚拟博物馆在展示过程中的交互设计。',
        highlights: ['沉浸式虚拟博物馆', '交互设计']
      },
      {
        paperId: 'A04', paragraphId: 'A04-p2-structure',
        quote: '将设计研究主要主题划分为“设计认知”“设计历史”“设计艺术理论”“设计教育”“设计工程”“人机交互”“人机工程”和“设计管理”8 类',
        highlights: ['人机交互']
      }
    ]
  }
];

function resolveEvidence(source: Quotation, texts: Map<string, TextContent>): LiteratureEvidence | undefined {
  const paragraph = texts.get(source.paperId)?.paragraphs.find(item => item.id === source.paragraphId);
  if (!paragraph || !paragraph.text.includes(source.quote)) return;
  if (!('page' in paragraph) || typeof paragraph.page !== 'number' || !Number.isSafeInteger(paragraph.page) || paragraph.page < 1) return;
  if (!('heading' in paragraph) || typeof paragraph.heading !== 'string') return;
  const query = new URLSearchParams({view: 'text', paragraphId: paragraph.id});
  return {...source, page: paragraph.page, heading: paragraph.heading, href: '/resources/' + source.paperId + '/read?' + query};
}

interface SourceExcerpt {
  kind?: string;
  catalogNote?: boolean;
  heading?: string;
  paperId: string;
  paragraphId?: string;
  version?: string;
  page?: number;
  quote: string;
  highlights: string[];
}

interface LocalComparison extends Comparison {
  group: string;
  direction?: string;
  evidence: SourceExcerpt[];
}

function isBookSource(source: SourceExcerpt) {
  return source.paperId === craftCover.id || !!craftPageForId(source.paperId);
}

const pageComparisons: LocalComparison[] = [];
const importedComparisons: LocalComparison[] = [...localComparisons];
for (const item of catalogComparisons) {
  if (item.evidence.every(isBookSource)) pageComparisons.push(item);
  else importedComparisons.push(item);
}

export function bookReadingsUrl(items: readonly {id:string}[], requested: string | null) {
  if (!items.some(item=>item.id===craftBookId)) return;
  const legacy = pageComparisons.find(item=>item.id===requested);
  if (!legacy && items.length !== 1) return;
  const params = new URLSearchParams({tab:'related'});
  if (legacy) params.set('bookRelation',legacy.id);
  return craftBookPath+'?'+params;
}

function hasQuote(source: SourceExcerpt) {
  return !!source.quote.trim() && source.highlights.every(word=>source.quote.includes(word));
}

// The evidence contract identifies the original print file. Keep its version check
// even though all page links and graph endpoints now refer to a single edition.
function locateBookExcerpt(source: SourceExcerpt): LiteratureEvidence | undefined {
  if (!hasQuote(source)) return;
  const entry = {paperId:craftBookId, quote:source.quote, highlights:source.highlights,
    catalogNote:source.kind === 'record' || source.catalogNote};
  if (source.paperId === craftCover.id) {
    if (source.version !== craftCover.version || source.kind !== 'image') return;
    return {...entry, heading:source.heading || '封面', pageTitle:'画集封面',
      href:'/resources/'+craftCover.id+'/read', linkLabel:'查看原图',
      image:{src:craftCoverThumb,alt:craftCover.title}};
  }
  const plate = craftPageForId(source.paperId);
  if (!plate || plate.version !== source.version || source.page !== 1 ||
      (source.kind !== 'record' && source.kind !== 'pdf')) return;
  const page = plate.order;
  const preview = craftPagePreviewUrl(page);
  return {...entry, page, pageTitle:plate.title, paragraphId:'pdf-page-'+page,
    heading:source.heading || '画集原页', linkLabel:'查看原页',
    image:source.kind === 'record' && preview ? {src:preview,alt:plate.title} : undefined,
    href:craftBookPath+'/read?view=pdf&page='+page};
}

export function bookPageReadings(book: Resource): LiteratureReading[] {
  if (book.id !== craftBookId || !localPaperFor(book)) return [];
  const readings: LiteratureReading[] = [];
  for (const {id,category,label,summary,explanation,evidence} of pageComparisons) {
    if (evidence.length!==2) continue;
    const left = locateBookExcerpt(evidence[0]);
    const right = locateBookExcerpt(evidence[1]);
    if (left && right) readings.push({id,category,label,summary,explanation,evidence:[left,right]});
  }
  return readings;
}

function locateExcerpt(source: SourceExcerpt, resources: Map<string, Resource>, texts: Map<string, TextContent>): LiteratureEvidence | undefined {
  if (isBookSource(source)) return resources.has(craftBookId) ? locateBookExcerpt(source) : undefined;
  if (!hasQuote(source)) return;
  const resource = resources.get(source.paperId);
  if (!resource) return;
  if (source.version && resource.versionId !== source.version) return;
  if (source.paragraphId) return resolveEvidence({...source, paragraphId:source.paragraphId}, texts);
  if (!source.version) return;

  const read = '/resources/' + encodeURIComponent(resource.id) + '/read';
  const entry = {paperId:resource.id, quote:source.quote, highlights:source.highlights, catalogNote:source.kind==='record' || source.catalogNote};
  if (resource.mediaType === 'image') {
    if (source.kind !== 'image' && source.kind !== 'record') return;
    const media = localImageMedia(resource) || featuredMaterial(resource);
    if (!media || media.mediaType !== 'image') return;
    return {...entry, heading:source.heading || '图像题注', href:read, linkLabel:'查看原图',
      image:{src:media.image, alt:media.source.imageAlt || resource.title}};
  }

  if (source.kind && source.kind !== 'pdf' && source.kind !== 'record') return;
  const pdf = coursePdf(resource);
  if (!pdf) return;
  const page = source.page;
  if (source.kind === 'record' && page === undefined) {
    return {...entry, heading:source.heading || '馆藏编目', href:read+'?view=pdf', linkLabel:'打开原件'};
  }
  if (typeof page !== 'number' || !Number.isSafeInteger(page) || page < 1 || page > pdf.source.pageCount!) return;
  const plate = source.kind === 'record' && page === 1 ? localPaperFor(resource) : undefined;
  const cover = plate && localPaperCover(plate);
  return {...entry, paragraphId:'pdf-page-'+page, page, heading:source.heading || 'PDF 原文',
    image:cover ? {src:cover,alt:resource.title+' · PDF 第 1 页'} : undefined,
    href:read+'?view=pdf&page='+page, linkLabel:source.kind ? '查看原页' : undefined};
}

export function buildLiteratureGraph(resources: readonly Resource[], contents: readonly DemoContent[]): LiteratureGraph {
  const nodes: Resource[] = [];
  const texts = new Map<string, TextContent>();
  for (const id of ['A01', 'A02', 'A03', 'A04']) {
    const paper = resources.find(item => item.id === id);
    if (!paper || paper.mediaType !== 'paper' || paper.visibility !== 'public' || paper.isDemo ||
        paper.access !== 'file_available' || paper.provenance.kind !== 'course_catalog') continue;
    const content = contents.find((c): c is TextContent => c.kind === 'text' && c.resourceId === id &&
      c.id === paper.contentId && c.versionId === paper.versionId);
    if (!content?.paragraphs.length) continue;
    nodes.push(paper);
    texts.set(id, content);
  }
  const edges: LiteratureEdge[] = [];
  for (const comparison of comparisons) {
    const left = resolveEvidence(comparison.evidence[0], texts);
    const right = resolveEvidence(comparison.evidence[1], texts);
    if (left && right) edges.push({...comparison, group: '课程论文', from: left.paperId, to: right.paperId, evidence: [left, right]});
  }
  const eligible = new Map(nodes.map(node => [node.id, node]));
  for (const resource of resources) {
    if (!isCatalogEntry(resource) || eligible.has(resource.id) || resource.isDemo ||
        resource.visibility !== 'public' || resource.access !== 'file_available') continue;
    if (localPaperFor(resource) || localImageMedia(resource)) {
      nodes.push(resource);
      eligible.set(resource.id, resource);
    } else if (resource.catalogOrigin === 'center_preview' && resource.provenance.kind === 'course_catalog' &&
        featuredMaterial(resource)?.mediaType === resource.mediaType) {
      // Include other course media in the topic directory when a verified pair actually uses them.
      eligible.set(resource.id, resource);
    }
  }
  const included = new Set(nodes.map(node => node.id));
  const bookEdges = new Map<string,LiteratureEdge>();
  for (const {id, group, category, label, summary, explanation, direction, evidence} of importedComparisons) {
    if (evidence.length !== 2) continue;
    const left = locateExcerpt(evidence[0], eligible, texts);
    const right = locateExcerpt(evidence[1], eligible, texts);
    if (!left || !right || left.paperId === right.paperId) continue;
    for (const endpoint of [left, right]) {
      if (!included.has(endpoint.paperId)) {
        nodes.push(eligible.get(endpoint.paperId)!);
        included.add(endpoint.paperId);
      }
    }
    const edge: LiteratureEdge = {id, group, category, label, summary, explanation,
      direction: direction === 'cites' ? 'cites' : undefined, from:left.paperId, to:right.paperId, evidence:[left,right]};
    if (edge.from === craftBookId || edge.to === craftBookId) {
      const other = edge.from === craftBookId ? edge.to : edge.from;
      const key = group + '/' + other;
      const existing = bookEdges.get(key);
      if (existing) {
        (existing.alternatives ??= []).push(edge);
        continue;
      }
      bookEdges.set(key,edge);
    }
    edges.push(edge);
  }
  return {nodes, edges};
}
