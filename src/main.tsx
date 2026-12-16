import {browserHref} from './routing';
import {legacyCraftUrl} from './craft-book-migration';
import {legacyProjectNetworkUrl,literatureGraphUrl} from './workbench-navigation';
import React,{lazy,Suspense,useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {AppProvider,useApp} from './store';
import {Link,useLocation,Empty,Modal,nav,returnPath} from './ui';
import Discovery from './Discovery';
import Personal,{WorkbenchLibrary} from './Personal';
import Reader,{Compare} from './Reader';
import SiteHeader from './SiteHeader';
import routes from '../contracts/routes.json';
import cases from '../contracts/review_cases.json';
import './style.css';
import './visual.css';
import './personal-visual.css';
import './workspace-visual.css';
import './figma-layout.css';
import './PdfReader.css';
import './ReaderLayout.css';
import './BoardRefinement.css';
import './BoardConnections.css';
import './SearchWorkspace.css';
import './Recommendations.css';
import './ResearchChat.css';
import './KnowledgeWorkspace.css';
import './HomeLayout.css';
import './HomeResourceCard.css';
import './SiteTheme.css';
import './SiteHeader.css';

const Board=lazy(()=>import('./Board'));
const KnowledgeWorkspace=lazy(()=>import('./KnowledgeWorkspace'));

function Review(){const {reset}=useApp();return <div className="page review-page"><div className="page-head"><div><span className="eyebrow">原型评审工具 / 非产品导航</span><h1>页面与关键状态</h1><p>16 类主体页面 · 90 个隔离场景。评审操作仅存于独立会话，退出后恢复默认资料。</p></div><a className="button primary" href={browserHref('/')}>退出评审，返回首页</a></div><div className="notice">本地模拟：登录、AI 与失败情境；不连接云端或机构。默认数据重置需二次确认。<button onClick={reset}>重置默认演示数据</button></div><div className="review-grid">{routes.pages.map(p=><section className="panel" key={p.id}><span className="eyebrow">{p.id} · {p.shell}</span><h2>{p.name}</h2><Link className="button" to={p.example}>打开默认页面</Link><div className="review-states">{cases.cases.filter(c=>c.pageId===p.id).map(c=><a key={c.id} href={browserHref(reviewUrl(c.baseUrl,c.id))}>{c.state} ↗</a>)}</div></section>)}</div></div>}
function reviewUrl(base:string,id:string){const u=new URL(base,location.origin);u.searchParams.set('review',id);return u.pathname+u.search;}
function App(){
  const [about,setAbout]=useState(false);
  const loc=useLocation();
  const {data,commit,requireLogin,error,review,reviewState}=useApp();
  const path=loc.pathname;
  const origin=path===literatureGraphUrl?new URL(returnPath('/'),window.location.origin).pathname:undefined;
  const redirect=legacyCraftUrl(path,loc.search)??legacyProjectNetworkUrl(path,loc.search,origin);
  useEffect(()=>{
    if(redirect)nav(redirect,{replace:true,preserveScroll:true});
  },[redirect]);
  if(redirect)return null;
  let pageId='';if(path==='/')pageId='P01';
  else if(path==='/search')pageId='P02';
  else if(path==='/search/results')pageId='P03';
  else if(path==='/recommendations')pageId='P04';
  else if(path==='/topics')pageId='P05';
  else if(path.startsWith('/topics/'))pageId='P06';
  else if(/^\/resources\/[^/]+\/read$/.test(path))pageId='P08';
  else if(path.startsWith('/resources/'))pageId='P07';
  else if(path==='/compare')pageId='P09';
  else if(path==='/me/library')pageId='P10';
  else if(path==='/me/notes')pageId='P11';
  else if(path.startsWith('/me/notes/'))pageId='P12';
  else if(path===literatureGraphUrl)pageId='literature';
  else if(path==='/me/projects')pageId='P13';
  else if(/^\/me\/projects\/[^/]+\/archive$/.test(path))pageId='P14';
  else if(/^\/me\/projects\/[^/]+\/plan$/.test(path))pageId='P15';
  else if(path.startsWith('/me/workspace/'))pageId='workspace';
  else if(path==='/me/import')pageId='P16';
  const needsLogin=path.startsWith('/me/');
  const workbenchIndex=pageId==='P13'||pageId==='P10'||pageId==='literature';
  const desk=!!data.session.userId&&(workbenchIndex||['P14','P15','workspace'].includes(pageId));
  const showSiteNav=!desk||workbenchIndex;
  const content=path==='/__review'?<Review/>:needsLogin&&!data.session.userId?<Empty title="进入你的研究空间"><p>此处使用本地演示身份，不需要真实账号或密码。登录后继续打开当前页面。</p><button className="primary" onClick={()=>requireLogin(()=>{})}>本地演示登录并继续</button><Link to="/search">继续公开检索</Link></Empty>:['P01','P02','P03','P04','P05','P06','P07'].includes(pageId)?<Discovery pageId={pageId}/>:pageId==='P08'?<Reader/>:pageId==='P09'?<Compare/>:pageId==='P14'?<Board/>:pageId==='P10'?<WorkbenchLibrary/>:pageId==='workspace'||pageId==='P13'||pageId==='literature'?null:pageId?<Personal pageId={pageId}/>:<Empty title="页面未找到"><Link to="/">返回首页</Link></Empty>;
  const page=<React.Fragment key={pageId+':'+path+':'+review}>{content}</React.Fragment>;
  return <>
    {showSiteNav&&<SiteHeader path={path} compact={['P08','P09','P12'].includes(pageId)}/>}
    {review&&<div className="review-banner">隔离评审：{review} · {reviewState==='save-error'?'可尝试写入验证失败保留草稿':'不影响默认保存数据'}<a href={browserHref('/__review')}>评审目录</a><a href={browserHref(path)}>退出此场景</a></div>}{error&&<div className="global-error" role="status">{error}</div>}
    <main data-page-id={pageId||'review'} className={desk?'desk-host':undefined}>
      {desk?<Suspense fallback={<p className="desk-loading" role="status">正在打开工作区…</p>}><KnowledgeWorkspace key={data.session.userId+':'+review} screen={pageId}>{page}</KnowledgeWorkspace></Suspense>:page}
    </main>
    {showSiteNav&&<footer className="site-footer"><span>文献研究中心 <button className="text-button service-about" onClick={()=>setAbout(true)}>演示说明</button></span><span>从一份资料，开始研究</span></footer>}
    {about&&<Modal title="本地演示说明" onClose={()=>setAbout(false)}><p>研究资料和笔记保存在本机。AI 检索和公开馆藏的阅读问答使用 DeepSeek，评审场景使用模拟数据。合成材料已在对应资料中标明，不作为史料使用。</p><p>{data.session.userId?'当前使用演示用户，可保存本机资料、笔记与项目。':'当前为访客，可检索和阅读公开目录。'}</p><div className="actions"><button onClick={()=>setAbout(false)}>返回页面</button><button onClick={()=>{if(data.session.userId){if(commit(d=>{d.session.userId=null},'已切换为访客'))setAbout(false);}else{setAbout(false);requireLogin(()=>{});}}}>{data.session.userId?'退出演示登录':'本地演示登录'}</button></div></Modal>}
  </>;
}
class Boundary extends React.Component<{children:React.ReactNode},{error:string}>{state={error:''};static getDerivedStateFromError(error:Error){return {error:error.message}}render(){return this.state.error?<div className="page"><h1>页面未能加载</h1><p>{this.state.error}</p><a href={browserHref('/')}>返回首页</a><p>已保存的数据未清除。</p></div>:this.props.children}}
createRoot(document.getElementById('root')!).render(<Boundary><AppProvider><App/></AppProvider></Boundary>);
