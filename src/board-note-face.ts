import type {AppData, ObjectRef, Resource, SourceAnchor} from '../contracts/domain';
import {anchorQuote, displayCardBody} from './workspace-cards';
import {boardResourceTitle, resourceTitle} from './presentation';
import {anchorLabel, canRead} from './store';

const oneLine=(text:string)=>text.trim().replace(/\s+/g,' ');
const readingTitle=(text:string)=>Array.from(oneLine(text)).slice(0,32).join('');

function matchesExcerptTitle(title:string,quote:string) {
  const text=oneLine(title);
  return !!text&&(text===oneLine(quote)||text===readingTitle(quote));
}

function sourceLocation(anchor:SourceAnchor) {
  if(anchor.kind==='image')return anchor.width===1&&anchor.height===1?'整图':'图像选区';
  if(anchor.kind==='text'){
    const label=anchorLabel(anchor);
    return label.startsWith('论文节选')?label.replace(/ · 选文$/,''):'文字选段';
  }
  if(anchor.kind==='pdf')return '第 '+anchor.page+' 页';
  return anchorLabel(anchor);
}

interface NoteSource {anchor:SourceAnchor;resource:Resource}
function hasSourceContent({anchor,resource}:NoteSource) {
  return resource.versionId===anchor.resourceVersionId&&(resource.access==='file_available'||resource.access==='demo_readable');
}

export function boardNoteFace(data:AppData,ref:ObjectRef) {
  if(ref.kind!=='note')return;
  const note=data.notes.find(n=>n.id===ref.id&&n.ownerId===data.session.userId&&!n.trashedAt);
  if(!note)return;
  const revision=note.revisions.find(r=>r.revision===(ref.revision??note.currentRevision));
  if(!revision)return;
  let body=displayCardBody(revision.body).trim().replace(/\r\n?/g,'\n');
  let title=note.title;
  let source:NoteSource|undefined;
  for(const id of revision.anchorIds){
    const anchor=data.anchors.find(a=>a.id===id);
    if(!anchor)continue;
    const resource=data.resources.find(r=>r.id===anchor.resourceId);
    const readable=resource&&canRead(data,{kind:'resource',id:resource.id});
    if(readable){
      const candidate={anchor,resource};
      if(!source||(!hasSourceContent(source)&&hasSourceContent(candidate)))source=candidate;
      if(resource.access!=='restricted'&&resource.access!=='metadata_only')continue;
    }
    // A legacy automatic title can contain the first 32 characters of a private quote.
    const hiddenQuote=anchorQuote(anchor)??'';
    const hiddenNames=resource&&!readable?[resourceTitle(resource),boardResourceTitle(resource)]:[];
    if(matchesExcerptTitle(title,hiddenQuote)||hiddenNames.some(name=>title===name||title.startsWith(name+' · ')))title='摘录';
    if(hiddenQuote&&oneLine(body)===oneLine(hiddenQuote))body='';
  }
  const available=!!source&&hasSourceContent(source);
  const excerpt=source&&available?anchorQuote(source.anchor)?.trim():'';
  const onlyQuote=!body&&!!excerpt&&matchesExcerptTitle(title,excerpt);
  // The stored title stays intact even when it happens to match the start of a paragraph.
  const redundantBody=body===title.trim()&&Array.from(body).length<=32;
  const quote=excerpt&&!matchesExcerptTitle(title,excerpt)&&!oneLine(body).includes(oneLine(excerpt))?excerpt:undefined;
  return {title,heading:onlyQuote?excerpt:title,body:redundantBody?'':body,quoteHeading:onlyQuote,
    quote,source,available,location:source?sourceLocation(source.anchor):undefined,hasAnchor:revision.anchorIds.length>0};
}
