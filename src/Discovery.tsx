import {craftItem,craftCollectionUrl} from './catalog-sources';
import {localImageMedia} from './local-images';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { Resource, QueryRecord, Topic } from '../contracts/domain';
import { useApp, uid, download, mediaLabels } from './store';
import { Link, nav, useLocation, useQuery, ResourceCard, Empty, Modal, AIPanel, useDraft, returnTo, contextUrl } from './ui';
import {resourceMediaLabel, resourceTitle, projectTitle } from './presentation';
import './Discovery.css';
import {EventDetail, EventList} from './EventPages';
import {events, eventDateLabel, eventStatus, sortEvents} from './events';
import {browserHref} from './routing';
import {canvasUrl,lastOpenedCanvas,workbenchUrl} from './workbench-navigation';
import PdfReader from './PdfReader';
import {localPaper} from './local-papers';
import {CraftBookPanel} from './CraftBook';
import {craftBookId, craftSubjects, craftTitle, isCatalogEntry} from './craft-book';
import {paperFiles} from './catalog-hosting';
import {useLocalPaperIndex} from './local-paper-search';
import {coursePdf,featuredMaterial,hasStudySource} from './featured';
import {recommendationCatalog,readRecommendationPreferences,recommendationPreferenceKey,type RecommendationPreferences,type RecommendationType} from './recommendations';
import {paperViewFromQuery,type PaperView} from './paper-text';
import {FeaturedMedia,FeaturedLinks} from './FeaturedMedia';
import {requestAI} from './ai';
import { searchCatalog } from './search';
import SearchResultCard from './SearchResultCard';
import LiteratureGraph from './LiteratureGraph';
import ResourceRelations from './ResourceRelations';
import ContextNetwork from './ContextNetwork';
import WorkspaceIcon from './WorkspaceIcon';
import {MagnifyingGlassIcon} from '@phosphor-icons/react/MagnifyingGlass';
import {SlidersHorizontalIcon} from '@phosphor-icons/react/SlidersHorizontal';
import {PlusIcon} from '@phosphor-icons/react/Plus';
import {MinusIcon} from '@phosphor-icons/react/Minus';
import {XIcon} from '@phosphor-icons/react/X';
import {InfoIcon} from '@phosphor-icons/react/Info';
import {ArrowRightIcon} from '@phosphor-icons/react/ArrowRight';
import {FloppyDiskIcon} from '@phosphor-icons/react/FloppyDisk';
import {ArrowCounterClockwiseIcon} from '@phosphor-icons/react/ArrowCounterClockwise';
import {TypeIcon} from './NetworkIcons';
import {buildSearchNetwork, searchRuleLabel} from './search-network';
export { publicResults } from './search';

type Rule = QueryRecord['rules'][number];
type NamedQuery = QueryRecord & { name?: string };
const topicTitle = (topic: Topic) => topic.isDemoCuration ? topic.title.replace(/（演示专题）$/, '') : topic.title;
const refs = (ids: string[]) => ids.map(id => ({ kind: 'resource' as const, id }));
const displayFilter=(key:string,value:string)=>key==='types'?value.split(',').map(v=>mediaLabels[v as Resource['mediaType']]||v).join('、'):key==='access'?({file_available:'有资料文件',metadata_only:'仅目录',demo_readable:'可读演示材料',restricted:'受限目录'} as Record<string,string>)[value]||value:key==='source'?({center_preview:'课程预览目录',synthetic:'合成演示',local_catalog:'本地馆藏',craft_folder:'匠韵渲彩',paper_folder:'论文文件夹',image_folder:'图片文件夹'} as Record<string,string>)[value]||value:key==='date'?(value==='unknown'?'未详':'已有明确日期'):value;
function patchUrl(path: string, params: URLSearchParams, changes: Record<string,string | null>) {
  const next = new URLSearchParams(params);
  Object.entries(changes).forEach(([k,v]) => v === null || v === '' ? next.delete(k) : next.set(k,v));
  return path + (next.size ? '?' + next.toString() : '');
}
const topicGraphParams = ['paperGroup','paperView','paperFocus','paperRelation'];
const graphParams = [...topicGraphParams,'networkRelation','networkScope'];

