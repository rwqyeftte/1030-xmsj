import {useEffect, useId, useLayoutEffect, useMemo, useRef, useState} from 'react';
import type {CSSProperties} from 'react';
import {nodeCaption, type ContextEdge, type ContextGraph} from './context-network';
import {literatureReadUrl} from './literature-network';
import {layoutTopicGraph} from './literature-topic-layout';
import {Link} from './ui';
import LiteratureRelationPreview, {type PreviewAnchor} from './LiteratureRelationPreview';
import './LiteratureTopicMap.css';

interface Props<E extends ContextEdge> {
  graph: ContextGraph<E>;
  context?: boolean;
  selectedId?: string;
  highlightPaperId?: string;
  onSelect: (edge:E)=>void;
}

const scaleSteps=[1,1.35,1.8,2.4,3.2,4.3,5.8,8];
const colors:Record<string,string>={
  '共同对象':'#447862','主题交集':'#946a35','方法相近':'#3f6e99','文献引用':'#80588b',
  '同册编目':'#82738d','共同人物':'#5a7150','共同机构':'#66798b','图版对读':'#956d52',
  '纹样对读':'#896079','同画面版本':'#647e75','同一作品':'#7e6a47',
  '检索命中':'#547680','共同作者':'#95622f','共同主题标签':'#64805a','笔记来源':'#946a35','白板连线':'#486f98'
};
const colorOf=(category:string)=>colors[category] || '#637874';

