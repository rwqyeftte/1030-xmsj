import type {AppData,ObjectRef,Resource,SourceAnchor} from '../contracts/domain';
import {materialInfo,projectMaterialRefs,sourceExcerpt} from './board-materials';
import {catalogNetwork,type ContextEdge,type ContextEvidence,type ContextGraph,type ContextNode} from './context-network';
import {craftBookId,craftCover} from './craft-book';
import {coursePdf,hasStudySource} from './featured';
import {validImageBox} from './image-annotations';
import {buildLiteratureGraph} from './literature-relations';
import {isValidPdfSelection} from './pdf-selection';
import {projectRelationLabels} from './presentation';
import {anchorLabel} from './store';
import {resolveTextAnchor} from './text-anchors';
import {validVideoAnchor} from './video-annotations';
import {canvasUrl,workspaceCardUrl} from './workbench-navigation';
import {cardKey,cardMentions,displayCardBody} from './workspace-cards';

function anchorEvidence(data:AppData,anchor:SourceAnchor,resource:Resource):ContextEvidence|undefined {
  if(anchor.resourceVersionId!==resource.versionId)return;
  if(anchor.kind!=='record'&&(resource.access==='restricted'||resource.access==='metadata_only'))return;
  const content=data.contents.find(c=>c.id===resource.contentId&&c.resourceId===resource.id&&c.versionId===resource.versionId);
  const path='/resources/'+encodeURIComponent(resource.id);
  const query=new URLSearchParams({anchorId:anchor.id});
  if(anchor.kind==='text') {
    if(content?.kind!=='text'||!resolveTextAnchor(content.paragraphs,anchor))return;
    if(resource.mediaType==='paper')query.set('view','text');
  }else if(anchor.kind==='image') {
    if(content?.kind!=='image'||!validImageBox(anchor))return;
  }else if(anchor.kind==='video') {
    if(content?.kind!=='video_timeline'||!validVideoAnchor(anchor,content.durationSec))return;
  }else if(anchor.kind==='pdf') {
    if(!Number.isInteger(anchor.page)||anchor.page<1||anchor.page>(coursePdf(resource)?.source.pageCount??0)
      ||(anchor.selection&&!isValidPdfSelection(anchor.selection)))return;
    query.set('view','pdf');
    query.set('page',String(anchor.page));
  }
  const position=anchorLabel(anchor);
  return {paperId:resource.id,quote:sourceExcerpt(anchor)||position,heading:anchor.kind==='text'||anchor.kind==='pdf'?position:'资料中的位置',
    page:anchor.kind==='pdf'?anchor.page:undefined,href:anchor.kind==='record'?path:path+'/read?'+query,
    linkLabel:anchor.kind==='record'?'打开资料记录':'回到原文位置'};
}

