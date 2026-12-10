import craftRecords from '../contracts/craft-paper-catalog.json';
import records from '../contracts/local-paper-catalog.json';
import type {AppData, Resource} from '../contracts/domain';
import {catalogAvailable,paperFiles,craftPaperFiles,craftReadingCopies} from './catalog-hosting';

export interface LocalPaper {
  id:string;
  title:string;
  authors:string[];
  subjects?:string[];
  documentType:'paper'|'book'|'chapter'|'article';
  collection?:string;
  editionTitle?:string;
  editionSubtitle?:string;
  designers?:string[];
  section?:string;
  order?:number;
  materialNote?:string;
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
const editions:LocalPaper[]=[...(records as LocalPaper[]),...(craftRecords as LocalPaper[])];
const catalog = new Map(editions.map(paper=>[paper.id,paper]));

export function localPaper(id:string) {
  return catalog.get(id);
}

export function localPaperFor(resource:Resource) {
  if(resource.catalogOrigin!=='local_catalog'||resource.visibility!=='public'||resource.access!=='file_available')return;
  const paper=localPaper(resource.id);
  if(paper?.version===resource.versionId)return paper;
}

export function localPaperCover(paper:LocalPaper) {
  return paper.coverVersion?(paper.collection?craftPaperFiles:paperFiles)+encodeURIComponent(paper.id)+'-cover.jpg':undefined;
}

export function localPdfPath(id:string) {
  return (localPaper(id)?.collection?craftPaperFiles:paperFiles)+encodeURIComponent(id)+'.pdf';
}

// The reader keeps a same-origin PDF for selections. The print master is a separate release asset.
export function craftOriginalPdfUrl(paper:LocalPaper) {
  if (!craftReadingCopies || !paper.collection) return;
  return 'https://github.com/rwqyeftte/1030-xmsj/releases/download/craft-originals-2026-12/'+encodeURIComponent(paper.id)+'.pdf';
}

export function localPaperResource(paper:LocalPaper):Resource {
  const label=localPaperTypes[paper.documentType];
  return {
    id:paper.id, versionId:paper.version, title:paper.title,
    mediaType:paper.documentType==='chapter'?'book':paper.documentType, catalogOrigin:'local_catalog',
    visibility:'public', ownerId:null, isDemo:false, access:'file_available',
    authors:paper.authors.length?paper.authors:null, sourceDate:paper.date??null,
    sourceDateType:paper.date?'publication':null, dateNote:paper.collection?'画集编制年。':'', description:paper.materialNote??'',
    subjects:paper.subjects??[], provenance:{kind:'user_input',sourceLabel:paper.collection?[paper.collection,paper.section,paper.filename].filter(Boolean).join(' / '):'论文文件夹 · '+label,sourceUrl:craftOriginalPdfUrl(paper)??localPdfPath(paper.id)},
    availabilityNote:'可按原文件页序阅读，共 '+paper.pageCount+' 页。', rightsStatus:'unverified',
    contentId:null, createdAt:paper.collection?'2026-12-10T00:00:00.000Z':'2026-12-06T00:00:00.000Z',
  };
}

export function withLocalPapers(data:AppData):AppData {
  // Refresh only managed paper records. Images and user collections share this store.
  const preserved=data.resources.filter(r=>!(r.catalogOrigin==='local_catalog' && r.visibility==='public' && /^LP-[0-9a-f]{12}$/.test(r.id)));
  if(!catalogAvailable()) {
    return preserved.length===data.resources.length?data:{...data,resources:preserved};
  }
  const reserved=new Set(preserved.map(r=>r.id));
  return {...data,resources:[...preserved,...Array.from(catalog.values()).filter(p=>!reserved.has(p.id)).map(localPaperResource)]};
}