export default function LiteratureTopicMap<E extends ContextEdge>({graph,selectedId,highlightPaperId,onSelect,context}:Props<E>) {
  const frame=useRef<HTMLDivElement>(null);
  const viewport=useRef<HTMLDivElement>(null);
  const [width,setWidth]=useState(850);
  const [zoom,setZoom]=useState(0);
  const [preview,setPreview]=useState<PreviewAnchor>();
  const [panning,setPanning]=useState(false);
  const drag=useRef<{x:number;y:number;left:number;top:number}>();
  const anchor=useRef<{x:number;y:number}>();
  const marker=useId().replace(/:/g,'');
  useLayoutEffect(()=>{
    const el=frame.current;
    if (!el) return;
    const measure=()=>setWidth(Math.max(1,el.clientWidth));
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(el);
    return ()=>observer.disconnect();
  },[]);
  const drawing=useMemo(()=>layoutTopicGraph(graph,width<535),[graph,width<535]);
  const categories=useMemo(()=>Array.from(new Set(graph.edges.map(edge=>edge.category))),[graph]);
  const selection=graph.edges.find(edge=>edge.id===selectedId);
  const hot=graph.edges.find(edge=>edge.id===preview?.id);
  const tooltipId=marker+'-preview';
  const maxHeight=width<535 ? 600 : 510;
  const fit=Math.min(1.22,width/drawing.width,maxHeight/drawing.height);
  const scale=fit*scaleSteps[zoom];
  const height=Math.ceil(Math.max(224,fit*drawing.height));
  const graphKey=graph.nodes.map(p=>p.id).join('/')+'|'+graph.edges.map(e=>e.id).join('/');
  useEffect(()=>{
    setZoom(0); setPreview(undefined);
    viewport.current?.scrollTo(0,0);
  },[graphKey]);
  useLayoutEffect(()=>{
    const el=viewport.current;
    const motion=anchor.current;
    if (!el || !motion) return;
    anchor.current=undefined;
    el.scrollTo(motion.x*el.scrollWidth-el.clientWidth/2,motion.y*el.scrollHeight-el.clientHeight/2);
  },[zoom]);
  useEffect(()=>{
    if (!highlightPaperId) return;
    const el=viewport.current;
    const target=el?.querySelector<HTMLElement>('[data-paper-id="'+CSS.escape(highlightPaperId)+'"]');
    if (!el || !target) return;
    const area=el.getBoundingClientRect(), rect=target.getBoundingClientRect();
    if (rect.left<area.left || rect.right>area.right || rect.top<area.top || rect.bottom>area.bottom)
      el.scrollBy(rect.left+rect.width/2-area.left-area.width/2,rect.top+rect.height/2-area.top-area.height/2);
  },[highlightPaperId,graphKey]);
  useEffect(()=>setPreview(undefined),[width]);
  useEffect(()=>{
    if (!preview) return;
    const dismiss=(event:KeyboardEvent)=>{if (event.key==='Escape') setPreview(undefined);};
    document.addEventListener('keydown',dismiss);
    return ()=>document.removeEventListener('keydown',dismiss);
  },[preview]);

  function showPreview(id:string, x:number, y:number, source:PreviewAnchor['source']) {
    const bounds=viewport.current?.getBoundingClientRect();
    if (bounds) setPreview({id, x:x-bounds.left, y:y-bounds.top, source});
  }
  function endPreview(id:string, source:PreviewAnchor['source']) {
    setPreview(current=>current?.id===id && current.source===source ? undefined : current);
  }
  function openRelation(edge:E) {
    setPreview(undefined);
    onSelect(edge);
  }
  function changeZoom(next:number) {
    const el=viewport.current;
    if (!el || next<0 || next>=scaleSteps.length || next===zoom) return;
    anchor.current={x:(el.scrollLeft+el.clientWidth/2)/el.scrollWidth,y:(el.scrollTop+el.clientHeight/2)/el.scrollHeight};
    setPreview(undefined);
    setZoom(next);
  }
  return <div className="topic-map" ref={frame} data-previewing={!!hot}
    style={hot ? {'--preview-color':colorOf(hot.category)} as CSSProperties : undefined}>
    <div className="topic-map-toolbar">
      <ul className="topic-map-legend" aria-label="连线类型">
        {categories.map(category=><li key={category} style={{'--edge-color':colorOf(category)} as CSSProperties}>
          <i aria-hidden="true" className={graph.edges.some(e=>e.category===category && !!e.direction)?'is-citation':undefined}/>{category}</li>)}
      </ul>
      <div className="topic-map-zoom" aria-label="视图缩放">
        <button type="button" disabled={!zoom} aria-label="缩小关系图" title="缩小" onClick={()=>changeZoom(zoom-1)}>−</button>
        <button type="button" className="topic-map-fit" aria-label="适配全图" title="恢复全图视图" onClick={()=>changeZoom(0)}>全图</button>
        <button type="button" disabled={zoom===scaleSteps.length-1} aria-label="放大关系图" title="放大" onClick={()=>changeZoom(zoom+1)}>＋</button>
      </div>
    </div>
    <div className="topic-map-stage">
      <div className="topic-map-frame" ref={viewport} data-zoomed={zoom>0} data-panning={panning}
        style={{height}} role="region" aria-label={context?'资料关系网':'主题文献关联网'} tabIndex={zoom>0 ? 0 : -1}
        onScroll={()=>setPreview(undefined)}
        onPointerDown={event=>{
          if (!zoom || event.pointerType!=='mouse' || event.button!==0 || (event.target as Element).closest('a,[data-edge-id]')) return;
          const el=event.currentTarget;
          drag.current={x:event.clientX,y:event.clientY,left:el.scrollLeft,top:el.scrollTop};
          el.setPointerCapture(event.pointerId); setPanning(true);
        }}
        onPointerMove={event=>{
          if (drag.current) event.currentTarget.scrollTo(drag.current.left+drag.current.x-event.clientX,drag.current.top+drag.current.y-event.clientY);
        }}
        onLostPointerCapture={()=>{drag.current=undefined;setPanning(false);}}>
        <div className="topic-map-sheet" style={{width:Math.max(width,drawing.width*scale),minHeight:height}}>
          <svg xmlns="http://www.w3.org/2000/svg" viewBox={'0 0 '+drawing.width+' '+drawing.height}
            width={drawing.width*scale} height={drawing.height*scale} aria-label={context?'内容与关系':'文献与关系'} role="group">
            <defs>{['normal','active'].map(state=><marker key={state} id={marker+state}
              viewBox="0 0 8 8" refX="7" refY="4" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
              <path d="M 0 0 L 8 4 L 0 8 z" fill="context-stroke"/>
            </marker>)}</defs>
            {drawing.lines.map(({edge,path})=>{
              const active=selectedId===edge.id;
              const previewing=hot?.id===edge.id;
              return <g key={edge.id} className="topic-map-line" data-active={active} data-preview={previewing}
                style={{'--edge-color':colorOf(edge.category)} as CSSProperties}>
                <path className="topic-map-ink" d={path} markerEnd={edge.direction?'url(#'+marker+(active&&!hot?'active':'normal')+')':undefined}/>
                <path className="topic-map-hit" d={path} data-edge-id={edge.id} role="button" tabIndex={0}
                  aria-label={edge.category+' · '+edge.label} aria-pressed={active}
                  aria-describedby={previewing ? tooltipId : undefined}
                  onFocus={event=>{
                    const path=event.currentTarget;
                    if (!path.matches(':focus-visible')) return;
                    const matrix=path.getScreenCTM();
                    if (matrix) {
                      const point=path.getPointAtLength(path.getTotalLength()/2).matrixTransform(matrix);
                      showPreview(edge.id,point.x,point.y,'keyboard');
                    }
                  }}
                  onBlur={()=>endPreview(edge.id,'keyboard')}
                  onPointerEnter={event=>{
                    if (event.pointerType!=='touch' && !event.buttons) showPreview(edge.id,event.clientX,event.clientY,'pointer');
                  }}
                  onPointerLeave={()=>endPreview(edge.id,'pointer')}
                  onClick={()=>openRelation(edge)} onKeyDown={event=>{
                    if (event.key==='Enter' || event.key===' ') {event.preventDefault();openRelation(edge);}
                  }}/>
              </g>;
            })}
            {drawing.nodes.map(({paper,x,y,width:nodeWidth,height:nodeHeight,lines})=>{
              const active=selection?.from===paper.id || selection?.to===paper.id;
              const title=paper.title, caption=nodeCaption(paper);
              const href=paper.href ?? (paper.kind ? undefined : literatureReadUrl(paper.id));
              const props={
                className:'topic-map-paper','data-paper-id':paper.id,'data-kind':paper.kind,'data-active':active,
                'data-preview':hot?.from===paper.id || hot?.to===paper.id, 'data-located':highlightPaperId===paper.id,
                title:title+(caption?' · '+caption:'')
              };
              const label=<>
                <span className="topic-map-paper-title">{lines.map((line,i)=><span key={i}>{line}</span>)}</span>
                {caption && <small>{caption}</small>}
              </>;
              return <foreignObject key={paper.id} x={x-nodeWidth/2} y={y-nodeHeight/2} width={nodeWidth} height={nodeHeight}>
                {href ? <Link {...props} to={href} aria-label={(context?'打开：':'阅读文献：')+title}>{label}</Link>
                  : <div {...props} aria-label={title}>{label}</div>}
              </foreignObject>;
            })}
          </svg>
        </div>
      </div>
      {preview && hot && <LiteratureRelationPreview tooltipId={tooltipId} edge={hot} anchor={preview}/>}
    </div>
    {graph.edges.length>0 && <div className="topic-map-hint"><span>悬停查看关联说明，</span>{context?'点连线查看依据':'点连线对读原文'}</div>}
  </div>;
}