function newSearchParams(params: URLSearchParams, hasCriteria: boolean) {
  const next = new URLSearchParams(params);
  for (const key of [...graphParams,'loaded','ctx','tab','featuredType','newType']) next.delete(key);
  next.set('view',hasCriteria ? 'network' : 'list');
  return next;
}
function TargetContext() {
  const { data } = useApp(); const p = useQuery(); const l = useLocation();
  const project = data.projects.find(x => x.id === p.get('targetProjectId'));
  if (!project) return null;
  return <div className="notice discovery-target">为项目 <strong>{projectTitle(project)}</strong> 查找资料 <Link to={patchUrl(l.pathname,p,{targetProjectId:null})}>移除项目范围<XIcon size={13} aria-hidden="true"/></Link><span className="muted">只检索公开资料，不读取项目私有内容</span></div>;
}
function StrategyDialog({ q, rules, mode, onClose }: {q:string;rules:Rule[];mode?:string;onClose:()=>void}) {
  const { commit, requireLogin, data } = useApp(); const p = useQuery(); const [name,setName] = useState('');
  const source=data.savedQueries.find(item=>item.id===p.get('queryId') && item.q===q);
  return <Modal title="保存检索策略" onClose={onClose}><form className="search-strategy-form" onSubmit={e=>{e.preventDefault(); if(!name.trim()) return; requireLogin(()=>{if(commit(d=>d.savedQueries.push({id:uid('query'),ownerId:d.session.userId,scope:'public',q,interpretation:source?.interpretation,mode:(mode||p.get('mode'))==='ai'?'ai':'standard',rules,targetProjectId:p.get('targetProjectId'),name:name.trim()} as NamedQuery),'检索策略已保存在本机')) onClose();});}}><label>策略名称（必填）<input autoFocus value={name} onChange={e=>setName(e.target.value)} required /></label><p>关键词：{q || '全部公开资料'} · {rules.length} 条高级条件</p><p className="muted">保存查询条件，重新运行时使用当前资料目录，不保留历史结果快照。当前已有 {data.savedQueries.length} 条策略。</p><div className="toolbar"><button type="button" onClick={onClose}>取消</button><button className="primary" type="submit">保存策略</button></div></form></Modal>;
}
async function interpretQuery(question:string,signal:AbortSignal) {
  const plan:NonNullable<QueryRecord['interpretation']>=await requestAI({task:'search',question},signal);
  if(!Array.isArray(plan?.keywords)||!Array.isArray(plan.types))throw Error('AI 未返回完整的检索条件，请重试。');
  if(plan.kind==='research' && (!plan.types.length||plan.types.includes('paper')) && !Array.isArray(plan.review?.matches))
    throw Error('未收到论文审读结果，请重试。');
  return plan;
}
function SearchBox({ advanced=false, homepage=false, inlineAdvanced=false, footer }: {advanced?:boolean;homepage?:boolean;inlineAdvanced?:boolean;footer?:(openSave:()=>void)=>React.ReactNode}) {
  const app = useApp(); const p=useQuery(); const query=app.data.savedQueries.find(x=>x.id===p.get('queryId'));
  const [q,setQ] = useDraft<string>('search-query',p.get('q')||query?.q||'');
  const [mode,setMode] = useState(p.get('mode') || query?.mode || (app.review.includes('ai-')?'ai':'standard'));
  const [rules,setRules] = useState<Rule[]>(query?.rules || (app.review.endsWith('advanced')||app.review.endsWith('invalid')?[{field:'title',operator:'AND',value:''}]:[]));
  const [expanded,setExpanded] = useState((!homepage && p.get('advanced')==='1') || (advanced && (app.review.includes('advanced')||app.review.endsWith('invalid')||rules.length>0)));
  const [error,setError] = useState(app.review.endsWith('invalid')?'请填写高级条件关键词，或移除空条件。':'');
  const [saving,setSaving] = useState(false);
  useEffect(()=>{if(inlineAdvanced||p.has('q')||query)setQ(p.get('q')??query?.q??'');},[p.get('q'),query?.id,inlineAdvanced]);
  const pending=useRef<AbortController|null>(null);
  const [asking,setAsking]=useState(false);
  useEffect(()=>()=>pending.current?.abort(),[]);
  const submit=async(e:FormEvent)=>{e.preventDefault();setError(''); if(rules.some(r=>!r.value.trim())) {setExpanded(true);setError('请填写高级条件关键词，或移除空条件。');return;}
    const out=newSearchParams(p,!!q.trim()||rules.length>0);out.set('q',q.trim());out.set('mode',mode);if(inlineAdvanced && expanded)out.set('advanced','1');else out.delete('advanced');
    if(pending.current)return;
    let interpretation:QueryRecord['interpretation'];
    if(mode==='ai'&&!app.review && q.trim()){
      const controller=new AbortController();
      pending.current=controller;setAsking(true);
      try {
        interpretation=await interpretQuery(q,controller.signal);
        if(controller.signal.aborted)return;
      } catch(e) {
        if(!controller.signal.aborted)setError('AI 检索未完成。'+(e instanceof Error?e.message:'请重试。')+' 也可以切换到常规检索。');
        return;
      } finally {
        if(!controller.signal.aborted)setAsking(false);
        pending.current=null;
      }
    }
    const id=uid('query');
    const stored=app.commit(d=>d.savedQueries.push({id,scope:'public',ownerId:d.session.userId,q:q.trim(),interpretation,mode:mode==='ai'?'ai':'standard',rules,targetProjectId:p.get('targetProjectId')}));
    if(rules.length||interpretation){
      if(!stored){setError('检索条件未能保存在本机，请重试。');return;}
      out.set('queryId',id);
    }else out.delete('queryId');
    nav('/search/results?'+out.toString());
  };
  const advancedControl=<><SlidersHorizontalIcon size={18} aria-hidden="true"/>{expanded?'收起高级检索':'高级检索'}</>;
  return <section className={'search-box '+(homepage?'home-search':'')}>
    <div className="tabs channel-tabs" role="group" aria-label="检索模式">
      <button disabled={asking} aria-pressed={mode==='standard'} onClick={()=>{setError('');setMode('standard');}}>常规检索</button>
      <button disabled={asking} aria-pressed={mode==='ai'} onClick={()=>{setError('');setMode('ai');}}>AI 辅助检索</button>
    </div>
    <form onSubmit={submit}><fieldset className="search-inputs" disabled={asking}>
      <label className="search-label" htmlFor="discovery-query">{mode==='ai'?'描述你要找的资料':'检索关键词'}</label>
      <div className="discovery-query-row">
        <div className="query-field">
          <MagnifyingGlassIcon size={18} aria-hidden="true"/>
          <input id="discovery-query" data-testid="search-input" value={q} onChange={e=>setQ(e.target.value)}
            placeholder={mode==='ai'?'可用自然语言描述':'输入题名、主题或关键词'}
            onKeyDown={e=>{if(e.key==='Enter'&&e.nativeEvent.isComposing)e.preventDefault();}} />
          <button className="primary" type="submit" data-testid="search-submit">{asking?'AI 筛选中…':'搜索资料'}</button>
        </div>
        {advanced||inlineAdvanced
          ? <button type="button" className="query-advanced" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{advancedControl}</button>
          : <Link className="button query-advanced" to={patchUrl('/search',p,{q,mode,advanced:'1'})}>{advancedControl}</Link>}
      </div>
      {(advanced||inlineAdvanced)&&<>
        {expanded&&<div className="advanced-rules">
          {rules.map((rule,i)=><div className="rule-row" key={i}>
            <label>逻辑<select aria-label={`条件${i+1}逻辑`} value={rule.operator} onChange={e=>setRules(rules.map((r,n)=>n===i?{...r,operator:e.target.value as Rule['operator']}:r))}>
              {['AND','OR','NOT'].map(x=><option key={x}>{x}</option>)}
            </select></label>
            <label>字段<select aria-label={`条件${i+1}字段`} value={rule.field} onChange={e=>setRules(rules.map((r,n)=>n===i?{...r,field:e.target.value}:r))}>
              {[['title','题名'],['subject','主题'],['source','来源'],['author','作者／设计者'],['date','原始日期'],['fulltext','可读全文']].map(([v,l])=><option key={v} value={v}>{l}</option>)}
            </select></label>
            <span>包含</span>
            <label>关键词<input aria-label={`条件${i+1}关键词`} value={rule.value} onChange={e=>setRules(rules.map((r,n)=>n===i?{...r,value:e.target.value}:r))}/></label>
            <button type="button" aria-label={`移除条件 ${i+1}`} onClick={()=>setRules(rules.filter((_,n)=>n!==i))}><XIcon size={16} aria-hidden="true"/>移除</button>
          </div>)}
          <button type="button" aria-label="＋ 添加条件" onClick={()=>setRules([...rules,{field:'title',operator:'AND',value:''}])}><PlusIcon size={16} aria-hidden="true"/>添加条件</button>
        </div>}
        <div className="toolbar">{inlineAdvanced?expanded&&<>
          <button className="primary" type="submit">应用条件</button>
          <button type="button" onClick={()=>{setRules([]);setError('');}}>清空高级条件</button>
        </>:<>
          <button type="button" onClick={()=>setSaving(true)}><FloppyDiskIcon size={16} aria-hidden="true"/>保存检索策略</button>
          <button type="button" onClick={()=>{setQ('');setRules([]);setError('');}}><ArrowCounterClockwiseIcon size={16} aria-hidden="true"/>重置当前条件</button>
        </>}</div>
      </>}
      {error&&<p className="notice" role="alert">{error}</p>}
    </fieldset>{asking&&<button type="button" className="cancel-search" onClick={()=>{pending.current?.abort();pending.current=null;setAsking(false);}}>停止检索</button>}</form>{footer?.(()=>{if(rules.some(r=>!r.value.trim())){setError('请填写高级条件关键词，或移除空条件。');setExpanded(true);return;}setSaving(true);})}{saving&&<StrategyDialog q={q} rules={rules} mode={mode} onClose={()=>setSaving(false)}/>}
  </section>;
}
function HomeActivities() {
  const now = new Date();
  const ordered = sortEvents(events, now);
  const upcoming = ordered.filter(event => eventStatus(event, now) !== 'ended');
  const past = ordered.filter(event => eventStatus(event, now) === 'ended' && event.recap);
  const picks = upcoming.length && past.length ? [upcoming[0], past[0]] : ordered.slice(0, 2);
  return <section className="home-activities" aria-labelledby="home-activities-title">
    <div className="section-heading">
      <h2 id="home-activities-title">活动专题</h2>
      <Link to="/topics">全部活动<ArrowRightIcon size={16} aria-hidden="true"/></Link>
    </div>
    <div className="home-event-list">{picks.map(event => {
      const status = eventStatus(event, now);
      const statusLabel = status === 'ongoing' ? '进行中' : status === 'upcoming' ? '活动预告' : event.recap ? '往期回顾' : '已结束';
      return <Link className="home-event" key={event.id} to={'/topics/' + event.id}>
        <div className="home-event-meta"><strong>{statusLabel}</strong><span>{eventDateLabel(event)}</span></div>
        <h3>{event.title}</h3>
        <div className="home-event-format">{[event.format && (event.format === 'online' ? '线上' : '线下'), event.category, event.isDemo && '示例活动'].filter(Boolean).join(' · ')}</div>
      </Link>;
    })}</div>
  </section>;
}
const catalogTypes=['book','paper','image','video'] as const;
function catalogType(value:string|null) {
  if(value==='literature'||value==='article')return value;
  return catalogTypes.find(type=>type===value);
}
function CatalogTypeFilter({label,value,onChange,counts,local}:{label:string;value:string|null;onChange:(type:string)=>void;counts?:Partial<Record<RecommendationType,number>>;local:boolean}) {
  const selected=catalogType(value);
  const types:RecommendationType[]=local?['literature','image']:[...catalogTypes];
  if(selected&&!types.includes(selected))types.push(selected);
  return <div className="featured-type-filter" role="group" aria-label={label}>
    <button aria-pressed={!selected} onClick={()=>onChange('')}>全部类型</button>
    {types.map(type=><button key={type} aria-pressed={selected===type} onClick={()=>onChange(type)}>{type==='literature'?'文献':mediaLabels[type]+(local?'':'资料')}{counts&&<small aria-hidden="true">{counts[type]||0}</small>}</button>)}
  </div>;
}
const recommendationTabs={featured:'编辑精选',new:'新入库',interest:'兴趣推荐'} as const;
const recommendationFilterNames={featured:'精选资料类型',new:'新入库资料类型',interest:'兴趣资料类型'} as const;
const recommendationFilterKeys={featured:'featuredType',new:'newType',interest:'interestType'} as const;
function recommendationTab(value:string|null) {
  return value==='new'||value==='interest'?value:'featured';
}
function useRecommendationPreferences(review:string) {
  const [prefs,setPrefs]=useState(()=>readRecommendationPreferences(review));
  useEffect(()=>{
    const refresh=(e:StorageEvent)=>{
      if(e.key===null||e.key===recommendationPreferenceKey(review))setPrefs(readRecommendationPreferences(review));
    };
    window.addEventListener('storage',refresh);
    return ()=>window.removeEventListener('storage',refresh);
  },[review]);
  return [prefs,setPrefs] as const;
}
function replaceDiscoveryUrl(url:string) {
  history.replaceState(history.state,'',browserHref(url));
  window.dispatchEvent(new PopStateEvent('popstate',{state:{internal:true}}));
}
function readCatalogCount(value:string|null,minimum:number) {
  const count=Number(value);
  return Number.isSafeInteger(count)&&count>=minimum?count:minimum;
}
function Home() {
  const app=useApp(), filters=useQuery();
  const [retry,setRetry]=useState(false);
  const [prefs]=useRecommendationPreferences(app.review);
  const tab=recommendationTab(filters.get('tab'));
  const typeKey=recommendationFilterKeys[tab];
  const selectedType=catalogType(filters.get(typeKey));
  const catalog=useMemo(()=>recommendationCatalog(app.data,{tab,type:selectedType,review:app.review,preferences:prefs}),[app.data,tab,selectedType,app.review,prefs]);
  const resources=catalog.results;
  const showCatalogue=!app.review&&(tab!=='interest'||catalog.total>0);
  const count=readCatalogCount(filters.get('loaded'),showCatalogue?8:4);
  const update=(changes:Record<string,string|null>)=>replaceDiscoveryUrl(patchUrl('/',filters,changes));
  const changeTab=(next:string)=>update({tab:next==='featured'?null:next,loaded:null});
  const moreUrl=patchUrl('/recommendations',new URLSearchParams(),{tab:tab==='featured'?null:tab,[typeKey]:selectedType??null,loaded:filters.get('loaded'),targetProjectId:filters.get('targetProjectId')});
  const recent=app.review?undefined:lastOpenedCanvas(app.data);
  const resumeUrl=recent&&canvasUrl(recent.project.id,recent.board?.id);
  const userId=app.data.session.userId;
  const displayedProject=recent?.project??(userId&&!app.review?app.data.projects
    .filter(project=>project.ownerId===userId&&project.status==='active')
    .sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))[0]:undefined);
  return <div className="page discovery-page home-page" data-page-id="P01">
    <div className="home-hero">
      <div className="home-opening">
        <h1><span>从一份资料，</span><span>开始研究</span></h1>
        <p>发现线索，<span>阅读材料，</span><span>整理研究准备。</span></p>
      </div>
      <div className="home-research">
        <SearchBox homepage/>
        <div className="home-resume">
          <WorkspaceIcon name={displayedProject?'journal':'board'} size={15}/>
          <span>{recent?'继续研究':displayedProject?'最近项目':'我的研究白板'}</span>
          {displayedProject&&<>
            <Link className="home-resume-title" to={resumeUrl||canvasUrl(displayedProject.id)} title={projectTitle(displayedProject)}>{recent?.board?.title||projectTitle(displayedProject)}</Link>
            <span className="home-resume-date">最近更新 <time dateTime={displayedProject.updatedAt}>{new Date(displayedProject.updatedAt).toLocaleDateString('zh-CN')}</time></span>
          </>}
          {!recent&&(userId?<Link className="home-resume-action" to={workbenchUrl}>进入研究空间</Link>
            :<button className="home-resume-action" onClick={()=>app.requireLogin(()=>nav(workbenchUrl))}>本地演示登录后进入研究空间</button>)}
        </div>
      </div>
    </div>
    <section className="home-discovery" aria-labelledby="home-discovery-title">
      <div className="home-discovery-bar">
        <h2 id="home-discovery-title">发现资源</h2>
        <div className="tabs channel-tabs home-pick-tabs" role="group" aria-label="推荐栏目">{Object.entries(recommendationTabs).map(([key,label])=><button key={key} aria-pressed={tab===key} onClick={()=>changeTab(key)}>{label}</button>)}</div>
        {showCatalogue&&<CatalogTypeFilter label={recommendationFilterNames[tab]} local={catalog.source==='local_catalog'} counts={catalog.source==='local_catalog'?catalog.typeCounts:undefined} value={selectedType??null} onChange={type=>update({[typeKey]:type||null,loaded:null})}/>}
        <Link className="home-all-picks" to={moreUrl}>全部推荐<ArrowRightIcon size={16} aria-hidden="true"/></Link>
      </div>
    {app.review.endsWith('recommendation-error')&&!retry?<Empty title="推荐暂时无法加载"><p>搜索仍可使用。此故障仅影响当前评审推荐模块。</p><button onClick={()=>setRetry(true)}>重试推荐</button></Empty>:<>
      {!resources.length&&(tab==='interest'&&!catalog.total?<Empty title="当前兴趣范围没有推荐" showSymbol={false}><p>可以设置兴趣，或浏览编辑精选。</p><Link to={moreUrl}>设置兴趣 →</Link><button onClick={()=>changeTab('featured')}>浏览编辑精选</button></Empty>:<Empty title="暂无对应资料" showSymbol={false}><button onClick={()=>update({[typeKey]:null,loaded:null})}>查看全部类型</button></Empty>)}
      <div className="discovery-card-grid">{resources.slice(0,count).map(r=><ResourceCard key={r.id} resource={r} variant={app.review?'catalog':'home'} showFeaturedCover={showCatalogue} showAccessionDate={tab==='new'&&!app.review}/>)}</div>
      {count<resources.length&&<button className="load-more" onClick={()=>update({loaded:String(count+4)})}>加载更多资源</button>}</>}</section>
    <HomeActivities/>
  </div>;
}
function SearchEditor(){
  const {data,commit,notify,review}=useApp();const p=useQuery();const [loadCount,setLoadCount]=useState(0);
  const request=useRef<AbortController|null>(null);
  useEffect(()=>()=>request.current?.abort(),[]);
  async function rerun(event:React.MouseEvent,query:QueryRecord){
    if(review || query.mode!=='ai' || !query.q.trim() || event.button!==0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)return;
    event.preventDefault();
    request.current?.abort();
    const controller=new AbortController();
    request.current=controller;
    notify('AI 正在按已保存的问题重新筛选资料…');
    try{
      const interpretation=await interpretQuery(query.q,controller.signal);
      if(controller.signal.aborted)return;
      if(commit(d=>{const saved=d.savedQueries.find(x=>x.id===query.id);if(!saved)throw Error('策略已删除');saved.interpretation=interpretation;}))
        nav(patchUrl('/search/results',newSearchParams(p,!!query.q.trim()||query.rules.length>0),{q:query.q,queryId:query.id,mode:query.mode,targetProjectId:query.targetProjectId}));
    }catch(e){if(!controller.signal.aborted)notify(e instanceof Error?e.message:'DeepSeek 检索失败');}
  }
  const collection=data.resources.filter(r=>r.visibility==='public'&&isCatalogEntry(r));
  return <div className="page discovery-page catalog-search-entry" data-page-id="P02">
    <div className="catalog-entry-band"><header className="page-head"><div><h1>全站搜索</h1><p className="muted">按题名、作者、原文或图片内容检索公开资料。</p></div></header>
    <div className="catalog-query-column"><TargetContext/><SearchBox key={`${p.get('queryId')||'new'}:${loadCount}`} advanced/>
    {collection.length>0&&<nav className="catalog-entry-links" aria-label="按类型浏览馆藏"><strong>浏览馆藏</strong>{resultTypes.filter(type=>collection.some(r=>r.mediaType===type)).map(type=><Link key={type} to={patchUrl('/search/results',new URLSearchParams(),{types:type,targetProjectId:p.get('targetProjectId')})}><TypeIcon type={type} size={16}/>{mediaLabels[type]} <small>{collection.filter(r=>r.mediaType===type).length}</small></Link>)}</nav>}</div></div>
    <section className="panel strategy-list"><h2>近期检索与已保存策略</h2>{data.savedQueries.length?data.savedQueries.slice().reverse().map(query=><div className="strategy-row" key={query.id}><div><strong>{(query as NamedQuery).name||query.q||'全部公开资料'}</strong><p className="muted">{query.mode==='ai'?'AI 辅助检索':'常规检索'} · {query.rules.length} 条条件</p></div><Link className="button" onClick={e=>{if(e.button===0&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey)setLoadCount(n=>n+1);}} to={patchUrl('/search',p,{q:query.q,queryId:query.id,mode:query.mode,targetProjectId:query.targetProjectId})}>使用条件</Link><Link className="button" onClick={e=>void rerun(e,query)} to={patchUrl('/search/results',newSearchParams(p,!!query.q.trim()||query.rules.length>0),{q:query.q,queryId:query.id,mode:query.mode,targetProjectId:query.targetProjectId})}>重新检索</Link></div>):<p className="muted">还没有保存策略。可先搜索，再保存当前条件。</p>}</section>
  </div>;
}
const resultTypes = ['book','paper','image','video','article'] as const;
const resultViews = [['network','检索关系网'],['list','列表'],['grid','图文'],['grouped','归类'],['relations','主题文献关联图']] as const;
const resultSorts = [['relevance','相关度'],['new','最新入库'],['title','题名排序'],['date','原始日期（由近及远）'],['catalog','目录原顺序']] as const;
const clearFacets = {types:null, subjects:null, access:null, source:null, date:null};
const facetNames = {subjects:'主题',access:'可用范围',source:'资料来源',date:'原始日期'} as const;

