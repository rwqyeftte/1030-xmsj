import type {AppData, MediaType, QueryRecord, Resource} from '../contracts/domain';
import pdfPassages from '../contracts/pdf-passages.json';
import paperRelations from '../contracts/local-paper-relations.json';
import {accessionDate, coursePdf, featuredMaterial} from './featured';
import {sourceFolder} from './catalog-sources';
import {craftBookId, craftCover, craftPages, craftSubjects, craftTitle, isCatalogEntry} from './craft-book';
import {localPaper} from './local-papers';
import {localImage} from './local-images';
import type {LocalPaperIndex} from './local-paper-search';
import {resourceCode,resourceMediaLabel,resourceTitle} from './presentation';
import {verifiedPaperMatch} from './paper-relevance';

export interface SearchEvidence {
  relevance?: 'topic'|'passage';
  reason?:string;
  field: string;
  text: string;
  terms: string[];
  page?: number;
  otherPages?: number[];
  paragraphId?: string;
}
/** Deep link for a match with a source location. Metadata matches lead to the catalogue entry. */
export function searchHitUrl(resource: Resource, evidence?: SearchEvidence) {
  const location = new URLSearchParams();
  if (evidence?.page) {
    location.set('page', String(evidence.page));
    if (localPaper(resource.id)) location.set('view', 'pdf');
  }
  if (evidence?.paragraphId) {
    if (resource.mediaType === 'paper') location.set('view', 'text');
    location.set('paragraphId', evidence.paragraphId);
  }
  if (location.size) return '/resources/' + encodeURIComponent(resource.id) + '/read?' + location;
}

export interface CatalogSearch {
  research?: {intent:string;reviewed:number;topics:number;passages:number;discarded:number};
  results: Resource[];
  evidence: Map<string, SearchEvidence>;
  typeCounts: Partial<Record<MediaType, number>>;
}

const fieldInfo = {
  id: ['资料编号', 12], title: ['题名', 10], subject: ['主题', 7], author: ['作者', 8],
  fulltext: ['正文', 5], description: ['资料说明', 4], visual: ['画面说明', 3],
  source: ['来源', 2], type: ['资料类型', 6], date: ['原始日期', 3],
} as const;
type Field = keyof typeof fieldInfo;
type Entry = {key:Field; text:string; label?:string; page?:number; paragraphId?:string};
type TextContent = Extract<AppData['contents'][number], {kind:'text'}>;
const pages:Record<string,string[]> = pdfPassages;
const localPassages=new Map<string,Map<string,Entry>>();
for(const relation of paperRelations){
  for(const evidence of relation.evidence){
    const paper=localPaper(evidence.paperId);
    if(!paper||!('version' in evidence)||evidence.version!==paper.version
      ||!Number.isInteger(evidence.page)||evidence.page<1||evidence.page>paper.pageCount) continue;
    const passages=localPassages.get(paper.id)??new Map<string,Entry>();
    passages.set(evidence.page+'-'+evidence.quote,{key:'fulltext',label:'原文摘录',text:evidence.quote,page:evidence.page});
    localPassages.set(paper.id,passages);
  }
}
const normalize = (value:string)=>value.trim().toLowerCase();
const alternateTerms=new Map([['照相机','相机'],['相机','照相机'],['保温瓶','热水瓶'],['热水瓶','保温瓶']]);

// Search within each spread, but return one bibliographic record for the whole volume.
function albumEntries(index?: LocalPaperIndex): Entry[] {
  const fields: Entry[] = [
    {key:'title', text:'《'+craftTitle+'》'},
    {key:'source', label:'封面文件', text:craftCover.filename},
    {key:'visual', label:'封面题注', text:craftCover.caption},
    {key:'visual', label:'封面说明', text:craftCover.description},
    {key:'id', label:'封面编号', text:craftCover.id},
  ];
  for (const plate of craftPages) {
    const page=plate.order;
    fields.push(
      {key:'title', label:'画集目录', text:plate.title, page},
      {key:'id', label:'图版编号', text:plate.id, page},
      {key:'subject', label:'图版主题', text:plate.subjects.join('、'), page},
      {key:'author', label:'图案设计者', text:plate.designers.join('、'), page},
      {key:'description', label:'图版说明', text:plate.materialNote, page},
      {key:'source', label:'画集分篇', text:plate.section, page},
    );
    for (const name of [plate.filename, ...plate.aliases]) {
      fields.push({key:'source', label:'原始文件名', text:name, page});
    }
    const item=index?.[plate.id];
    if (item?.version===plate.version && item.pages.length===1 && item.pages[0]) {
      fields.push({key:'fulltext', label:'画集原页文字', text:item.pages[0], page});
    }
  }
  return fields;
}

