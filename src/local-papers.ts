import records from '../contracts/local-paper-catalog.json';
import type {AppData, Resource} from '../contracts/domain';

export interface LocalPaper {
  id:string;
  title:string;
  authors:string[];
  subjects?:string[];
  documentType:'paper'|'book'|'chapter'|'article';
  filename:string;
  aliases:string[];
  pageCount:number;
  ocrPages?:number[];
  version:string;
  date?:string;
  pdfCache?:string;
  pdfVersion?:string;
  coverVersion?:string;
}

export const localPaperTypes = {paper:'论文', book:'图书', chapter:'书籍章节', article:'文章'};
const catalog = new Map((records as LocalPaper[]).map(paper=>[paper.id,paper]));

export function localPaper(id:string) {
  return catalog.get(id);
}

export function localPaperFor(resource:Resource) {
  if(resource.catalogOrigin!=='local_catalog'||resource.visibility!=='public'||resource.access!=='file_available')return;
  const paper=localPaper(resource.id);
  if(paper?.version===resource.versionId)return paper;
}

export function localPaperCover(paper:LocalPaper) {
  return paper.coverVersion?'/api/local-papers/'+encodeURIComponent(paper.id)+'-cover.jpg':undefined;
}

export function localPdfPath(id:string) {
  return '/api/local-papers/'+encodeURIComponent(id)+'.pdf';
}

export function localPaperResource(paper:LocalPaper):Resource {
  const label=localPaperTypes[paper.documentType];
  return {
    id:paper.id, versionId:paper.version, title:paper.title,
    mediaType:paper.documentType==='chapter'?'book':paper.documentType, catalogOrigin:'local_catalog',
    visibility:'public', ownerId:null, isDemo:false, access:'file_available',
    authors:paper.authors.length?paper.authors:null, sourceDate:paper.date??null,
    sourceDateType:paper.date?'publication':null, dateNote:'', description:'',
    subjects:paper.subjects??[], provenance:{kind:'user_input',sourceLabel:'本地文献 · '+label,sourceUrl:localPdfPath(paper.id)},
    availabilityNote:'可按原文件页序阅读，共 '+paper.pageCount+' 页。', rightsStatus:'unverified',
    contentId:null, createdAt:'2026-12-06T00:00:00.000Z',
  };
}

export function withLocalPapers(data:AppData):AppData {
  // Refresh only managed paper records. Images and user collections share this store.
  const preserved=data.resources.filter(r=>!(r.catalogOrigin==='local_catalog' && r.visibility==='public' && /^LP-[0-9a-f]{12}$/.test(r.id)));
  if(import.meta.env?.MODE==='pages' || (typeof location!=='undefined' && !['127.0.0.1','localhost','[::1]'].includes(location.hostname))) {
    return preserved.length===data.resources.length?data:{...data,resources:preserved};
  }
  const reserved=new Set(preserved.map(r=>r.id));
  return {...data,resources:[...preserved,...Array.from(catalog.values()).filter(p=>!reserved.has(p.id)).map(localPaperResource)]};
}
