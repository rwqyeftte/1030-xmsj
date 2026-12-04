import type {AppData, DemoContent, Resource, SourceAnchor} from '../contracts/domain';
import {ImageCrop} from './ImageReader';
import {PdfSourceExcerpt} from './PdfSourceExcerpt';
import {validImageBox} from './image-annotations';
import {useImageSource} from './image-source';
import {boardResourceTitle} from './presentation';
import {paperParagraphs} from './paper-text';
import {anchorLabel} from './store';
import {SourceLink} from './ui';
import {validVideoAnchor, videoTime} from './video-annotations';

export function SourceImage({resource, content, anchor}: {
  resource:Resource;
  content:Extract<DemoContent,{kind:'image'}>;
  anchor:Extract<SourceAnchor,{kind:'image'}>;
}) {
  const image=useImageSource(resource.id);
  if (!validImageBox(anchor) || (!resource.isDemo && !image.url)) return null;
  return <ImageCrop content={content} blobUrl={image.url} box={anchor}/>;
}

function NoteSource({data, projectId, anchorId,nodeId,visibleText}: {data:AppData;projectId:string;anchorId:string;nodeId?:string;visibleText:readonly string[]}) {
  const anchor=data.anchors.find(item=>item.id===anchorId);
  const resource=anchor && data.resources.find(item=>item.id===anchor.resourceId && (item.visibility==='public' || item.ownerId===data.session.userId));
  if (!anchor || !resource) return <div className="board-note-source"><SourceLink anchorId={anchorId} boardProjectId={projectId} boardNodeId={nodeId}/></div>;
  const content=data.contents.find(item=>item.id===resource.contentId && item.resourceId===resource.id && item.versionId===anchor.resourceVersionId && item.versionId===resource.versionId);
  const quote=anchor.kind==='text'?anchor.quote:anchor.kind==='pdf'?anchor.selection?.quote:undefined;
  const repeated=quote && visibleText.some(text=>text.trim()===quote.trim());
  let location=anchorLabel(anchor);
  if(anchor.kind==='image')location=anchor.x===0&&anchor.y===0&&anchor.width===1&&anchor.height===1?'全图':'图像选区';
  if (anchor.kind==='text' && content?.kind==='text') {
    const start=content.paragraphs.findIndex(p=>p.id===anchor.paragraphId)+1;
    const end=content.paragraphs.findIndex(p=>p.id===(anchor.endParagraphId||anchor.paragraphId))+1;
    if(start&&end)location=start===end?`第 ${start} 段`:`第 ${start}–${end} 段`;
  }
  if (anchor.kind==='text' && resource.mediaType==='paper' && resource.versionId===anchor.resourceVersionId) {
    const paper=paperParagraphs(resource.id);
    const first=paper.find(p=>p.id===anchor.paragraphId)?.heading;
    const last=paper.find(p=>p.id===(anchor.endParagraphId||anchor.paragraphId))?.heading;
    if(first && last) location=location.replace(/ · 选文$/,'')+' · '+(first===last?first:first+' 至 '+last);
  }
  return <div className="board-note-source">
    <SourceLink boardProjectId={projectId} boardNodeId={nodeId} anchorId={anchorId}>
      {quote && !repeated && <q className="focus-source-text">{quote}</q>}
      {anchor.kind==='pdf' && (!quote||anchor.selection?.ocr) && <PdfSourceExcerpt resource={resource} anchor={anchor}/>}
      {anchor.kind==='image' && content?.kind==='image' && <SourceImage resource={resource} content={content} anchor={anchor}/>}
      {anchor.kind==='video' && content?.kind==='video_timeline' && validVideoAnchor(anchor,content.durationSec) &&
        <div className="board-video-range" aria-label="在视频全长中的位置">
          <div><i style={{left:100*anchor.startSec/content.durationSec+'%',width:100*(anchor.endSec-anchor.startSec)/content.durationSec+'%'}}/></div>
          <small>00:00</small><small>{videoTime(content.durationSec)}</small>
        </div>}
      <span className="focus-source-credit">{boardResourceTitle(resource)} · {location}</span>
    </SourceLink>
  </div>;
}

export function BoardNoteSources({data,projectId,nodeId,anchorIds,visibleText}:{
  data:AppData;projectId:string;nodeId?:string;anchorIds:string[];visibleText:readonly string[];
}) {
  if(!anchorIds.length)return null;
  return <section className="board-focus-sources" aria-label="原始来源">
    {anchorIds.map(id=><NoteSource key={id} data={data} projectId={projectId} anchorId={id} nodeId={nodeId} visibleText={visibleText}/>)}
  </section>;
}
