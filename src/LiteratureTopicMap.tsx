import {useEffect, useId, useLayoutEffect, useMemo, useRef, useState} from 'react';
import type {CSSProperties, PointerEvent, FocusEvent} from 'react';
import {MinusIcon} from '@phosphor-icons/react/Minus';
import {PlusIcon} from '@phosphor-icons/react/Plus';
import {nodeType,nodeTypes} from './NetworkIcons';
import {nodeCaption, type ContextEdge, type ContextGraph} from './context-network';
import {literatureReadUrl} from './literature-network';
import {iconSize, layoutTopicGraph} from './literature-topic-layout';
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
export default function LiteratureTopicMap<E extends ContextEdge>({graph,selectedId,highlightPaperId,onSelect,context}:Props<E>) {
  const frame=useRef<HTMLDivElement>(null);
  const viewport=useRef<HTMLDivElement>(null);
  const [width,setWidth]=useState(850);
  const [zoom,setZoom]=useState(0);
  const [preview,setPreview]=useState<PreviewAnchor>();
  const [hovered,setHovered]=useState<string>();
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
  const drawing=useMemo(()=>layoutTopicGraph(graph,width<535,width),[graph,width]);
  const categories=useMemo(()=>Array.from(new Set(graph.nodes.map(nodeType))),[graph]);
  const focused=graph.nodes.find(node=>node.id===hovered);
  const neighbors=useMemo(()=>{
    const adjacent=new Set<string>();
    if (focused) {
      for (const {from,to} of graph.edges) {
        if (from===focused.id) adjacent.add(to);
        if (to===focused.id) adjacent.add(from);
      }
    }
    return adjacent;
  },[graph,focused]);
  const selection=graph.edges.find(edge=>edge.id===selectedId);
  const hot=graph.edges.find(edge=>edge.id===preview?.id);
  const tooltipId=marker+'-preview';
  const maxHeight=650;
  const fit=Math.min(1.1,width/drawing.width,maxHeight/drawing.height);
  // Keep titles readable on larger networks. Full view is always one tap away.
  const base=Math.max(fit,Math.min(.87,width/drawing.width),width<535 ? .72 : .78);
  const minZoom=base>fit ? -1 : 0;
  const currentZoom=Math.max(zoom,minZoom);
  const canPan=currentZoom>minZoom;
  const scale=zoom<0 ? fit : base*scaleSteps[zoom];
  const height=Math.ceil(Math.max(208,Math.min(maxHeight,base*drawing.height)));
  const graphKey=graph.nodes.map(p=>p.id).join('/')+'|'+graph.edges.map(e=>e.id).join('/');
  useEffect(()=>{
    setZoom(0); setPreview(undefined); setHovered(undefined);
    const el=viewport.current;
    if (el) {
      const center=graph.nodes.some(node=>node.kind==='query');
      el.scrollTo((el.scrollWidth-el.clientWidth)/2,center ? (el.scrollHeight-el.clientHeight)/2 : 0);
    }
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
    setHovered(undefined);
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
    if (!el || next<minZoom || next>=scaleSteps.length || next===currentZoom) return;
    anchor.current={x:(el.scrollLeft+el.clientWidth/2)/el.scrollWidth,y:(el.scrollTop+el.clientHeight/2)/el.scrollHeight};
    setPreview(undefined); setHovered(undefined);
    setZoom(next);
  }
  const emphasized=hot ?? (!focused ? selection : undefined);
  const dim=!!(emphasized || focused);
  return <div className="topic-map" ref={frame} data-previewing={!!hot}>
    <div className="topic-map-stage">
      <div className="topic-map-frame" ref={viewport} data-zoomed={canPan} data-panning={panning}
        style={{height}} role="region" aria-label={context?'资料关系网':'主题文献关联网'} tabIndex={canPan ? 0 : -1}
        onScroll={()=>{setPreview(undefined);setHovered(undefined);}}
        onPointerDown={event=>{
          if (!canPan || event.pointerType!=='mouse' || event.button!==0 || (event.target as Element).closest('a,[data-edge-id]')) return;
          const el=event.currentTarget;
          drag.current={x:event.clientX,y:event.clientY,left:el.scrollLeft,top:el.scrollTop};
          el.setPointerCapture(event.pointerId); setPanning(true);
        }}
        onPointerMove={event=>{
          if (drag.current) event.currentTarget.scrollTo(drag.current.left+drag.current.x-event.clientX,drag.current.top+drag.current.y-event.clientY);
        }}
        onLostPointerCapture={()=>{drag.current=undefined;setPanning(false);}}>
        <div className="topic-map-sheet" style={{width:Math.max(width,drawing.width*scale)}}>
          <svg xmlns="http://www.w3.org/2000/svg" viewBox={'0 0 '+drawing.width+' '+drawing.height}
            width={drawing.width*scale} height={drawing.height*scale} aria-label={context?'内容与关系':'文献与关系'} role="group">
            <defs>{['normal','active'].map(state=><marker key={state} id={marker+state}
              viewBox="0 0 8 8" refX="7" refY="4" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
              <path d="M 0 0 L 8 4 L 0 8 z" fill={state==='active'?'var(--site-text)':'#d3d3d3'}/>
            </marker>)}</defs>
            {drawing.lines.map(({edge,path})=>{
              const active=selectedId===edge.id;
              const previewing=hot?.id===edge.id;
              const related=emphasized ? emphasized.id===edge.id : focused?.id===edge.from || focused?.id===edge.to;
              return <g key={edge.id} className="topic-map-line" data-active={active} data-preview={previewing}
                data-dim={dim && !related} data-related={related}>
                <path className="topic-map-ink" d={path} markerEnd={edge.direction?'url(#'+marker+(related?'active':'normal')+')':undefined}/>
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
              const type=nodeType(paper);
              const {icon:Icon,label:typeName,color}=nodeTypes[type];
              const primary=focused?.id===paper.id || emphasized?.from===paper.id || emphasized?.to===paper.id;
              const related=primary || (!emphasized && neighbors.has(paper.id));
              const props={
                className:'topic-map-paper','data-paper-id':paper.id,'data-kind':paper.kind,'data-active':active,
                'data-preview':hot?.from===paper.id || hot?.to===paper.id, 'data-located':highlightPaperId===paper.id,
                'data-dim':dim && !related, 'data-primary':primary, 'data-type':type,
                style:{'--node-color':color} as CSSProperties,
                title:[title,caption || typeName,paper.subtitle && paper.authors?.join('、')].filter(Boolean).join(' · '),
                onPointerEnter:(event:PointerEvent)=>{
                  if (event.pointerType==='touch' || event.buttons) return;
                  setPreview(undefined);setHovered(paper.id);
                },
                onPointerLeave:()=>setHovered(current=>current===paper.id ? undefined : current),
                onFocus:(event:FocusEvent)=>{
                  if (event.currentTarget.matches(':focus-visible')) {setPreview(undefined);setHovered(paper.id);}
                },
                onBlur:()=>setHovered(undefined)
              };
              const label=<>
                <span className="topic-map-symbol" aria-hidden="true"><Icon size={23}/></span>
                <span className="topic-map-paper-title">{lines.map((line,i)=><span key={i}>{line}</span>)}</span>
              </>;
              return <foreignObject key={paper.id} x={x-nodeWidth/2} y={y-iconSize/2} width={nodeWidth} height={nodeHeight}>
                {href ? <Link {...props} to={href} aria-label={(context?'打开：':'阅读文献：')+title+' · '+typeName}>{label}</Link>
                  : <div {...props} tabIndex={0} role="group" aria-label={typeName+' · '+title}>{label}</div>}
              </foreignObject>;
            })}
          </svg>
        </div>
      </div>
      {preview && hot && <LiteratureRelationPreview tooltipId={tooltipId} edge={hot} anchor={preview}/>}
    </div>
    <div className="topic-map-toolbar">
      <ul className="topic-map-legend" aria-label="内容类型">
        {categories.map(type=>{
          const {icon:Icon,label,color}=nodeTypes[type];
          return <li key={type}><Icon size={17} color={color} aria-hidden="true"/>{label}</li>;
        })}
      </ul>
      <div className="topic-map-zoom" aria-label="视图缩放">
        <button type="button" disabled={currentZoom<=minZoom} aria-label="缩小关系图" title="缩小" onClick={()=>changeZoom(currentZoom-1)}><MinusIcon/></button>
        <button type="button" className="topic-map-fit" aria-label="适配全图" title="恢复全图视图" onClick={()=>changeZoom(minZoom)}>全图</button>
        <button type="button" disabled={currentZoom===scaleSteps.length-1} aria-label="放大关系图" title="放大" onClick={()=>changeZoom(currentZoom+1)}><PlusIcon/></button>
      </div>
    </div>
  </div>;
}
