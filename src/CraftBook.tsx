import {useState} from 'react';
import type {Resource} from '../contracts/domain';
import {craftBookPath, craftCover, craftOriginalPageUrl, craftPages, craftSections} from './craft-book';
import {BookCover} from './BookCover';
import {Link, useQuery} from './ui';
import ResourceRelations from './ResourceRelations';
import './CraftBook.css';

function Contents({page}: {page?: number}) {
  const query=useQuery();
  const projectId=query.get('projectId') || query.get('targetProjectId');
  const [expanded,setExpanded]=useState(page ? craftPages[page-1]?.section : undefined);
  const address=(order:number)=>{
    const params=new URLSearchParams({page:String(order),view:'pdf'});
    if(projectId)params.set('projectId',projectId);
    return craftBookPath+'/read?'+params;
  };
  return <nav className="craft-contents" aria-label="画集目录">
    {craftSections.map(({name,pages})=>{
      const first=pages[0], last=pages[pages.length-1];
      const open=expanded===name;
      const subject=name==='卷首'?'封二与扉页':name==='卷末'?'编制人员与封三':first.title;
      return <div className="craft-section" key={name}>
        <button type="button" className="craft-section-heading" aria-expanded={open}
          onClick={()=>setExpanded(open ? undefined : name)}>
          <strong>{name}</strong><span>{subject}</span>
          <small>{first.order}–{last.order} 页</small><span aria-hidden="true">{open?'−':'＋'}</span>
        </button>
        {open&&<ol start={first.order}>
          {pages.map(plate=><li key={plate.id}>
            <Link to={address(plate.order)} aria-current={plate.order===page?'page':undefined}>
              <span>{plate.order}</span>{plate.title}
            </Link>
          </li>)}
        </ol>}
      </div>;
    })}
  </nav>;
}

export function CraftBookPanel({book,page}: {book:Resource; page?:number}) {
  const query=useQuery();
  const related=query.get('tab')==='related'||query.has('bookRelation');
  const selected=page && craftPages[page-1];
  function tabPath(showRelations:boolean){
    const params=new URLSearchParams(query);
    params.delete('bookRelation');
    if(showRelations)params.set('tab','related');
    else params.delete('tab');
    return craftBookPath+(params.size?'?'+params:'');
  }
  return <div className="craft-volume">
    <div className="craft-front">
      <Link className="craft-cover-link" to={'/resources/'+craftCover.id+'/read'} aria-label="查看完整书封">
        <BookCover fullSize/>
      </Link>
      <Link to={'/resources/'+craftCover.id+'/read'}>查看完整书封 ↗</Link>
    </div>
    <section className="craft-info">
      <p className="craft-imprint">{book.authors?.join('、')} 编　·　{book.sourceDate} 年　·　{craftPages.length} 页</p>
      <p>{book.description}</p>
      <nav className="craft-tabs" aria-label="画集资料">
        <Link to={tabPath(false)} preserveContext={false} aria-current={!related?'page':undefined}>目录</Link>
        <Link to={tabPath(true)} preserveContext={false} aria-current={related?'page':undefined}>相关资料</Link>
      </nav>
      {related ? <ResourceRelations id={book.id}/> : <>
        {selected&&<div className="craft-position">
          <Link to={craftBookPath+'/read?page='+selected.order}>第 {selected.order} 页 · {selected.title} ↗</Link>
          <a href={craftOriginalPageUrl(selected.order)} target="_blank" rel="noreferrer">本页原件 ↗</a>
        </div>}
        <Contents key={page} page={page}/>
      </>}
    </section>
  </div>;
}
