import {useRef,useState} from 'react';
import type {AppData} from '../contracts/domain';
import type {Point} from './board-geometry';
import type {ChildBoardTile} from './board-layout';
import {Link} from './ui';
import {canvasUrl} from './workbench-navigation';
import BoardThumbnail from './BoardThumbnail';
import Icon from './WorkspaceIcon';
import './ChildBoardCard.css';

export default function ChildBoardCard({data,tile,zoom,readonly,move}:{data:AppData;tile:ChildBoardTile;zoom:number;readonly:boolean;move:(point:Point)=>void}) {
  const drag=useRef<{id:number;origin:Point;zoom:number;moved:boolean}|null>(null);
  const suppressClick=useRef(false);
  const [offset,setOffset]=useState<Point|null>(null);
  const {board,width,height}=tile;
  function cancel(){drag.current=null;setOffset(null);}
  return <Link className="child-board-card" draggable={false} data-board-object={board.id} data-child-board={board.id}
    to={canvasUrl(board.projectId,board.id)} aria-label={'进入子白板 '+board.title} title={board.title}
    style={{left:tile.x+(offset?.x??0),top:tile.y+(offset?.y??0),width,height}}
    onPointerDown={event=>{
      suppressClick.current=false;
      if(readonly || event.button!==0 || !event.isPrimary || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)return;
      event.currentTarget.focus({preventScroll:true});
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current={id:event.pointerId,origin:{x:event.clientX,y:event.clientY},zoom,moved:false};
    }}
    onPointerMove={event=>{
      const start=drag.current;
      if(!start || start.id!==event.pointerId)return;
      const x=event.clientX-start.origin.x,y=event.clientY-start.origin.y;
      if(!start.moved && Math.hypot(x,y)<4)return;
      start.moved=true;
      setOffset({x:x/start.zoom,y:y/start.zoom});
    }}
    onPointerUp={event=>{
      const start=drag.current;
      if(!start || start.id!==event.pointerId)return;
      if(start.moved){
        suppressClick.current=true;
        move({x:tile.x+(event.clientX-start.origin.x)/start.zoom,y:tile.y+(event.clientY-start.origin.y)/start.zoom});
      }
      if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
      cancel();
    }}
    onLostPointerCapture={cancel} onPointerCancel={cancel}
    onClick={event=>{if(suppressClick.current && event.detail!==0){event.preventDefault();suppressClick.current=false;}}}
    onKeyDown={event=>{
      if(readonly||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;
      event.preventDefault();
      move({x:tile.x+(event.key==='ArrowLeft'?-24:event.key==='ArrowRight'?24:0),y:tile.y+(event.key==='ArrowUp'?-24:event.key==='ArrowDown'?24:0)});
    }}>
    <BoardThumbnail data={data} projectId={board.projectId} boardId={board.id}/>
    <span className="child-board-title"><Icon name="board" size={17}/><strong>{board.title}</strong><span aria-hidden="true">↗</span></span>
  </Link>;
}