function entries(resource:Resource, content?:TextContent, index?:LocalPaperIndex): Entry[] {
  const title=resourceTitle(resource);
  const fields:Entry[]=[
    {key:'title',text:title}, {key:'id',text:resourceCode(resource)},
    {key:'type',text:resourceMediaLabel(resource)+'资料'},
    {key:'subject',text:resource.subjects.join('、')},
    {key:'author',text:resource.authors?.join('、')||''},
    {key:'description',text:resource.description}, {key:'source',text:resource.provenance.sourceLabel},
    {key:'date',text:resource.sourceDate||''},
  ];
  if(!resource.isDemo && title!==resource.title) fields.push({key:'title',label:'原题名',text:resource.title});
  const material=featuredMaterial(resource);
  if(material?.source.imageAlt) fields.push({key:'visual',text:material.source.imageAlt});
  const image=resource.catalogOrigin==='local_catalog'&&resource.mediaType==='image'?localImage(resource.id):undefined;
  if(image&&image.version===resource.versionId&&resource.access==='file_available'){
    if(image.caption)fields.push({key:'visual',label:'图版题注',text:image.caption});
    for(const name of [image.filename,...image.aliases]){
      fields.push({key:'source',label:'原始文件名',text:name});
    }
  }
  const paper=resource.catalogOrigin==='local_catalog'?localPaper(resource.id):undefined;
  if(paper&&resource.access==='file_available'&&paper.version===resource.versionId){
    if(paper.designers?.length)fields.push({key:'author',label:'图案设计者',text:paper.designers.join('、')});
    if(paper.id===craftBookId){
      fields.push({key:'source',label:'来源画集',text:[paper.collection,paper.editionTitle,paper.editionSubtitle].join(' · ')});
      fields.push(...albumEntries(index));
    }
    for(const name of [paper.filename,...paper.aliases]){
      fields.push({key:'source',label:'原始文件名',text:name});
    }
    fields.push(...(localPassages.get(resource.id)?.values()??[]));
    const item=index?.[paper.id];
    if(item?.version===paper.version&&item.pages.length===paper.pageCount){
      const recognized=new Set(paper.ocrPages);
      item.pages.forEach((text,i)=>{
        if(text)fields.push({key:'fulltext',label:recognized.has(i+1)?'PDF 原页文字（OCR）':'PDF 原页文字',text,page:i+1});
      });
    }
  }

  if(content && content.id===resource.contentId && content.resourceId===resource.id
      && content.versionId===resource.versionId
      && (resource.access==='file_available'||resource.access==='demo_readable')) {
    const label=resource.mediaType==='paper'?'论文正文':resource.isDemo?'练习材料':'正文';
    for(const p of content.paragraphs){
      const page='page' in p && typeof p.page==='number'?p.page:undefined;
      fields.push({key:'fulltext',label,text:p.text,page,paragraphId:p.id});
    }
  }
  if(resource.mediaType==='book' && coursePdf(resource)){
    (pages[resource.id]||[]).forEach((text,i)=>fields.push({key:'fulltext',label:'图书原页摘录',text,page:i+1}));
  }
  return fields.filter(f=>f.text);
}

// Older saved AI searches may have no persisted interpretation.
function descriptionTerms(resources:Resource[], description:string):string[] {
  const subjects=new Set(resources.flatMap(r=>r.subjects.map(normalize)));
  const matched=[...subjects].filter(s=>s.length>1&&description.includes(s));
  return matched.filter(s=>!matched.some(other=>other!==s&&other.includes(s)));
}

function excerpt(text:string, terms:string[]) {
  const lower=text.toLowerCase(), first=Math.min(...terms.map(term=>lower.indexOf(term)));
  const start=Math.max(0,first-36);
  const end=Math.min(text.length,Math.max(start+124,first+Math.max(...terms.map(term=>term.length))));
  return (start?'…':'')+text.slice(start,end)+(end<text.length?'…':'');
}

