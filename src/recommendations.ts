import type {AppData, MediaType, Resource} from '../contracts/domain';
import localPicks from '../contracts/local-editor-picks.json';
import {accessionDate, featuredMaterial, hasStudySource, isEditorPick} from './featured';
import {localImage} from './local-images';
import {localPaper} from './local-papers';
import {isCatalogEntry} from './craft-book';
import {projectTitle} from './presentation';
import {publicResults} from './search';

export interface RecommendationPreferences {
  subjects: string[];
  hiddenTypes: string[];
  projectId: string;
}

export function recommendationPreferenceKey(review:string) {
  return 'literature-center:discovery-preferences:'+(review||'default');
}

function defaultPreferences(review:string):RecommendationPreferences {
  return {subjects:review.endsWith('no-match')?['无匹配主题']:[],hiddenTypes:[],projectId:''};
}

function stringList(value:unknown):string[] {
  return Array.isArray(value) ? [...new Set(value.filter((v):v is string=>typeof v==='string').map(v=>v.trim()).filter(Boolean))] : [];
}

export function readRecommendationPreferences(review:string):RecommendationPreferences {
  try {
    const value=JSON.parse(localStorage.getItem(recommendationPreferenceKey(review))||'null');
    if (!value || typeof value!=='object' || Array.isArray(value)) return defaultPreferences(review);
    return {
      subjects:stringList(value.subjects),
      hiddenTypes:stringList(value.hiddenTypes),
      projectId:typeof value.projectId==='string'?value.projectId:'',
    };
  } catch {
    return defaultPreferences(review);
  }
}

interface RecommendationOptions {
  tab:string;
  type?:string|null;
  review?:string;
  preferences?:RecommendationPreferences;
}

export type RecommendationType = MediaType|'literature';
const pickOrder=new Map(localPicks.map((id,index)=>[id,index]));
const isLiterature=(r:Resource)=>r.mediaType==='paper'||r.mediaType==='book'||r.mediaType==='article';

function mixedLocalOrder(items:Resource[]) {
  const documents=items.filter(r=>r.mediaType!=='image');
  const images=items.filter(r=>r.mediaType==='image');
  const result:Resource[]=[];
  for(let i=0;i<Math.max(documents.length,images.length);i++){
    if(i<documents.length)result.push(documents[i]);
    if(i<images.length)result.push(images[i]);
  }
  return result;
}

export function recommendationCatalog(data:AppData, options:RecommendationOptions) {
  const {tab,type,review=''}=options;
  const preferences=options.preferences??defaultPreferences(review);
  const local=!review&&data.resources.some(r=>r.catalogOrigin==='local_catalog'&&r.visibility==='public');
  const source=local?'local_catalog':'center_preview';
  const available=data.resources.filter(resource=>{
    if(resource.visibility!=='public'||!isCatalogEntry(resource)) return false;
    if(review) return true;
    if(resource.catalogOrigin!==source || resource.isDemo || resource.access!=='file_available')return false;
    const isCatalogued=local ? (localPaper(resource.id)??localImage(resource.id))?.version===resource.versionId
      : featuredMaterial(resource)?.mediaType===resource.mediaType;
    return isCatalogued && hasStudySource(data,resource);
  });
  const subjects=[...new Set(available.flatMap(r=>r.subjects))];
  const project=data.projects.find(p=>p.id===preferences.projectId&&p.ownerId===data.session.userId);
  const projectWords=project ? projectTitle(project)+' '+project.question : '';
  const interests=new Set(preferences.subjects);
  // Older saved topics can outlive the catalogue tag (e.g. 保温瓶).
  const legacyMatches=new Set<string>();
  if(tab==='interest'&&!review){
    for(const subject of interests){
      if(!subject.trim()||subjects.includes(subject)) continue;
      const params=new URLSearchParams({q:subject,source,access:'file_available'});
      for(const resource of publicResults(data,params)) legacyMatches.add(resource.id);
    }
  }
  if(tab==='interest' && project){
    // A project about 广告 should also find the catalogue subject 广告与品牌.
    for(const subject of subjects){
      const terms=review?[subject]:subject.split('与');
      if(terms.some(t=>t.length>1&&projectWords.includes(t))) interests.add(subject);
    }
  }
  const hidden=new Set(preferences.hiddenTypes);
  let matches=available.filter(r=>{
    if(hidden.has(r.mediaType)) return false;
    if(tab==='interest') return legacyMatches.has(r.id)||r.subjects.some(s=>interests.has(s));
    return tab==='new'||!!review||(local?pickOrder.has(r.id):isEditorPick(r));
  });
  if(local) {
    if(tab==='featured')matches.sort((a,b)=>pickOrder.get(a.id)!-pickOrder.get(b.id)!);
    else matches=mixedLocalOrder(matches);
  }
  if(tab==='new') matches.sort((a,b)=>Date.parse(accessionDate(b))-Date.parse(accessionDate(a)));

  const typeCounts:Partial<Record<RecommendationType,number>>={};
  for(const resource of matches){
    typeCounts[resource.mediaType]=(typeCounts[resource.mediaType]??0)+1;
    if((local||type==='literature')&&isLiterature(resource))typeCounts.literature=(typeCounts.literature??0)+1;
  }
  const results=type&&!review ? matches.filter(r=>type==='literature'?isLiterature(r):r.mediaType===type) : matches;
  return {results,total:matches.length,typeCounts,subjects,project,source};
}