function ResultGroups({resources, onType, onSubject}: {
  resources: Resource[]; onType: (type:string)=>void; onSubject: (subject:string)=>void;
}) {
  const typeCounts = new Map<string, number>();
  const subjectCounts = new Map<string, number>();
  for (const resource of resources) {
    typeCounts.set(resource.mediaType, (typeCounts.get(resource.mediaType) ?? 0) + 1);
    for (const subject of new Set(resource.subjects)) {
      subjectCounts.set(subject, (subjectCounts.get(subject) ?? 0) + 1);
    }
  }
  const ranked = [...subjectCounts].sort((a,b) => b[1]-a[1] || a[0].localeCompare(b[0], 'zh-CN'));
  const subjectButton = ([name,count]: [string,number]) =>
    <button key={name} onClick={() => onSubject(name)}>{name} <span>{count}</span></button>;
  return <div className="catalog-groups">
    <section><h3>按资料类型分布</h3>
      <div className="catalog-group-bars">{resultTypes.map(type => {
        const count = typeCounts.get(type);
        if (!count) return null;
        return <button key={type} onClick={() => onType(type)}><span><TypeIcon type={type} size={16}/>{mediaLabels[type]}</span>
          <span className="bar-track"><span style={{width: 100 * count / resources.length + '%'}}/></span>
          <strong>{count}</strong></button>;
      })}</div>
    </section>
    <section><h3>结果中的主题</h3>
      <div className="catalog-subjects">{ranked.slice(0,10).map(subjectButton)}</div>
      {ranked.length > 10 && <details className="catalog-more-subjects">
        <summary>其余 {ranked.length - 10} 个主题</summary>
        <div className="catalog-subjects">{ranked.slice(10).map(subjectButton)}</div>
      </details>}
    </section>
  </div>;
}