// Membership spans the project's root and child boards. Personal saves are a separate collection.
export function buildProjectNetwork(data:AppData,projectId:string):ContextGraph {
  const nodes=new Map<string,ContextNode>();
  const evidenceByNode=new Map<string,ContextEvidence>();
  const mentions=new Map<string,ObjectRef[]>();
  const resources=new Map<string,Resource>();
  const edges:ContextEdge[]=[];
  const placements=data.boardNodes.filter(p=>p.projectId===projectId);
  const placed=new Map(placements.map(p=>[p.id,p]));
  const placementByCard=new Map(placements.map(p=>[cardKey(p.ref),p]));
  const seen=new Set<string>();
  const refs=projectMaterialRefs(data,projectId);
  // Keep original image anchors clickable, while the jacket and text share a single project node.
  const jacketRef={kind:'resource',id:craftCover.id} as const;
  const bookRef={kind:'resource',id:craftBookId} as const;
  const jacket=refs.some(ref=>ref.kind==='resource' && (ref.id===craftCover.id || ref.id===craftBookId))
    ? materialInfo(data,jacketRef)?.resource : undefined;
  const book=jacket && materialInfo(data,bookRef);
  const nodeId=(ref:ObjectRef)=>ref.kind!=='resource' ? cardKey(ref)
    : book && ref.id===craftCover.id ? craftBookId : ref.id;
  for(const source of refs) {
    const ref:ObjectRef=book && source.kind==='resource' && source.id===craftCover.id ? bookRef : source;
    const id=nodeId(ref);
    if(seen.has(id))continue;
    seen.add(id);
    const item=materialInfo(data,ref);
    if(!item)continue;
    const r=item.resource;
    if(r)resources.set(id,r);
    const placement=placementByCard.get(cardKey(ref));
    const node:ContextNode={id,title:item.title.trim()||(ref.kind==='note'?'无标题笔记':'无标题卡片'),ref,
      kind:ref.kind,mediaType:r?.mediaType,authors:r?.authors,subtitle:ref.kind==='note'?'笔记':item.kind,
      href:r?'/resources/'+encodeURIComponent(id)+(hasStudySource(data,r)?'/read':''):
        placement?canvasUrl(projectId,placement.boardId,placement.id):workspaceCardUrl(ref)};
    nodes.set(id,node);
    const note=ref.kind==='note'?data.notes.find(n=>n.id===ref.id):undefined;
    const revision=note?.revisions.find(rev=>rev.revision===(ref.revision??note.currentRevision));
    const idea=ref.kind==='idea'?data.ideas.find(i=>i.id===ref.id):undefined;
    const writing=revision?.body??idea?.body;
    if(writing)mentions.set(id,cardMentions(writing));
    const body=revision?displayCardBody(revision.body):item.description;
    evidenceByNode.set(id,{paperId:id,heading:r?'馆藏记录':revision?'笔记正文 · 版本 '+revision.revision:'卡片正文',
      quote:body.trim()||node.title,href:node.href,linkLabel:r?'打开资料':'查看卡片'});
  }
  if(!nodes.size)return {nodes:[],edges:[]};
  function add(edge:ContextEdge) {
    if(edge.from!==edge.to&&nodes.has(edge.from)&&nodes.has(edge.to))edges.push(edge);
  }
  const evidenceFor=(id:string)=>evidenceByNode.get(id)!;
  const anchors=new Map(data.anchors.map(a=>[a.id,a]));
  const evidenceForAnchor=(anchorId:string)=>{
    const anchor=anchors.get(anchorId);
    if (jacket && book && anchor?.resourceId===craftCover.id) {
      const original=anchorEvidence(data,anchor,jacket);
      return original && {...original,paperId:craftBookId,pageTitle:'画集封面'};
    }
    const resource=anchor&&resources.get(anchor.resourceId);
    return anchor&&resource?anchorEvidence(data,anchor,resource):undefined;
  };
  const relatedPairs=new Set<string>();
  for(const note of data.notes) {
    const from=nodeId({kind:'note',id:note.id}),node=nodes.get(from);
    if(!node)continue;
    const revision=note.revisions.find(r=>r.revision===(node.ref?.revision??note.currentRevision));
    if(!revision)continue;
    const sources=new Map<string,ContextEvidence[]>();
    for(const id of new Set(revision.anchorIds)) {
      const item=evidenceForAnchor(id);
      if(!item)continue;
      const evidence=sources.get(item.paperId)??[];
      evidence.push(item);
      sources.set(item.paperId,evidence);
    }
    if(!revision.anchorIds.length&&note.quickResourceId){
      const id=nodeId({kind:'resource',id:note.quickResourceId});
      if (resources.has(id)) sources.set(id,[evidenceFor(id)]);
    }
    for(const [to,evidence] of sources) {
      const anchored=revision.anchorIds.length>0;
      add({id:'source:'+JSON.stringify([note.id,to]),from,to,category:'笔记来源',label:anchored?'摘录自':'记录于',
        summary:'这条笔记'+(anchored?'保留了《':'来自《')+nodes.get(to)!.title+'》'+(anchored?'中的选段或位置。':'的阅读记录。'),
        explanation:'来源保存于笔记第 '+revision.revision+' 版。',direction:'directed',evidence:[evidenceFor(from),...evidence]});
    }
    for(const related of new Set(note.relatedNoteIds)) {
      const to=nodeId({kind:'note',id:related});
      const key=JSON.stringify([from,to].sort());
      if(!nodes.has(to)||relatedPairs.has(key))continue;
      relatedPairs.add(key);
      add({id:'related-note:'+key,from,to,category:'笔记关联',label:'关联笔记',
        summary:'研究者把这两条笔记记为相关笔记。',explanation:'关联来自笔记中保存的相关笔记记录。',
        evidence:[evidenceFor(from),evidenceFor(to)]});
    }
  }
  for(const [from,refs] of mentions) {
    for(const to of new Set(refs.map(nodeId))) {
      if(!nodes.has(to))continue;
      const summary='《'+nodes.get(from)!.title+'》的正文中提到了《'+nodes.get(to)!.title+'》。';
      add({id:'mention:'+JSON.stringify([from,to]),from,to,category:'卡片引用',label:'提及',
        summary,explanation:summary,direction:'directed',evidence:[evidenceFor(from),evidenceFor(to)]});
    }
  }
  for(const relation of data.relations) {
    if(relation.projectId!==projectId||relation.state==='inactive')continue;
    const from=nodeId(relation.from),to=nodeId(relation.to);
    if(!nodes.has(from)||!nodes.has(to))continue;
    const evidence=relation.anchorIds.flatMap(id=>evidenceForAnchor(id)??[]);
    const label=projectRelationLabels[relation.type];
    const status=relation.state==='proposed'?'候选关系':relation.needsReview||evidence.length<relation.anchorIds.length?'待复核关系':'项目关系';
    const summary=relation.rationale.trim()||'项目以「'+label+'」关联这两项材料。';
    add({id:relation.id,from,to,category:status,label,summary,explanation:summary,
      evidence:[from,to].flatMap(id=>{
        const items=evidence.filter(item=>item.paperId===id);
        return items.length?items:[evidenceFor(id)];
      })});
  }
  for(const line of data.edgeBindings) {
    if(line.relationId)continue;
    const left=placed.get(line.sourceNodeId),right=placed.get(line.targetNodeId);
    if(!left||!right||left.boardId!==right.boardId)continue;
    const from=nodeId(left.ref),to=nodeId(right.ref);
    if(!nodes.has(from)||!nodes.has(to))continue;
    const boardName=data.whiteboards?.find(b=>b.projectId===projectId&&b.id===left.boardId)?.title||'项目主白板';
    const label=line.label?.trim()||'白板连线';
    const summary='这两张卡片在「'+boardName+'」中'+(line.label?.trim()?'以「'+label+'」相连。':'通过手动连线关联。');
    add({id:'binding:'+line.id,from,to,category:'白板连线',label,summary,explanation:summary,evidence:[evidenceFor(from),evidenceFor(to)]});
  }
  const holdings=[...resources.values()];
  const reviewed=buildLiteratureGraph(holdings,data.contents);
  edges.push(...reviewed.edges);
  const catalog=catalogNetwork(holdings,reviewed.edges);
  return {nodes:[...nodes.values(),...catalog.nodes],edges:[...edges,...catalog.edges]};
}
