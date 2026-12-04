import {useLayoutEffect,useRef,useState} from 'react';
import './EditableNoteTitle.css';

interface Props {
  level:2|3;
  title:string;
  save:(title:string,original:string)=>boolean;
}

export default function EditableNoteTitle({level,title,save}:Props) {
  const [edit,setEdit]=useState<{original:string;value:string}|null>(null);
  const field=useRef<HTMLInputElement>(null);
  const heading=useRef<HTMLHeadingElement>(null);
  const returnFocus=useRef(false);
  const editing=edit!==null;
  useLayoutEffect(()=>{
    if(editing){field.current?.focus({preventScroll:true});field.current?.select();}
    else if(returnFocus.current){heading.current?.focus({preventScroll:true});returnFocus.current=false;}
  },[editing]);
  function finish(restoreFocus:boolean) {
    if(!edit)return;
    const next=edit.value.trim();
    if(next!==edit.original&&!save(next,edit.original))return;
    returnFocus.current=restoreFocus;
    setEdit(null);
  }
  const Heading=level===2?'h2':'h3';
  return <Heading ref={heading} tabIndex={editing?-1:0} className="editable-note-title"
    data-empty={!title||undefined} title="双击编辑卡片标题" aria-label={title||'编辑卡片标题'}
    onDoubleClick={e=>{e.stopPropagation();if(!editing)setEdit({original:title,value:title});}}
    onKeyDown={e=>{
      if(e.currentTarget===e.target&&(e.key==='Enter'||e.key==='F2')){
        e.preventDefault();e.stopPropagation();setEdit({original:title,value:title});
      }
    }}>
    {edit?<input ref={field} aria-label="卡片标题" value={edit.value}
      onChange={e=>setEdit({...edit,value:e.target.value})} onBlur={()=>finish(false)}
      onPointerDown={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}
      onKeyDown={e=>{
        if(e.nativeEvent.isComposing||e.keyCode===229)return;
        if(e.key==='Enter'){e.preventDefault();e.stopPropagation();finish(true);}
        if(e.key==='Escape'){e.preventDefault();e.stopPropagation();returnFocus.current=true;setEdit(null);}
      }}/>:title}
  </Heading>;
}