function Results(){
  const app=useApp(), p=useQuery();
  const filters=new URLSearchParams(p);
  for (const key of ['view','loaded',...graphParams]) filters.delete(key);
  const params=filters.toString();
  const [filtersOpen,setFiltersOpen]=useState(false);
  const [scopeOpen,setScopeOpen]=useState(false);
  const [reviewAI,setReviewAI]=useState(app.review.endsWith('ai-error'));
  const [selectionOpen,setSelectionOpen]=useState(false);
  const [recovered,setRecovered]=useState(false);
  const query=app.data.savedQueries.find(x=>x.id===p.get('queryId'));
  const queryMissing=!!p.get('queryId')&&!query;
  const phrase=(p.get('q')??query?.q??'').trim();
  const interpretation=(p.get('mode')||query?.mode)==='ai'&&query?.q.trim().toLowerCase()===phrase.toLowerCase()?query.interpretation:undefined;
  const [selected,setSelected]=useDraft<string[]>('result-selection-'+p.get('q'),app.review.endsWith('bulk')?['DEMO-TEXT','DEMO-IMAGE']:[]);
  const defaultView = topicGraphParams.some(key=>p.has(key)) ? 'relations' : phrase || query?.rules.length ? 'network' : 'list';
  const requested=p.get('view')||(app.review.endsWith('grid')?'grid':app.review.endsWith('grouped')?'grouped':defaultView);
  const view=resultViews.find(([key])=>key===requested)?.[0]??'list';
  const graphView=view==='relations';
  const sort=resultSorts.find(([key])=>key===p.get('sort'))?.[0]??'relevance';
  const source=p.get('source');
  const hasPapers=app.data.resources.some(r=>r.catalogOrigin==='local_catalog'&&localPaper(r.id));
  const hasCraft=app.data.resources.some(resource=>!!craftItem(resource));
  const hasImages=app.data.resources.some(r=>r.catalogOrigin==='local_catalog'&&r.mediaType==='image');
  const fulltext=useLocalPaperIndex(hasPapers && !queryMissing && (!source||source==='local_catalog'||source==='paper_folder'||source==='craft_folder')
    && (!!phrase||!!query?.rules.some(rule=>rule.field==='fulltext')),source);
  const catalog=useMemo(()=>searchCatalog(app.data,new URLSearchParams(params),fulltext.index),[app.data,params,fulltext.index]);
  const research=catalog.research;
  const focus=research?.intent;
  const literal=interpretation?.keywords.find(term=>phrase.includes(term));
  const papersOnly=interpretation?.types.join(',')==='paper'||p.get('types')==='paper';
  const result=!recovered&&app.review.endsWith('empty')?[]:catalog.results;
  const loaded=readCatalogCount(p.get('loaded'),12);
  const displayed=useMemo(()=>result.slice(0,loaded),[result,loaded]);
  const allPublic=app.data.resources.filter(r=>r.visibility==='public'&&isCatalogEntry(r));
  const subjects=[...new Set(allPublic.flatMap(r=>r.id===craftBookId?craftSubjects:r.subjects))].sort((a,b)=>a.localeCompare(b,'zh-CN'));
  const selectedTypes=(p.get('types')||'').split(',').filter(Boolean);
  const filterCount=selectedTypes.length+Object.keys(facetNames).filter(k=>p.get(k)).length;
  const topic=app.data.topics.find(t=>t.id===p.get('topicId'));
  const network = useMemo(() => {
    if (view !== 'network') return null;
    const criteria = new URLSearchParams(params);
    const conditions = (query?.rules || []).map((rule,i) => (i && rule.operator==='OR' ? '或' : '') + searchRuleLabel(rule));
    for (const key of ['types', ...Object.keys(facetNames)]) {
      const value = criteria.get(key);
      if (value) conditions.push(displayFilter(key,value));
    }
    if (topic) conditions.push(topicTitle(topic));
    if (interpretation?.types.length) conditions.push(interpretation.types.map(t=>mediaLabels[t as Resource['mediaType']]).join('、'));
    return buildSearchNetwork(app.data, displayed, catalog.evidence, focus||phrase, conditions);
  }, [view,params,query,topic,interpretation,app.data,displayed,catalog.evidence,phrase,focus]);
  function update(changes:Record<string,string|null>, filter=false) {
    if(!changes.view)setRecovered(true);
    if(filter&&selected.length)app.notify('筛选已更新，已保留选择。');
    nav(patchUrl('/search/results',p,filter?{loaded:null,paperRelation:null,paperFocus:null,networkRelation:null,...changes}:changes),{preserveScroll:true});
  }
  const toggleType=(type:string)=>update({types:(selectedTypes.includes(type)?selectedTypes.filter(t=>t!==type):[...selectedTypes,type]).join(',')},true);
  function browseAll() {
    setRecovered(true);setFiltersOpen(false);
    nav(patchUrl('/search/results',new URLSearchParams(),{targetProjectId:p.get('targetProjectId'),view:'list'}));
  }
  const chosen=selected.filter(id=>allPublic.some(r=>r.id===id));
  const hiddenCount=chosen.filter(id=>!displayed.some(r=>r.id===id)).length;
  const comparable=chosen.length===2&&chosen.every(id=>hasStudySource(app.data,allPublic.find(r=>r.id===id)));
  const toggle=(id:string)=>setSelected(chosen.includes(id)?chosen.filter(x=>x!==id):[...chosen,id]);
  function exportCSV() {
    const rows=allPublic.filter(r=>chosen.includes(r.id));
    download('公开资料目录.csv','\uFEFF'+[['ID','题名','类型','来源','日期','内容范围'],...rows.map(r=>[r.id,resourceTitle(r),resourceMediaLabel(r),r.provenance.sourceLabel,r.sourceDate||'未详',r.availabilityNote])].map(row=>row.map(x=>'"'+x.replaceAll('"','""')+'"').join(',')).join('\r\n'),'text/csv;charset=utf-8');
  }
  const cards=<div className={view==='grid'?'discovery-card-grid results-grid':'result-list'}>{displayed.map(r=><SearchResultCard key={r.id} resource={r} grid={view==='grid'} selected={chosen.includes(r.id)} onSelect={()=>toggle(r.id)} evidence={catalog.evidence.get(r.id)}/>)}</div>;
  return <div className="page discovery-page results-page catalog-results" data-page-id="P03">
    <header className="catalog-search-head"><h1>馆藏检索</h1><Link to={patchUrl('/search',p,{})} aria-label="修改检索策略 →">修改检索策略<ArrowRightIcon size={16} aria-hidden="true"/></Link></header>
    <TargetContext/>
    <div className="search-strip catalog-search-strip">
      <SearchBox key={(p.get('queryId')||'new')+':'+(p.get('mode')||'standard')} inlineAdvanced footer={openSave=><div className="search-secondary-actions"><button onClick={openSave}><FloppyDiskIcon size={16} aria-hidden="true"/>保存策略</button><button onClick={()=>setScopeOpen(true)}><InfoIcon size={16} aria-hidden="true"/>检索范围</button>{app.review&&<button onClick={()=>setReviewAI(!reviewAI)} aria-expanded={reviewAI}>AI 辅助理解</button>}</div>}/>
    </div>
    {research?<div className="search-interpretation research-interpretation" data-testid="gpt-search-plan">
      <strong>AI 论文筛选 · {focus}</strong>
      {!fulltext.loading && !fulltext.failed && <span>主题匹配 {research.topics} 篇 · 正文线索 {research.passages} 篇</span>}
      <small>依据 {research.reviewed} 篇论文的题名与原文节选{!papersOnly?'，其他类型按关键词匹配':''}</small>
      {!fulltext.loading && !fulltext.failed && research.discarded>0&&<small>有 {research.discarded} 条依据无法核对，已略过</small>}
      {literal&&literal.length<=24&&!query?.rules.length&&<Link to={patchUrl('/search/results',newSearchParams(p,true),{q:literal,types:'paper',mode:'standard',queryId:null,view:'list'})}>按字面查找「{literal}」</Link>}
    </div>:interpretation&&<p className="search-interpretation" data-testid="gpt-search-plan"><strong>{interpretation.kind?'AI 检索条件':'关键词检索'}</strong> {[...interpretation.keywords,...interpretation.types.map(t=>mediaLabels[t as Resource['mediaType']])].join(' · ')||'全部公开资料'}{!interpretation.kind&&<small>此结果未经过 AI 论文相关性判断</small>}</p>}
    <div className="catalog-search-layout">
      <button type="button" className="mobile-search-filters" aria-expanded={filtersOpen} aria-controls="catalog-facets" onClick={()=>setFiltersOpen(!filtersOpen)}>筛选条件{filterCount>0?'（'+filterCount+'）':''}{filtersOpen?<MinusIcon size={17} aria-hidden="true"/>:<PlusIcon size={17} aria-hidden="true"/>}</button>
      <aside className={'catalog-facets'+(filtersOpen?' is-open':'')} id="catalog-facets" aria-label="筛选条件">
        <div className="facet-heading"><h2>筛选条件</h2><button className="text-button" onClick={()=>update(clearFacets,true)}>清除筛选</button></div>
        <fieldset className="type-facets"><legend>资料类型</legend>{resultTypes.map(type=><label key={type}><input type="checkbox" checked={selectedTypes.includes(type)} onChange={()=>toggleType(type)}/><span>{mediaLabels[type]}</span><span className="facet-count">{catalog.typeCounts[type]||0}</span></label>)}</fieldset>
        <label>主题／对象<select aria-label="主题／对象" value={p.get('subjects')||''} onChange={e=>update({subjects:e.target.value},true)}><option value="">全部主题</option>{subjects.map(s=><option key={s}>{s}</option>)}</select></label>
        <label>可用范围<select aria-label="可用范围" value={p.get('access')||''} onChange={e=>update({access:e.target.value},true)}><option value="">全部范围</option><option value="file_available">有资料文件</option><option value="metadata_only">仅目录</option><option value="demo_readable">可读演示材料</option><option value="restricted">受限目录</option></select></label>
        <label>资料来源<select aria-label="资料来源" value={source||''} onChange={e=>update({source:e.target.value,...(e.target.value==='craft_folder'&&!phrase&&!p.has('sort')?{sort:'catalog'}:{})},true)}><option value="">全部来源</option><option value="center_preview">课程馆藏</option>{hasPapers&&<option value="paper_folder">论文文件夹</option>}{hasImages&&<option value="image_folder">图片文件夹</option>}{hasCraft&&<option value="craft_folder">匠韵渲彩（画集）</option>}{source==='local_catalog'&&<option value="local_catalog">本地馆藏</option>}<option value="synthetic">合成演示</option></select></label>
        <label>原始日期<select aria-label="原始日期" value={p.get('date')||''} onChange={e=>update({date:e.target.value},true)}><option value="">全部日期</option><option value="unknown">未详</option><option value="known">已有明确日期</option></select></label>
        <button className="mobile-show-results" onClick={()=>setFiltersOpen(false)}>查看 {result.length} 份结果</button>
      </aside>
      <section className="catalog-result-main" aria-label="检索结果">
        <header className="catalog-result-heading"><div><h2>{research?(papersOnly?'论文检索结果':'检索结果'):phrase?'“'+phrase+'”':source==='craft_folder'?'匠韵渲彩 · 上海地毯研究所珍藏画集':p.get('topicId')&&topic?topicTitle(topic):'全部公开资料'}</h2><span role="status" data-testid="results-count">{fulltext.loading?'正在检索资料原页…':<>共 <strong>{result.length}</strong> {research&&papersOnly?'篇论文':'份公开资料'}</>}</span></div>
          {!graphView&&<>
            <nav className="catalog-sort" aria-label="结果排序方式">
              <span>排序方式</span>
              {resultSorts.map(([key,label])=><button key={key} aria-pressed={sort===key} onClick={()=>update({sort:key,loaded:null})}>{label}</button>)}
            </nav>
            <label>排序<select aria-label="结果排序" value={sort} onChange={e=>update({sort:e.target.value,loaded:null})}>
              {resultSorts.map(([key,label])=><option key={key} value={key}>{label}</option>)}
            </select></label>
          </>}
        </header>
        <div className="active-filters">
          {selectedTypes.map(t=><button key={t} aria-label={'移除'+(mediaLabels[t as Resource['mediaType']]||t)+'筛选'} data-media={t} onClick={()=>toggleType(t)}>{mediaLabels[t as Resource['mediaType']]||t}<XIcon size={13} aria-hidden="true"/></button>)}
          {(Object.keys(facetNames) as (keyof typeof facetNames)[]).filter(k=>p.get(k)).map(k=><button key={k} onClick={()=>update({[k]:null},true)}>{facetNames[k]} · {displayFilter(k,p.get(k)||'')}<XIcon size={13} aria-hidden="true"/></button>)}
          {p.get('topicId')&&<button onClick={()=>update({topicId:null},true)}>专题 · {topic?topicTitle(topic):'专题不可用'}<XIcon size={13} aria-hidden="true"/></button>}
          {query?.rules.map((rule,i)=><span key={i} className="catalog-rule">{i>0||rule.operator==='NOT'?rule.operator+' ':''}{({title:'题名',subject:'主题',source:'来源',author:'作者／设计者',date:'日期',fulltext:'正文'} as Record<string,string>)[rule.field]} · {rule.value}</span>)}
        </div>
        <div className="catalog-view-tools"><div className="tabs channel-tabs" role="group" aria-label="结果视图">{resultViews.filter(([key])=>key!=='relations'||graphView||p.get('types')==='paper'||result.some(r=>r.catalogOrigin==='local_catalog')).map(([key,label])=><button key={key} aria-pressed={view===key} onClick={()=>update({view:key})}>{label}</button>)}</div>
          {!graphView&&displayed.length>0&&<label className="select-all"><input type="checkbox" checked={displayed.every(r=>chosen.includes(r.id))} onChange={e=>setSelected(e.target.checked?[...new Set([...chosen,...displayed.map(r=>r.id)])]:chosen.filter(id=>!displayed.some(r=>r.id===id)))}/>选择当前 {displayed.length} 份</label>}
        </div>
        <div className="catalog-selection" role="group" aria-label="批量操作" hidden={!chosen.length}><strong>已选 {chosen.length} 份</strong>
          {!graphView&&hiddenCount>0&&<span>含当前未显示的 {hiddenCount} 份</span>}<button onClick={()=>setSelectionOpen(true)}>查看选择</button><button disabled={!chosen.length} onClick={()=>setSelected([])}>清空选择</button>
          <button className="primary" onClick={()=>app.requireLogin(()=>app.commit(d=>{chosen.forEach(id=>{if(!d.personalSaves.some(s=>s.userId===d.session.userId&&s.resourceId===id))d.personalSaves.push({userId:d.session.userId!,resourceId:id,savedAt:new Date().toISOString()});});},'已保存到我的资料'))}>保存到我的资料</button>
          <button onClick={()=>app.openProjectPicker(refs(chosen))}>加入项目</button><button disabled={!comparable} onClick={()=>nav(contextUrl('/compare?left='+chosen[0]+'&right='+chosen[1]))}>对照阅读</button><button onClick={exportCSV}>导出目录 CSV</button>
          {chosen.length>0&&!comparable&&<small>对照阅读需选择两份有可读内容的资料。</small>}
        </div>
        {fulltext.failed&&<p role="status">部分逐页索引暂时无法读取，仍可查看已有资料的检索结果。 <button onClick={fulltext.retry}>重试全文检索</button></p>}
        {fulltext.loading?null:queryMissing||!result.length?<div className="catalog-empty">
          <h3>{queryMissing?'检索条件不可恢复':filterCount?'当前筛选无匹配资料':research?'暂未找到有原文依据的相关论文':'没有找到匹配的公开资料'}</h3>
          <p>{queryMissing?'这条策略没有保存在当前浏览器中。':filterCount?'试着放宽资料类型或来源，查看同一检索词的其他结果。':research?'可以调整研究对象、方法或限定条件，也可以在常规检索中查找原文用词。':'可尝试较短的题名、作者姓名，或改用资料编号。'}</p>
          <div>{queryMissing?<Link className="button" to="/search">重新构造检索</Link>:filterCount>0&&<button onClick={()=>update(clearFacets,true)}>移除筛选，保留检索词</button>}
          <button onClick={browseAll}>浏览全部公开资料</button></div>
        </div>:graphView?<LiteratureGraph source="search" resources={result} onAddToProject={app.openProjectPicker}/>:<>
          {network&&<ContextNetwork graph={network} title="检索关系网" emptyText="当前检索没有可展示的资料。" onAddToProject={app.openProjectPicker}>
            {loaded<result.length&&<div className="toolbar">
              <span>图中 {displayed.length} / {result.length} 份资料</span>
              {loaded+12<result.length&&<button onClick={()=>update({loaded:String(loaded+12)})}>再显示 12 份</button>}
              <button onClick={()=>update({loaded:String(result.length)})}>显示全部 {result.length} 份</button>
            </div>}
          </ContextNetwork>}
          {view==='grouped'&&<ResultGroups resources={result} onType={type=>update({types:type},true)} onSubject={subject=>update({subjects:subject},true)}/>}
          {cards}
          {loaded<result.length?<button className="load-more" onClick={()=>update({loaded:String(loaded+12)})}>加载更多（已显示 {displayed.length} / {result.length}）</button>:<p className="end-marker">已显示全部 {result.length} 份结果</p>}
        </>}
      </section>
    </div>
    {scopeOpen&&<Modal title="检索范围" onClose={()=>setScopeOpen(false)}><p>可按题名、作者、主题和来源检索公开资料。课程资料可检索已收录的目录与节选。</p>
      {hasPapers&&<p>论文文件夹可按原文件名和逐页文字检索，点命中页码可查看原件。扫描页使用 OCR 识别的文字。</p>}
      {hasImages&&<p>图片文件夹可按原文件名、画面内容或图版题注检索。</p>}{hasCraft&&<p>《匠韵渲彩》可按篇名、设计师、原文件名或图注检索。</p>}<button onClick={()=>setScopeOpen(false)}>关闭</button></Modal>}
    {app.review&&reviewAI&&<Modal title="AI 辅助理解" onClose={()=>setReviewAI(false)}><AIPanel resourceIds={result.map(r=>r.id)} onClose={()=>setReviewAI(false)}/></Modal>}
    {selectionOpen&&<Modal title="当前选择" onClose={()=>setSelectionOpen(false)}><p>已选择 {chosen.length} 份公开资料。</p>{chosen.length>0&&<ul className="selected-resource-list">{allPublic.filter(r=>chosen.includes(r.id)).map(r=><li key={r.id}><Link to={'/resources/'+r.id}>{resourceTitle(r)}</Link><button onClick={()=>toggle(r.id)} aria-label={'取消选择 '+resourceTitle(r)}>取消选择</button></li>)}</ul>}<div className="toolbar"><button onClick={()=>setSelectionOpen(false)}>返回检索</button><button disabled={!chosen.length} onClick={()=>setSelected([])}>清空选择</button></div></Modal>}
  </div>;
}

