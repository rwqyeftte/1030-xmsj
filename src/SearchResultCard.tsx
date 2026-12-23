import {localImageMedia} from './local-images';
import {craftBookId, craftPages} from './craft-book';
import {BookCover} from './BookCover';
import {TypeIcon} from './NetworkIcons';
import {BookOpenIcon} from '@phosphor-icons/react/BookOpen';
import {FolderSimpleIcon} from '@phosphor-icons/react/FolderSimple';
import {FolderSimplePlusIcon} from '@phosphor-icons/react/FolderSimplePlus';
import {localPaper,localPaperCover} from './local-papers';
import type {Resource} from '../contracts/domain';
import {featuredMaterial,hasStudySource} from './featured';
import {resourceCode,resourceMediaLabel,resourceDateLabel,resourceTitle} from './presentation';
import {searchHitUrl, type SearchEvidence} from './search';
import {useApp} from './store';
import {Link,ResourcePreview} from './ui';
import './SearchResultCard.css';

type Props = {
  resource:Resource;
  grid:boolean;
  selected?:boolean;
  onSelect?:()=>void;
  evidence?:SearchEvidence;
};

function HitText({text,terms}:{text:string;terms:string[]}) {
  const tokens=[...new Set(terms.filter(Boolean))].sort((a,b)=>b.length-a.length);
  if (!tokens.length) return <>{text}</>;
  const escaped=tokens.map(term=>term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
  const pieces=text.split(new RegExp('('+escaped.join('|')+')','giu'));
  return <>{pieces.map((piece,i)=>i%2?<mark key={i}>{piece}</mark>:piece)}</>;
}

export default function SearchResultCard({resource,grid,selected,onSelect,evidence}:Props) {
  const app=useApp();
  const item=localImageMedia(resource)||featuredMaterial(resource);
  const paper=localPaper(resource.id);
  const title=resourceTitle(resource);
  const code=resourceCode(resource);
  const cover=paper?localPaperCover(paper):item?.image;
  const path='/resources/'+encodeURIComponent(resource.id);
  const readable=hasStudySource(app.data,resource);
  const collected=app.data.collections.some(c=>c.ownerId===app.data.session.userId&&c.members.some(m=>m.kind==='resource'&&m.id===resource.id));
  const terms=evidence?.terms??[];
  const page=evidence?.page;
  const album=resource.id===craftBookId;
  const hitUrl=readable ? searchHitUrl(resource,evidence) : undefined;
  const hasLocation=!!hitUrl;
  const readUrl=hitUrl || path+'/read';
  const edition=paper?paper.pageCount+' 页':item?.source.pageCount ? item.source.pageCount+' 页节选'
    :item?.source.durationSec ? item.source.durationSec+' 秒节选' : undefined;
  const access=resource.access==='restricted'?'访问受限':readable?'可精读':'仅目录';
  const journal=!paper&&resource.mediaType==='paper'?resource.provenance.sourceLabel.split(' · ')[0]:null;
  const typeLabel=resourceMediaLabel(resource)+(paper?'':'资料');
  const [subject,...remaining]=resource.subjects;
  const metadata=[resource.authors?.join('、'),journal||remaining.join(' / '),
    !journal&&resource.sourceDate?resourceDateLabel(resource):null].filter((v):v is string=>!!v);
  const visibleFields=[title,typeLabel,code,subject||'',...metadata].map(value=>value.toLowerCase());
  const needsExcerpt=hasLocation||terms.some(term=>!visibleFields.some(value=>value.includes(term.toLowerCase())));
  const summary=needsExcerpt?evidence?.text:(paper?.materialNote||item?.source.description);
  const ref={kind:'resource' as const,id:resource.id};

  return <article className={'search-record '+(grid?'search-record-grid':'search-record-list')} data-media={resource.mediaType} data-selected={selected||undefined} data-testid={'resource-card-'+resource.id} data-resource-id={resource.id}>
    {cover&&<figure className="search-record-cover">
      {album?<BookCover/>:<img src={cover} alt={item?.source.imageAlt||title+' · 原文第 1 页'} loading="lazy" decoding="async"/>}
    </figure>}
    <div className="search-record-content">
      <div className="search-record-register">
        <span className="search-record-type"><TypeIcon type={resource.mediaType}/><span><HitText text={typeLabel} terms={terms}/></span></span>
        {evidence?.relevance&&<span className="search-record-relevance">{evidence.relevance==='topic'?'主题匹配':'正文线索'}</span>}
        {!album&&<span className="search-record-code"><HitText text={code} terms={terms}/></span>}
        {edition&&<span>{edition}</span>}
        {resource.isDemo&&<span>练习材料</span>}
        {(!readable||!item)&&<span>{access}</span>}
        {onSelect&&<label className="search-record-select">
          <input type="checkbox" checked={selected} onChange={onSelect} aria-label={'选择 '+title}/>
        </label>}
      </div>
      <h3 className="search-record-title"><Link to={path}><HitText text={title} terms={terms}/></Link></h3>
      {(subject||metadata.length>0)&&<p className="search-record-metadata">
        {subject&&<span className="search-record-subject"><HitText text={subject} terms={terms}/></span>}
        {metadata.map((value,i)=><span key={i}><HitText text={value} terms={terms}/></span>)}
      </p>}
      {evidence?.reason&&<p className="search-record-reason"><strong>AI 判断</strong>{evidence.reason}</p>}
      {summary&&<p className={'search-record-summary'+(evidence?.reason?' search-record-excerpt':'')}>
        {album&&page&&<span className="craft-hit-section">{craftPages[page-1]?.section}　</span>}
        <HitText text={summary} terms={terms}/>
        {hasLocation&&<Link to={readUrl} data-testid="search-hit-source">{page?(paper?'查看原文第 ':'查看节选第 ')+page+' 页':'查看原文段落'}</Link>}
      </p>}
      {album&&evidence?.otherPages?.length&&<details className="craft-hits">
        <summary>另有 {evidence.otherPages.length} 页匹配</summary>
        {evidence.otherPages.map(n=><Link key={n} to={path+'/read?page='+n+'&view=pdf'}>
          第 {n} 页 · {craftPages[n-1].title}
        </Link>)}
      </details>}
      <div className="search-record-actions">
        <ResourcePreview resource={resource} initialPage={album||evidence?.relevance?page:undefined}/>
        {readable&&<Link className="search-record-read" to={readUrl}><BookOpenIcon size={16} aria-hidden="true"/>进入精读</Link>}
        <button aria-label={'将 '+title+' 加入收藏夹'} onClick={()=>app.openCollectionPicker([ref])}><FolderSimpleIcon size={16} aria-hidden="true"/>{collected?'已收藏':'收藏'}</button>
        <button data-testid={'add-to-project-'+resource.id} onClick={()=>app.openProjectPicker([ref])}><FolderSimplePlusIcon size={16} aria-hidden="true"/>加入项目</button>
      </div>
    </div>
  </article>;
}
