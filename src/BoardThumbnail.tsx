import {isWorkspaceCardTrashed} from './workspace-cards';
import type {AppData} from '../contracts/domain';
import {boardBounds} from './board-geometry';
import {childBoardTiles} from './board-layout';
import Icon from './WorkspaceIcon';

export default function BoardThumbnail({data,projectId,boardId}:{data:AppData;projectId:string;boardId?:string}) {
  const nodes=data.boardNodes.filter(n=>n.projectId===projectId && n.boardId===boardId && !isWorkspaceCardTrashed(data,n.ref));
  const children=childBoardTiles(data,projectId,boardId);
  const objects=(data.boardObjects??[]).filter(o=>o.projectId===projectId && o.boardId===boardId)
    .map(o=>({...o,width:o.kind==='text'?110:150,height:o.kind==='text'?26:44}));
  const bounds=boardBounds([...nodes,...children,...objects],36);
  const nodeById=new Map(nodes.map(n=>[n.id,n]));
  return <div className="map-preview">{bounds?<svg viewBox={[bounds.x,bounds.y,bounds.width,bounds.height].join(' ')} aria-label="白板布局预览">
    {data.edgeBindings.map(edge=>{
      const a=nodeById.get(edge.sourceNodeId),b=nodeById.get(edge.targetNodeId);
      return a&&b?<line key={edge.id} x1={a.x+a.width/2} y1={a.y+a.height/2} x2={b.x+b.width/2} y2={b.y+b.height/2} stroke="#858d95" strokeWidth="4"/>:null;
    })}
    {nodes.map(n=><g key={n.id}><rect x={n.x} y={n.y} width={n.width} height={n.height} rx="8" fill={n.ref.kind==='idea'?'#e0ebf8':n.ref.kind==='note'?'#faf0d3':'#fff'} stroke="#c8cdd2" strokeWidth="2"/><path d={'M'+(n.x+18)+' '+(n.y+29)+'h'+(n.width*.57)+'m'+(-n.width*.57)+' 18h'+(n.width*.74)} fill="none" stroke="#b7bdc2" strokeWidth="4"/></g>)}
    {children.map(tile=><g key={tile.board.id}><rect x={tile.x} y={tile.y} width={tile.width} height={tile.height} rx="8" fill="#e2e9ee" stroke="#a5b9c7" strokeWidth="3"/><rect x={tile.x+16} y={tile.y+18} width={tile.width*.36} height={tile.height*.42} rx="5" fill="#fff"/></g>)}
    {objects.map(o=><rect key={o.id} x={o.x} y={o.y} width={o.width} height={o.height} rx="5" fill={o.kind==='text'?'#8b9298':'#c6c4e6'}/>)}
  </svg>:<Icon name="board" size={32}/>}</div>;
}
