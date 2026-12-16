import {craftBookId, craftBookVersion, craftBookTitle, craftTitle, craftSubtitle, craftCover, craftCoverThumb, craftPages} from './craft-book';
import records from '../contracts/local-paper-catalog.json';
import type {AppData, Resource} from '../contracts/domain';
import {catalogAvailable,paperFiles,craftPaperFiles} from './catalog-hosting';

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
const album: LocalPaper = {
  id: craftBookId, version: craftBookVersion, title: craftBookTitle, documentType: 'book',
  editionTitle: craftTitle, editionSubtitle: craftSubtitle, collection: craftCover.collection,
  date: craftCover.date, authors: craftCover.authors, pageCount: craftPages.length,
  filename: craftTitle + '.pdf', aliases: [], coverVersion: craftCover.thumbVersion,
  subjects: ['地毯图案设计', '上海地毯研究所', '考察写生', '设计师聚会'],
  materialNote: '按青龙、白虎、朱雀、玄武四篇编排，收录上海地毯研究所的史料、考察写生、设计原稿与设计师重聚照片。',
};
const editions:LocalPaper[]=[...(records as LocalPaper[]),album];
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
  if (paper.id === craftBookId) return craftCoverThumb;
  return paper.coverVersion?paperFiles+encodeURIComponent(paper.id)+'-cover.jpg':undefined;
}

export function localPdfPath(id:string) {
  return (localPaper(id)?.collection?craftPaperFiles:paperFiles)+encodeURIComponent(id)+'.pdf';
}

export function localPaperResource(paper:LocalPaper):Resource {
  const label=localPaperTypes[paper.documentType];
  return {
    id:paper.id, versionId:paper.version, title:paper.title,
    mediaType:paper.documentType==='chapter'?'book':paper.documentType, catalogOrigin:'local_catalog',
    visibility:'public', ownerId:null, isDemo:false, access:'file_available',
    authors:paper.authors.length?paper.authors:null, sourceDate:paper.date??null,
    sourceDateType:paper.date?'publication':null, dateNote:paper.collection?'画集编制年。':'', description:paper.materialNote??'',
    subjects:paper.subjects??[], provenance:{kind:'user_input',sourceLabel:paper.collection?paper.title:'论文文件夹 · '+label,sourceUrl:localPdfPath(paper.id)},
    availabilityNote:paper.collection?'全书共 '+paper.pageCount+' 页，按原画集顺序编排。':'可按原文件页序阅读，共 '+paper.pageCount+' 页。', rightsStatus:'unverified',
    contentId:null, createdAt:paper.collection?'2026-12-10T00:00:00.000Z':'2026-12-06T00:00:00.000Z',
  };
}

export function withLocalPapers(data:AppData):AppData {
  // Refresh only managed paper records. Images and user collections share this store.
  const preserved=data.resources.filter(r=>!(r.catalogOrigin==='local_catalog' && r.visibility==='public' && (r.id===craftBookId||/^LP-[0-9a-f]{12}$/.test(r.id))));
  if(!catalogAvailable()) {
    return preserved.length===data.resources.length?data:{...data,resources:preserved};
  }
  const reserved=new Set(preserved.map(r=>r.id));
  return {...data,resources:[...preserved,...Array.from(catalog.values()).filter(p=>!reserved.has(p.id)).map(localPaperResource)]};
}
