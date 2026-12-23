/** D: Suggested normalized domain contract for a local interactive wireframe.
 *  No runtime implementation or production security is claimed by this file.
 */
export type ID = string;
export type MediaType = 'book' | 'article' | 'paper' | 'image' | 'video';
export type ObjectRef = {kind:'resource'|'note'|'idea'; id:ID; revision?:number};
export interface Provenance { sourceUrl?:string; rightsLabel?:string; kind:'open_collection'|'course_catalog'|'synthetic'|'user_input'; sourceLabel:string; sourcePage?:number; note?:string }
export interface Resource {
  id:ID; versionId:ID; title:string; mediaType:MediaType;
  catalogOrigin:'open_collection'|'center_preview'|'synthetic'|'user_upload'|'local_catalog'; isDemo:boolean;
  visibility:'public'|'private'; ownerId:ID|null;
  access:'file_available'|'metadata_only'|'restricted'|'demo_readable';
  authors:string[]|null; sourceDate:string|null; sourceDateType:'publication'|'object'|'recording'|null;
  dateNote:string; description:string; subjects:string[]; provenance:Provenance;
  availabilityNote:string; rightsStatus:'documented'|'unverified'|'synthetic_demo';
  contentId:ID|null; createdAt:string;
}
export type DemoContent = {
  id:ID; resourceId:ID; kind:'text'; versionId:ID;
  paragraphs:{id:ID; text:string}[]; warning:string;
} | {
  id:ID; resourceId:ID; kind:'image'; versionId:ID;
  width:number; height:number; label:string;
  shapes:{x:number;y:number;width:number;height:number;label:string}[]; warning:string;
} | {
  id:ID; resourceId:ID; kind:'video_timeline'; versionId:ID;
  durationSec:number; segments:{startSec:number;endSec:number;text:string}[];
  warning:string;
};
export interface PdfSelection {rects:{x:number;y:number;width:number;height:number}[];quote?:string;ocr?:boolean}
export type SourceAnchor = {
 id:ID; resourceId:ID; resourceVersionId:ID; isDemo:boolean;
} & (
 {kind:'text'; paragraphId:ID; endParagraphId?:ID; startOffset?:number; endOffset?:number; quote:string; prefix?:string;suffix?:string} |
 {kind:'image'; pageIndex?:number; x:number;y:number;width:number;height:number} |
 {kind:'video';startSec:number;endSec:number;point?:boolean} |
 {kind:'pdf';page:number;selection?:PdfSelection} |
 {kind:'record';label:string}
);
export interface PersonalSave {userId:ID;resourceId:ID;savedAt:string}
export interface Collection {id:ID;ownerId:ID;title:string;description:string;members:ObjectRef[];revision:number}
export interface NoteRevision {revision:number;body:string;anchorIds:ID[];createdAt:string;aiAssisted:boolean}
export interface Note {quickResourceId?:ID;trashedAt?:string;journalDate?:string;id:ID;ownerId:ID;originProjectId:ID|null;title:string;type:'excerpt'|'observation'|'interpretation'|'comparison'|'independent'; currentRevision:number;revisions:NoteRevision[];relatedNoteIds:ID[]}
export interface Project {id:ID;ownerId:ID;title:string;status:'active'|'archived';question:string;updatedAt:string;isDemo:boolean}
export interface ProjectMember {id:ID;projectId:ID;ref:ObjectRef;selection:'candidate'|'included'|'excluded';reading:'unread'|'reading'|'read';reason:string}
export interface SummarySource {ref:ObjectRef;title:string;resourceVersionId?:ID;basis:'text'|'note'|'idea'|'description'|'metadata';excerpt:string;anchorIds:ID[]}
export interface Idea {trashedAt?:string;id:ID;projectId:ID;type:'question'|'tentative_claim'|'memo'|'summary';title:string;body:string;isDemo:boolean;summary?:{method:'local_extract';focus:string;sources:SummarySource[];createdAt:string}}
export interface Whiteboard {id:ID;projectId:ID;parentId?:ID;title:string;x?:number;y?:number}
export type BoardCardColor = 'yellow'|'green'|'blue'|'purple'|'pink';
export interface BoardNode {color?:BoardCardColor;id:ID;projectId:ID;boardId?:ID;ref:ObjectRef;sourcePage?:number;x:number;y:number;width:number;height:number;groupId:ID|null}
export interface MindMapBranch {id:ID;parentId?:ID;text:string;collapsed?:boolean}
export type BoardObject = {id:ID;projectId:ID;boardId?:ID;x:number;y:number} & (
 {kind:'text';text:string} | {kind:'mindmap';branches:MindMapBranch[]}
);
export interface ProjectGroup {id:ID;projectId:ID;boardId?:ID;title:string;memberRefs:ObjectRef[];sourceCollectionId:ID|null;sourceCollectionRevision:number|null}
export interface Relation {id:ID;projectId:ID;from:ObjectRef;to:ObjectRef;type:'same_source'|'compare'|'supports'|'contradicts'|'background'|'hypothesis'|'summary_source';rationale:string;anchorIds:ID[];state:'proposed'|'confirmed'|'inactive';aiAssisted:boolean;needsReview:boolean}
export interface EdgeBinding {id:ID;relationId:ID|null;label?:string;sourceNodeId:ID;targetNodeId:ID}
export interface BoardView {projectId:ID;boardId?:ID;x:number;y:number;zoom:number;materialLibrary?:{desktop?:boolean;compact?:boolean};selectedNodeIds:ID[];mode:'overview'|'preview'|'deep'|'inline';view:'board'|'files'|'analysis'}
export interface PlanSection {body:string;refs:ObjectRef[];needsReview:boolean}
export interface ResearchPlan {projectId:ID;revision:number;sections:Record<'topic'|'question'|'method'|'feasibility'|'integration',PlanSection>;updatedAt:string}
export interface Topic {id:ID;title:string;question:string;intro:string;resourceIds:ID[];isDemoCuration:boolean;status:'published'|'planned'}
export interface PaperJudgment {
  resourceId:ID; versionId:ID; page:number; paragraphId?:ID;
  relevance:'topic'|'passage'; reason:string; quote:string;
}
export interface SearchInterpretation {
  model?:string; keywords:string[]; types:string[];
  kind?:'research'|'lookup'|'browse';
  review?:{intent:string;reviewed:number;matches:PaperJudgment[];discarded:number};
}
export interface QueryRecord {interpretation?:SearchInterpretation;id:ID;ownerId:ID|null;scope:'public';q:string;mode:'standard'|'ai';rules:{field:string;operator:'AND'|'OR'|'NOT';value:string}[];targetProjectId:ID|null}
export interface ImportJob {id:ID;targetProjectId:ID|null;state:'selected'|'storing'|'review'|'confirming'|'done'|'failed'|'cancelled';fileName:string;blobKey:ID|null;resourceId:ID|null;error:string|null;recognitionIsMock:boolean}
export interface AICandidate {id:ID;scopeLabel:string;allowedResourceIds:ID[];body:string;anchorIds:ID[];state:'proposed'|'accepted'|'dismissed';isMock:true}
export interface ReturnContext {id:ID;pathname:string;search:string;scrollY:number;targetProjectId?:ID;focusNodeId?:ID;readerAnchorId?:ID;boardViewport?:{x:number;y:number;zoom:number};focusReturnKey?:string}
export type SaveState = 'idle'|'dirty'|'saving'|'saved'|'error';
export interface WorkspaceTagProperty {id:ID;name:string;type:'text'|'select';options:string[]}
export interface WorkspaceTag {id:ID;ownerId:ID;name:string;cards:ObjectRef[];properties?:WorkspaceTagProperty[];values?:{card:ObjectRef;propertyId:ID;value:string}[]}
export interface AppData {
 cardTags?:WorkspaceTag[];
 releaseCopyVersion?:number;
 demoSearchExampleVersion?:number;
 schemaVersion:1;session:{userId:ID|null;isDemo:true};
 resources:Resource[];contents:DemoContent[];anchors:SourceAnchor[];
 personalSaves:PersonalSave[];collections:Collection[];notes:Note[];
 whiteboards?:Whiteboard[];boardObjects?:BoardObject[];
 projects:Project[];projectMembers:ProjectMember[];ideas:Idea[];boardNodes:BoardNode[];
 groups:ProjectGroup[];relations:Relation[];edgeBindings:EdgeBinding[];boardViews:BoardView[];
 researchPlans:ResearchPlan[];topics:Topic[];savedQueries:QueryRecord[];
 importJobs:ImportJob[];aiCandidates:AICandidate[];
}
