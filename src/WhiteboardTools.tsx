import {useEffect,useRef} from 'react';
import type {Point} from './board-geometry';
import './WhiteboardTools.css';

export interface CanvasMenuLocation {screen:Point;board:Point}
interface MenuAction {label:string;run:()=>void;key?:string;disabled?:boolean}
export function CanvasMenu({location,actions,close}:{location:CanvasMenuLocation;actions:MenuAction[];close:()=>void}) {
  const ref=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const menu=ref.current;
    if (!menu)return;
    menu.style.left=Math.max(6,Math.min(location.screen.x,window.innerWidth-menu.offsetWidth-8))+'px';
    menu.style.top=Math.max(6,Math.min(location.screen.y,window.innerHeight-menu.offsetHeight-8))+'px';
    menu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({preventScroll:true});
    const outside=(event:Event)=>{if(!menu.contains(event.target as Node))close();};
    window.addEventListener('pointerdown',outside,true);
    return ()=>window.removeEventListener('pointerdown',outside,true);
  },[location]);
  return <div className="whiteboard-canvas-menu" role="menu" aria-label="白板操作" ref={ref} data-board-ui=""
    onContextMenu={event=>event.preventDefault()} onKeyDown={event=>{
      const items=Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')??[]);
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();}
      if(['ArrowDown','ArrowUp'].includes(event.key)&&items.length){
        event.preventDefault();const delta=event.key==='ArrowDown'?1:-1;
        items[(items.indexOf(document.activeElement as HTMLButtonElement)+delta+items.length)%items.length].focus();
      }
    }}>
    {actions.map(item=><button key={item.label} type="button" role="menuitem" disabled={item.disabled}
      onClick={()=>{close();item.run();}}><span>{item.label}</span>{item.key&&<kbd>{item.key}</kbd>}</button>)}
  </div>;
}

interface ShortcutActions {
  write:()=>void;
  undo:(redo?:boolean)=>void;
  fit:()=>void;
  fitSelected:()=>void;
  find:()=>void;
  selectAll:()=>void;
  dismiss:()=>void;
  remove?:()=>void;
  active:boolean;
}
export function useWhiteboardShortcuts(actions:ShortcutActions) {
  const latest=useRef(actions);
  latest.current=actions;
  useEffect(()=>{
    function onKey(event:KeyboardEvent){
      const options=latest.current;
      if (!options.active||event.defaultPrevented||event.isComposing||event.repeat) return;
      const el=event.target as HTMLElement;
      if(el.closest('input,textarea,select,form,[contenteditable=true],[role=dialog],[role=menu],.board-context,.board-material-library'))return;
      const key=event.key.toLowerCase(),mod=event.ctrlKey||event.metaKey;
      const boardFind=mod&&!event.altKey&&!event.shiftKey&&key==='f';
      if(el!==document.body && !el.closest('.research-board') && !(boardFind&&el.closest('.knowledge-desk')))return;
      let run:(()=>void)|undefined;
      if (mod && !event.altKey) {
        if (boardFind)run=options.find;
        else if (key==='z')run=()=>options.undo(event.shiftKey);
        else if (key==='y')run=()=>options.undo(true);
        else if (key==='a')run=options.selectAll;
      } else if(!mod&&!event.altKey) {
        if(key==='delete'||key==='backspace')run=options.remove;
        else if(key==='n')run=options.write;
        else if(event.shiftKey&&event.code==='Digit1')run=options.fit;
        else if(event.shiftKey&&event.code==='Digit2')run=options.fitSelected;
        else if(key==='escape')run=options.dismiss;
      }
      if(run){event.preventDefault();run();}
    }
    window.addEventListener('keydown',onKey);
    return ()=>window.removeEventListener('keydown',onKey);
  },[]);
}