function matchResource(fields:Entry[], terms:string[], modelPlan:boolean, rules:QueryRecord['rules'], album:boolean, paper?:ReturnType<typeof verifiedPaperMatch>) {
  // undefined = a regular search. null = no verified match in the model review.
  if(paper!==undefined && !rules.length) return paper;
  if(paper!==undefined) terms=[];
  const rows=fields.map(entry=>({entry,lower:entry.text.toLowerCase(),words:new Set<string>()}));
  const found=new Set<string>();
  for(const row of rows){
    for(const term of terms){
      if(row.lower.includes(term)){row.words.add(term); found.add(term);}
    }
  }
  // Model keywords are already alternatives. Local synonyms only fill a missing complete query term.
  const aliases=new Set<string>();
  if(!modelPlan){
    for(const term of terms){
      const alias=alternateTerms.get(term);
      if(!alias||found.has(term)) continue;
      for(const row of rows){
        if(row.lower.includes(alias)){row.words.add(alias); found.add(term); aliases.add(alias);}
      }
    }
  }
  let hit:boolean|null=paper!==undefined ? !!paper : terms.length ? (modelPlan?found.size>0:found.size===terms.length) : null;
  for(const rule of rules){
    const value=normalize(rule.value);
    const matching=rows.filter(row=>row.entry.key===rule.field && value && row.lower.includes(value));
    const matches=matching.length>0;
    if(rule.operator!=='NOT') matching.forEach(row=>row.words.add(value));
    if(hit===null) hit=rule.operator==='NOT'?!matches:matches;
    else if(rule.operator==='OR') hit=hit||matches;
    else hit=hit&&(rule.operator==='NOT'?!matches:matches);
  }
  if(hit===false) return null;
  if(paper) return paper;

  let score=0, best=0, evidence:SearchEvidence|undefined;
  const matchedPages=new Set<number>();
  for(const {entry,lower,words} of rows){
    if(!words.size) continue;
    const rank=fieldInfo[entry.key][1]+(words.has(lower)?3:0);
    score=Math.max(score,rank);
    // Prefer a readable passage when it explains the same query as the title.
    const viaAlias=[...words].some(w=>aliases.has(w));
    let detail=words.size*30+(viaAlias?25:0)+(entry.key==='fulltext'?18:entry.key==='description'?14:rank);
    if(album){
      if(entry.page) matchedPages.add(entry.page);
      if(!entry.page && (entry.key==='title'||entry.key==='source'))detail+=22;
      if(entry.page && (entry.key==='author'||entry.key==='title'))detail+=11;
      // A search for a section should open its first spread, even when the contents page names it.
      if(entry.page && entry.key==='source' && lower===craftPages[entry.page-1].section && words.has(lower))detail+=21;
    }
    if(detail<=best) continue;
    best=detail;
    const text=excerpt(entry.text,[...words]);
    const visibleWords=[...words].filter(w=>text.toLowerCase().includes(w));
    const field=(entry.label||fieldInfo[entry.key][0])+(visibleWords.some(w=>aliases.has(w))?'（同义词）':'');
    evidence={field,text,terms:visibleWords,page:entry.page,paragraphId:entry.paragraphId};
  }
  if(evidence?.page && matchedPages.size>1){
    matchedPages.delete(evidence.page);
    evidence.otherPages=[...matchedPages];
  }
  return {score:score+found.size,aliasCount:aliases.size,evidence};
}

