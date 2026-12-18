import Icon from './WorkspaceIcon';
import {TypeIcon} from './NetworkIcons';
import {localImageMedia} from './local-images';
import {Link} from './ui';
import {useMemo,useState} from 'react';
import type {DragEvent} from 'react';
import type {AppData, BoardNode, ObjectRef, Resource} from '../contracts/domain';
import {ImageArtwork,type ImageContent} from './ImageReader';
import {featuredMaterial} from './featured';
import {useImageSource} from './image-source';
import {noteLinkLabel,resourceTitle} from './presentation';
import {boardShelfMaterials,boardTextPreview,type MaterialScope} from './board-materials';
export {materialInfo,sourceExcerpt} from './board-materials';
import './BoardMaterials.css';

export const materialDragType='application/x-literature-board-material';

export function MaterialImage({resource,diagram}:{resource:Resource;diagram?:ImageContent}) {
  const source=useImageSource(resource.id);
  const item=localImageMedia(resource)||featuredMaterial(resource);
  const src=item?.image || source.url;
  if (!src && diagram && resource.isDemo && resource.access==='demo_readable') {
    return <svg className="board-material-image" viewBox={`0 0 ${diagram.width} ${diagram.height}`}
      role="img" aria-label={diagram.label}><ImageArtwork content={diagram}/></svg>;
  }
  if (!src) return null;
  return <img className="board-material-image" src={src} alt={item?.source.imageAlt||resourceTitle(resource)}
    draggable={false} loading="lazy" decoding="async"/>;
}

type Props={
  data:AppData; projectId:string; nodes:BoardNode[]; readonly:boolean; onClose:()=>void;
  onPlace:(ref:ObjectRef)=>void; onDrag:(ref:ObjectRef|null)=>void;
};

export default function BoardMaterials({data,projectId,nodes,readonly,onClose,onPlace,onDrag}:Props) {
  const [scope,setScope]=useState<MaterialScope>('resources');
  const [query,setQuery]=useState('');
  const term=query.normalize('NFKC').trim().toLocaleLowerCase();
  const materials=useMemo(()=>boardShelfMaterials(data,projectId),[data,projectId]);
  const matches=materials.filter(item=>item.searchText.normalize('NFKC').toLocaleLowerCase().includes(term));
  const resources=matches.filter(item=>item.ref.kind==='resource');
  const excerpts=matches.filter(item=>item.ref.kind!=='resource');
  const items=scope==='resources'?resources:excerpts;
  const other=scope==='resources'?excerpts:resources;

  function startDrag(event:DragEvent<HTMLElement>,ref:ObjectRef) {
    event.dataTransfer.effectAllowed='move';
    event.dataTransfer.setData(materialDragType,ref.kind+':'+ref.id);
    event.dataTransfer.setDragImage(event.currentTarget,0,0);
    onDrag(ref);
  }

  return <aside className="board-material-library" aria-label="资料与摘录" data-testid="project-members" id="board-material-library">
    <header><h2>资料与摘录</h2><button type="button" onClick={onClose} aria-label="收起资料与摘录"><Icon name="close" size={17}/></button></header>
    <label className="board-material-search">
      <Icon name="search" size={16}/>
      <input type="search" placeholder="搜索资料与摘录" aria-label="搜索资料与摘录" value={query} onChange={event=>setQuery(event.target.value)}/>
    </label>
    <div className="board-library-scopes" role="group" aria-label="材料类型">
      <button type="button" aria-pressed={scope==='resources'} onClick={()=>setScope('resources')}>资料</button>
      <button type="button" aria-pressed={scope==='excerpts'} onClick={()=>setScope('excerpts')}>摘录</button>
    </div>
    <div className="board-material-list">
      {[true,false].map(project=>{
        const group=items.filter(item=>item.project===project);
        if(!group.length)return null;
        return <section className="board-shelf-section" key={String(project)}>
          <h3>{project?'本项目':scope==='resources'?'其他已存资料':'其他摘录与笔记'}</h3>
          {group.map(item=>{
            const placed=nodes.some(node=>node.ref.kind===item.ref.kind&&node.ref.id===item.ref.id);
            const image=item.resource && (item.resource.mediaType==='image'||item.resource.mediaType==='video'&&featuredMaterial(item.resource));
            const preview=item.ref.kind==='resource'?'':boardTextPreview(item.title,item.description);
            return <article className="board-material-row" key={item.ref.kind+':'+item.ref.id} aria-label={noteLinkLabel(item.title,preview)}
              data-material-id={item.ref.id} data-material-kind={item.ref.kind} draggable={!readonly}
              onDragStart={event=>startDrag(event,item.ref)} onDragEnd={()=>onDrag(null)}>
              <div className="board-library-preview">
                {image&&item.resource&&<MaterialImage resource={item.resource}/>}
                {item.title&&<strong>{item.title}</strong>}
              </div>
              {preview&&<p>{preview}</p>}
              <div className="board-material-action">
                <TypeIcon type={item.resource?.mediaType??(item.ref.kind==='idea'?'idea':'note')} size={15}/>
                <small title={item.kind}>{item.kind}</small>
                <button type="button" disabled={readonly&&!placed} onClick={()=>onPlace(item.ref)}>{placed?'定位卡片':'放到画布'}</button>
              </div>
            </article>;
          })}
        </section>;
      })}
      {!items.length&&<div className="material-library-empty">
        <p>{term?'没有匹配的'+(scope==='resources'?'资料':'摘录')+'。':scope==='resources'?'还没有保存的资料。':'还没有保存的摘录或笔记。'}</p>
        {term&&other.length>0&&<button type="button" onClick={()=>setScope(scope==='resources'?'excerpts':'resources')}>查看匹配的{scope==='resources'?'摘录':'资料'}（{other.length}）</button>}
      </div>}
    </div>
    <footer className="board-library-links">
      <Link to="/me/library">我的资料与收藏夹</Link>
      {!readonly&&<>
        <Link to={'/search/results?targetProjectId='+projectId}>查找资料</Link>
        <Link to={'/me/import?target=project&projectId='+projectId}>导入资料</Link>
      </>}
    </footer>
  </aside>;
}