function Recommendations(){
  const app=useApp(), p=useQuery();
  const defaultTab=app.review.endsWith('no-interest')||app.review.endsWith('no-match')?'interest':'featured';
  const tab=recommendationTab(p.get('tab')||defaultTab);
  const typeKey=recommendationFilterKeys[tab];
  const selectedType=catalogType(p.get(typeKey));
  const loaded=readCatalogCount(p.get('loaded'),8);
  const [prefs,setPrefs]=useRecommendationPreferences(app.review);
  const [draft,setDraft]=useState(prefs);
  const [settings,setSettings]=useState(false);
  const [subjectFilter,setSubjectFilter]=useState('');
  const [staleInfo,setStaleInfo]=useState(false);
  const [prefsError,setPrefsError]=useState('');
  const [undo,setUndo]=useState<RecommendationPreferences|null>(null);
  const {results,total,typeCounts,subjects,project,source}=useMemo(()=>recommendationCatalog(app.data,{tab,type:selectedType,review:app.review,preferences:prefs}),[app.data,tab,selectedType,app.review,prefs]);
  const projects=app.data.projects.filter(item=>item.ownerId===app.data.session.userId);
  const subjectOptions=[...new Set([...subjects,...prefs.subjects])];
  const filterSubjects=source==='local_catalog'&&subjectOptions.length>20;
  const visibleSubjects=filterSubjects?subjectOptions.filter(s=>s.toLowerCase().includes(subjectFilter.trim().toLowerCase())):subjectOptions;
  const interest=tab==='interest';
  const hasInterests=!!(prefs.subjects.length||project);
  const searchUrl=patchUrl('/search/results',new URLSearchParams(),{source,access:'file_available',targetProjectId:p.get('targetProjectId')});
  function updateList(changes:Record<string,string|null>) {
    replaceDiscoveryUrl(patchUrl('/recommendations',p,changes));
  }
  function chooseTab(next:string) {
    if(next!==tab)updateList({tab:next,loaded:null});
  }
  function chooseType(type:string) {
    updateList({[typeKey]:type||null,loaded:null});
  }
  function openSettings() {
    setDraft({...prefs,projectId:project?.id||''});
    setPrefsError('');
    setSubjectFilter('');
    setSettings(true);
  }
  function persist(next:RecommendationPreferences) {
    try {
      localStorage.setItem(recommendationPreferenceKey(app.review),JSON.stringify(next));
    } catch {
      setPrefsError('偏好未保存，本地存储不可用。请重试。');
      return false;
    }
    setUndo(prefs);
    setPrefs(next);
    setPrefsError('');
    return true;
  }
  function savePreferences(){
    if(persist(draft)){
      setSettings(false);
      updateList({interestType:null,loaded:null});
      app.notify('推荐偏好已保存在本机');
    }
  }
  return <div className="page discovery-page recommendation-workspace" data-page-id="P04">
    <header className="recommendation-heading">
      <h1>资源推荐</h1>
      <div className="tabs channel-tabs recommendation-tabs" role="group" aria-label="推荐栏目">{Object.entries(recommendationTabs).map(([key,label])=><button key={key} aria-pressed={tab===key} onClick={()=>chooseTab(key)}>{label}</button>)}</div>
      <Link to={searchUrl}>检索全部馆藏 <span aria-hidden="true">→</span></Link>
    </header>
    {interest&&hasInterests&&<div className="recommendation-interests">
      <div>{!!prefs.subjects.length&&<p>研究兴趣 <strong>{prefs.subjects.join('、')}</strong></p>}{project&&<p>参考项目 <strong>{projectTitle(project)}</strong></p>}</div>
      <button onClick={openSettings}>调整兴趣</button>
    </div>}
    {!!prefs.hiddenTypes.length&&<p className="recommendation-preference-note">已隐藏{prefs.hiddenTypes.map(t=>mediaLabels[t as Resource['mediaType']]||t).join('、')}资料 <button className="text-button" onClick={()=>persist({...prefs,hiddenTypes:[]})}>恢复全部类型</button></p>}
    {tab==='interest'&&undo&&<button className="text-button preference-undo" onClick={()=>{if(persist(undo)){setUndo(null);chooseType('');}}}>撤销上次偏好修改</button>}
    {prefsError&&!settings&&<p role="alert">{prefsError}</p>}
    {(!interest||total>0)&&<div className="recommendation-filters">
      {!app.review&&<CatalogTypeFilter label={recommendationFilterNames[tab]} local={source==='local_catalog'} value={selectedType??null} counts={typeCounts} onChange={chooseType}/>}
      <p role="status">{tab==='new'&&<span>按入库日期排序</span>}{selectedType?`${results.length} / ${total} 份资料`:`共 ${total} 份资料`}</p>
    </div>}
    {app.review.endsWith('stale-resource')&&<article className="panel stale-resource"><h2>金龙牌热水瓶广告</h2><p>原件暂时无法获取，仍可查看目录。</p><Link className="button" to="/resources/I05?review=P07__source-missing">查看失效来源说明</Link><button onClick={()=>setStaleInfo(true)}>查看原推荐依据</button></article>}
    {staleInfo&&<Modal title="原推荐依据" onClose={()=>setStaleInfo(false)}><p>《金龙牌热水瓶广告》原按公开目录中的广告主题收录，当前原件已失效。</p><button onClick={()=>setStaleInfo(false)}>知道了</button></Modal>}
    {results.length>0?<><div className="recommendation-grid discovery-card-grid">{results.slice(0,loaded).map(r=><ResourceCard key={r.id} resource={r} variant={app.review?'catalog':'home'} showFeaturedCover={!app.review} showAccessionDate={!app.review&&tab==='new'} hideMetadataFooter/>)}</div>
      {loaded<results.length?<button className="load-more" onClick={()=>updateList({loaded:String(loaded+8)})}>加载更多（{loaded} / {results.length}）</button>:<p className="end-marker">已显示全部 {results.length} 份资料</p>}</>
    :interest&&!hasInterests?<Empty showSymbol={false} title="尚未设置研究兴趣"><p>选择关心的主题，或根据一个研究项目的题名和问题查找资料。</p><button onClick={openSettings}>调整兴趣</button></Empty>
    :<Empty showSymbol={false} title={selectedType?'这一类型暂无资料':interest?'此兴趣范围暂无匹配资料':'当前范围暂无资料'}>{selectedType?<button onClick={()=>chooseType('')}>查看全部类型</button>:interest?<button onClick={()=>chooseTab('featured')}>浏览编辑精选</button>:<Link to={searchUrl}>前往馆藏检索</Link>}</Empty>}
    {settings&&<Modal title="研究兴趣设置" onClose={()=>setSettings(false)}>
      <fieldset className="interest-field"><legend>主题／研究对象</legend>
        {filterSubjects&&<input type="search" aria-label="查找兴趣主题" placeholder="查找主题，如月份牌" value={subjectFilter} onChange={e=>setSubjectFilter(e.target.value)}/>}
        <div className={'interest-options'+(filterSubjects?' local-subjects':'')}>{visibleSubjects.map(s=><label key={s}><input type="checkbox" checked={draft.subjects.includes(s)} onChange={e=>setDraft({...draft,subjects:e.target.checked?[...draft.subjects,s]:draft.subjects.filter(x=>x!==s)})}/>{s}</label>)}</div>
        {!visibleSubjects.length&&<p>没有匹配的主题</p>}
      </fieldset>
      <label>参考项目（可选）<select value={draft.projectId} onChange={e=>setDraft({...draft,projectId:e.target.value})}><option value="">不参考项目</option>{projects.map(item=><option key={item.id} value={item.id}>{projectTitle(item)}</option>)}</select></label>
      <p className="muted">选中项目后，将在本机用它的题名和研究问题匹配馆藏。</p>
      {prefsError&&<p role="alert">{prefsError}</p>}<div className="toolbar"><button onClick={()=>setDraft({subjects:[],hiddenTypes:[],projectId:''})}>清空设置草稿</button><button onClick={()=>setSettings(false)}>取消</button><button className="primary" onClick={savePreferences}>确认保存偏好</button></div>
    </Modal>}
  </div>;
}
function ResourcePreview({resource}:{resource:Resource}){
  const{data}=useApp();const content=data.contents.find(c=>c.resourceId===resource.id);
  if(!content)return <div className="detail-placeholder"><span className="placeholder-icon" aria-hidden="true">▤</span><strong>原件未提供</strong><p>当前仅有{resourceMediaLabel(resource)}目录记录</p><small>此区域为线框占位，不是史料原图</small></div>;
  if(content.kind==='text')return <div className="detail-text-preview"><div className="tag">合成阅读测试文本</div><h3>正文片段预览</h3>{content.paragraphs.slice(0,2).map(p=><p key={p.id}>{p.text}</p>)}<small>{content.paragraphs.length} 个可定位段落 · 无原始印刷页码</small></div>;
  if(content.kind==='image')return <div className="detail-image-preview"><p>{content.label}</p><svg viewBox={`0 0 ${content.width} ${content.height}`} role="img" aria-label={content.label}><rect width={content.width} height={content.height} fill="#fafafa" stroke="#555"/>{content.shapes.map((s,i)=><g key={i}><rect x={s.x} y={s.y} width={s.width} height={s.height} fill="#eee" stroke="#777"/><text x={s.x+s.width/2} y={s.y+s.height/2} textAnchor="middle" fill="#222" fontSize="28">{s.label}</text></g>)}</svg><p className="muted">不是广告原图 · 可在阅读器中选区</p></div>;
  return <div className="detail-timeline-preview"><span className="tag">合成时间轴</span><h3>观察过程 / {content.durationSec} 秒</h3><p>{content.warning}</p>{content.segments.map(s=><div key={s.startSec} className="timeline-segment"><strong>{s.startSec}—{s.endSec}s</strong><p>{s.text}</p></div>)}</div>;
}
function ResourceDetail(){
  const app=useApp(),loc=useLocation(),p=useQuery();let id=decodeURIComponent(loc.pathname.split('/')[2]||'');
  if(app.review.startsWith('P07__synthetic-'))id='DEMO-'+app.review.split('synthetic-')[1].toUpperCase();if(app.review==='P07__restricted')id='DEMO-RESTRICTED';
  const r=app.data.resources.find(r=>r.id===id);const [feedback,setFeedback]=useState(false);const [body,setBody]=useDraft('feedback-'+id,'');const [tab,setTab]=useState('range');
  if(!r||r.visibility==='private'&&r.ownerId!==app.data.session.userId)return <div className="page" data-page-id="P07"><Empty title="资料不存在或无权查看"><p>私有资料需要对应的本地演示会话。当前不展示其题名和内容。</p><Link to="/search">返回公开搜索</Link>{!app.data.session.userId&&<button onClick={()=>app.requireLogin(()=>undefined)}>本地演示登录后重试</button>}</Empty></div>;
  const image=localImageMedia(r);
  const item=image||featuredMaterial(r);
  const pdf=coursePdf(r);
  const local=localPaper(r.id);
  const isBook=r.id===craftBookId;
  const collection=craftItem(r);
  const caj=local?.filename.toLowerCase().endsWith('.caj')?paperFiles+encodeURIComponent(local.id)+'.caj':undefined;
  const requestedPage=Number(p.get('page'));
  const page=Number.isInteger(requestedPage)&&requestedPage>=1&&requestedPage<=(pdf?.source.pageCount??0)?requestedPage:1;
  const paperView=local?'pdf':paperViewFromQuery(p);
  function showPaperView(view:PaperView) {
    const url=patchUrl(loc.pathname,p,{view});
    history.replaceState(history.state,'',browserHref(url));
    window.dispatchEvent(new PopStateEvent('popstate',{state:{internal:true}}));
  }
  function showPage(nextPage:number) {
    if(nextPage===page)return;
    const url=patchUrl(loc.pathname,p,{page:String(nextPage),view:r?.mediaType==='paper'?paperView:null});
    history.replaceState(history.state,'',browserHref(url));
    window.dispatchEvent(new PopStateEvent('popstate',{state:{internal:true}}));
  }
  const missing=app.review==='P07__source-missing';const readable=!missing&&hasStudySource(app.data,r);
  const saved=app.data.personalSaves.some(x=>x.resourceId===r.id&&x.userId===app.data.session.userId);const content=app.data.contents.find(c=>c.resourceId===r.id);
  const related=app.data.resources.filter(x=>x.id!==r.id&&x.visibility==='public'&&isCatalogEntry(x)&&x.subjects.some(s=>r.subjects.includes(s))).slice(0,3);
  const readUrl=patchUrl('/resources/'+encodeURIComponent(r.id)+'/read',p,{page:pdf?String(page):null,view:r.mediaType==='paper'?paperView:null,projectId:p.get('projectId')||p.get('targetProjectId'),ctx:null,anchorId:null,tab:null,bookRelation:null});
  return <div className="page discovery-page resource-detail" data-page-id="P07" data-resource-id={r.id} data-media={r.mediaType}><div className="detail-breadcrumb"><button className="text-button" onClick={()=>returnTo('/search/results')}>← 返回来源页面</button></div><div className="page-head"><div><div className="toolbar"><span className="tag media-type"><TypeIcon type={r.mediaType} size={16}/>{resourceMediaLabel(r)}</span>{r.isDemo&&<span className="tag">合成演示 · 非史料</span>}{r.visibility==='private'&&<span className="tag">仅本地个人可见</span>}{!isBook&&<span className="muted">记录编号 {r.id}</span>}</div><h1>{resourceTitle(r)}</h1></div>
    <div className="toolbar detail-access-actions">
      {readable&&<Link className="button primary detail-reader-entry" to={readUrl}><WorkspaceIcon name="book" size={17}/>进入精读</Link>}
      {local&&pdf&&!isBook&&<a className="button" href={pdf.file+'#page='+page} target="_blank" rel="noreferrer">{local.pdfCache?'打开阅读版 PDF':'打开原始 PDF'} ↗</a>}
      {isBook&&pdf&&<a className="button" href={pdf.file} download={craftTitle+'.pdf'}>下载整本 PDF</a>}
      {caj&&<a className="button" href={caj} download={local?.filename.split('/').pop()}>下载 CAJ 原件</a>}
      {item&&<FeaturedLinks item={item}/>}
    </div>
    </div>
    <div className="detail-actions toolbar"><div className="toolbar"><button title="保存到全部资料，暂不分类" data-testid={'save-resource-'+r.id} onClick={()=>app.saveResource(r.id)}><WorkspaceIcon name={saved?'check':'library'} size={17}/>{saved?'已保存到我的资料':'保存到我的资料'}</button><button title="选择收藏夹分类整理，资料也会出现在全部资料中" onClick={()=>app.openCollectionPicker(refs([r.id]))}><WorkspaceIcon name="folder" size={17}/>加入收藏夹</button><button data-testid={'add-to-project-'+r.id} onClick={()=>app.openProjectPicker(refs([r.id]))}><WorkspaceIcon name="plus" size={17}/>加入项目</button></div><div className="toolbar detail-secondary-actions"><button onClick={()=>setFeedback(true)}><InfoIcon size={17} aria-hidden="true"/>反馈资料问题</button></div></div>
    {isBook && readable ? <CraftBookPanel book={r} page={requestedPage===page?page:undefined}/> : <>
    <div className="resource-detail-grid"><section className="panel detail-media">{missing?<Empty title="来源暂时失效"><p>当前无法定位可读内容。记录级信息保留；未显示替代原文。</p></Empty>:local&&pdf?<PdfReader file={pdf.file} title={r.title} initialPage={page} onPageChange={showPage}/>:item?<FeaturedMedia item={item} initialPage={page} onPageChange={showPage} paperView={paperView} onPaperViewChange={showPaperView}/>:<ResourcePreview resource={r}/>}</section><section className="panel detail-metadata"><h2>编目说明</h2>{r.description&&<p>{r.description}</p>}<dl><dt>记录版本</dt><dd>{r.versionId}</dd>{!!local?.designers?.length&&<><dt>图案设计者</dt><dd>{local.designers.join('、')}</dd></>}<dt>作者／机构</dt><dd>{r.authors?.join('、')||'未详，待核实'}</dd><dt>原始日期</dt><dd>{r.sourceDate||'未详'}<small>{r.dateNote}</small></dd><dt>来源</dt><dd>{item && !pdf?<a href={item.file} target="_blank" rel="noreferrer">{r.provenance.sourceLabel} ↗</a>:r.provenance.sourceLabel}{r.provenance.sourcePage?`，第 ${r.provenance.sourcePage} 页`:''}</dd>{collection&&<><dt>所属画集</dt><dd><Link to={craftCollectionUrl}>匠韵渲彩 · 浏览整册 ↗</Link></dd></>}<dt>主题标签</dt><dd>{r.subjects.length?r.subjects.map(s=><span key={s} className="tag">{s}</span>):'未标注'}</dd><dt>获取范围</dt><dd>{r.availabilityNote}</dd><dt>授权情况</dt><dd>{local?'未核实':item?item.source.license:r.rightsStatus==='synthetic_demo'?'仅为合成演示，不代表真实原件授权':'未核实；本原型不提供原件下载'}</dd><dt>识别／转写</dt><dd>{local?'按原文件分页显示':r.mediaType==='paper'?'按原页整理的文字节选，可与 PDF 原页对照':item?'原始资料预览':r.isDemo?'任务包合成内容，非 OCR 识别结果':'未读取原件，无 OCR 或全文转写'}</dd></dl></section></div>
    <section className="panel detail-sections"><div className="tabs channel-tabs">{[['range','目录与可读范围'],['related','相关资料'],['source','来源与处理说明']].map(([v,l])=><button key={v} aria-pressed={tab===v} onClick={()=>setTab(v)}>{l}</button>)}</div>{tab==='range'?<><h2>当前可以查看什么</h2>{(item||local)?<p>{r.availabilityNote}</p>:content&&readable?<p>{content.kind==='text'?`${content.paragraphs.length} 个合成段落，可逐段定位和创建笔记。`:content.kind==='image'?`合成画面 ${content.width} × ${content.height}，可保存归一化选区。`:`${content.durationSec} 秒模拟时间轴，可选择起止时间。没有真实视频文件。`}</p>:<p>本任务包仅附目录记录；原目录、页序、正文和实际尺寸未提供。不依据题名生成全文、摘要或历史引文。</p>}</>:tab==='source'?<><h2>来源追溯</h2><p>{r.provenance.note||r.provenance.sourceLabel}</p><p>来源类型：{collection?'匠韵渲彩画集':image?'图片文件夹':local?'论文文件夹':item?'文献研究中心课程资料包':r.provenance.kind==='synthetic'?'任务包合成':r.provenance.kind==='user_input'?'用户本地输入':'课程资料目录摘录'}；原记录不可在本界面改写。研究者的判断应保存为独立笔记。</p></>:<><ResourceRelations id={r.id}/><h2>相同主题标签的资料</h2><p className="muted">仅以元数据标签匹配，不表示已证实的历史联系。</p><div className="discovery-card-grid detail-related-grid">{related.map(x=><ResourceCard key={x.id} resource={x} variant="home" showFeaturedCover/>)}</div></>}</section>
    </>}
    {feedback&&<Modal title="资料问题反馈草稿" onClose={()=>setFeedback(false)}><p>无后台反馈接口。下方仅保存为你下载的草稿，不会对外提交。</p><label>问题说明<textarea value={body} onChange={e=>setBody(e.target.value)} rows={6}/></label><div className="toolbar"><button onClick={()=>setFeedback(false)}>取消并保留草稿</button><button disabled={!body.trim()} onClick={()=>download(r.id+'-反馈草稿.md',`# 资料反馈草稿（未提交）\n\n记录：${r.id}\n题名：${resourceTitle(r)}\n来源：${r.provenance.sourceLabel}\n\n${body}`,'text/markdown;charset=utf-8')}>下载反馈草稿</button></div></Modal>}
  </div>;
}
export default function Discovery({pageId}:{pageId:string}) {
  const pages:Record<string,React.ComponentType>={P01:Home,P02:SearchEditor,P03:Results,P04:Recommendations,P05:EventList,P06:EventDetail,P07:ResourceDetail};const Page=pages[pageId];return Page?<Page/>:<Empty title="页面不存在"/>;
}