export function searchCatalog(data:AppData, params:URLSearchParams, index?:LocalPaperIndex):CatalogSearch {
  const results:Resource[]=[], evidence=new Map<string,SearchEvidence>(), typeCounts:CatalogSearch['typeCounts']={};
  const catalog:CatalogSearch={results,evidence,typeCounts};
  const resources=data.resources.filter(r=>r.visibility==='public'&&isCatalogEntry(r));
  const query=data.savedQueries.find(x=>x.id===params.get('queryId'));
  if(params.get('queryId')&&!query) return catalog;
  const q=normalize(params.get('q')??query?.q??'');
  const ai=(params.get('mode')||query?.mode)==='ai';
  const plan=ai && query && normalize(query.q)===q ? query.interpretation : undefined;
  // Saved searches may still use the original record ID. Show its catalogue number in hits.
  const legacy=q&&!plan&&resources.find(r=>r.isDemo&&normalize(r.id)===q);
  const lookup=legacy?normalize(resourceCode(legacy)):q;
  const inferred=ai&&!plan?descriptionTerms(resources,lookup):[];
  const terms=[...new Set((plan?.keywords??(inferred.length?inferred:lookup.split(/\s+/))).map(normalize).filter(Boolean))];
  const types=(params.get('types')||'').split(',').filter(Boolean);
  const review=plan?.review;
  const judgments=new Map(review?.matches.map((match,position)=>[match.resourceId,{match,position}]));
  if(review && (!types.length||types.includes('paper'))) {
    catalog.research={intent:review.intent,reviewed:review.reviewed,topics:0,passages:0,discarded:review.discarded||0};
  }
  const subjects=(params.get('subjects')||'').split(',').filter(Boolean);
  const topicId=params.get('topicId'), topic=data.topics.find(t=>t.id===topicId);
  const access=params.get('access'), source=params.get('source'), date=params.get('date');
  const contents=new Map(data.contents.filter((c):c is TextContent=>c.kind==='text').map(c=>[c.id,c]));
  const ranking=new Map<string,{score:number;aliasCount:number}>();
  for(const r of resources){
    if(topicId&&!topic?.resourceIds.includes(r.id)) continue;
    if(access&&r.access!==access) continue;
    if(source==='craft_folder'||source==='paper_folder'||source==='image_folder'){
      if(sourceFolder(r)!==source)continue;
    } else if(source&&r.catalogOrigin!==source)continue;
    if((date==='known'&&!r.sourceDate)||(date==='unknown'&&r.sourceDate)) continue;
    const album=r.id===craftBookId;
    if(subjects.length&&!subjects.some(s=>r.subjects.includes(s)||album&&craftSubjects.includes(s))) continue;
    if(plan?.types.length&&!plan.types.includes(r.mediaType)) continue;
    const reviewed=review && r.mediaType==='paper';
    const decision=judgments.get(r.id);
    if(reviewed&&!decision&&!query?.rules.length)continue;
    const fields=terms.length||query?.rules.length||decision?entries(r,r.contentId?contents.get(r.contentId):undefined,index):[];
    const paper=reviewed ? (decision?verifiedPaperMatch(r,fields,decision.match,decision.position):null) : undefined;
    if(catalog.research&&decision&&paper===null)catalog.research.discarded++;
    const match=matchResource(fields,terms,!!plan,query?.rules||[],album,paper);
    if(!match) continue;
    typeCounts[r.mediaType]=(typeCounts[r.mediaType]??0)+1;
    if(types.length&&!types.includes(r.mediaType)) continue;
    results.push(r);
    if(catalog.research && match.evidence?.relevance) {
      if(match.evidence.relevance==='topic') catalog.research.topics++;
      else catalog.research.passages++;
    }
    ranking.set(r.id,match);
    if(match.evidence) evidence.set(r.id,match.evidence);
    else if(album && subjects.length){
      const plate=craftPages.find(row=>subjects.some(s=>row.subjects.includes(s)));
      if(plate)evidence.set(r.id,{field:'画集目录',text:plate.section+' · '+plate.title,terms:subjects,page:plate.order});
    }
  }
  switch(params.get('sort')){
    case 'catalog': break;
    case 'title': results.sort((a,b)=>resourceTitle(a).localeCompare(resourceTitle(b),'zh-CN')); break;
    case 'date': results.sort((a,b)=>(b.sourceDate||'').localeCompare(a.sourceDate||'')); break;
    case 'new': results.sort((a,b)=>Date.parse(accessionDate(b))-Date.parse(accessionDate(a))); break;
    default: results.sort((a,b)=>{
      const left=ranking.get(a.id)!,right=ranking.get(b.id)!;
      return Number(a.isDemo)-Number(b.isDemo)||left.aliasCount-right.aliasCount||right.score-left.score||
        Number(b.catalogOrigin==='local_catalog')-Number(a.catalogOrigin==='local_catalog');
    });
  }
  return catalog;
}

export function publicResults(data:AppData, params:URLSearchParams):Resource[] {
  return searchCatalog(data,params).results;
}
