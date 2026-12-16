import {useRef,useState} from 'react';
import {useDraft} from './ui';
import {useApp} from './store';
import {noteLinkLabel} from './presentation';
import type {ObjectRef} from '../contracts/domain';
import {cardKey,cardMentionRef,mentionMarkup,sameCard, type WorkspaceCard} from './workspace-cards';

const blocks=[
  {label:'一级标题',prefix:'# '},{label:'二级标题',prefix:'## '},{label:'无序列表',prefix:'- '},
  {label:'有序列表',prefix:'1. '},{label:'待办事项',prefix:'- [ ] '},{label:'引用',prefix:'> '},
];
type Props={
  initialTitle:string;initialBody:string;draftKey:string;cards:WorkspaceCard[];editing?:ObjectRef;
  onSave:(title:string,body:string)=>boolean;onCancel?:()=>void;
};
export function WorkspaceCardEditor({initialTitle,initialBody,cards,editing,onSave,onCancel,draftKey}:Props) {
  const {data}=useApp();
  const [draft,setDraft,clearDraft]=useDraft('workspace-card:'+data.session.userId+':'+draftKey,{title:initialTitle,body:initialBody});
  const {title,body}=draft;
  const canSave=!!title.trim()||editing?.kind!=='idea'&&
    (!!body.trim()||!!editing&&cards.some(c=>cardKey(c.ref)===cardKey(editing)&&c.anchors.length>0));
  const setTitle=(title:string)=>setDraft(d=>({...d,title}));
  const setBody=(body:string)=>setDraft(d=>({...d,body}));
  function submit(){if(canSave&&onSave(title.trim(),body)){clearDraft();}}
  const [menu,setMenu]=useState<'blocks'|'mentions'|null>(null);
  const area=useRef<HTMLTextAreaElement>(null);
  const [point,setPoint]=useState({start:0,end:0,term:''});
  const [active,setActive]=useState(0);
  function setCommand(next:'blocks'|'mentions'|null,start:number,end:number,term='') {
    setMenu(next);setPoint({start,end,term});setActive(0);
  }
  function updateCommands(value:string,caret:number){
    const inline=value.slice(0,caret).match(/(?:^|[\s，。！？])([/@])([^\s\[\]/@]*)$/u);
    if(inline)setCommand(inline[1]==='/'?'blocks':'mentions',caret-inline[2].length-1,caret,inline[2]);
    else setMenu(null);
  }
  function showMenu(next:'blocks'|'mentions') {
    setCommand(next,area.current?.selectionStart??body.length,area.current?.selectionEnd??body.length);
    area.current?.focus();
  }
  const options=menu==='blocks'?blocks.filter(b=>b.label.includes(point.term)).map(b=>({title:b.label,value:b.prefix})):
    cards.filter(c=>cardKey(c.ref)!==(editing&&cardKey(editing))&&noteLinkLabel(c.title,c.body).toLocaleLowerCase().includes(point.term.toLocaleLowerCase()))
      .slice(0,12).map(card=>({title:noteLinkLabel(card.title,card.body),value:mentionMarkup(card)+' '}));
  function insert(value:string) {
    const before=body.slice(0,point.start);
    const newParagraph=menu==='blocks'&&before.length>0&&!before.endsWith('\n')?'\n':'';
    const placed=newParagraph+value;
    setBody(before+placed+body.slice(point.end));
    setMenu(null);
    requestAnimationFrame(()=>{area.current?.focus();area.current?.setSelectionRange(point.start+placed.length,point.start+placed.length);});
  }
  return <form className="cw-editor" aria-label="编辑卡片" onSubmit={e=>{e.preventDefault();submit();}}>
    <input autoFocus aria-label="卡片标题" placeholder="卡片标题" value={title} onChange={e=>setTitle(e.target.value)}/>
    <div className="cw-editor-tools"><button type="button" onClick={()=>showMenu('blocks')}>＋ 内容块</button>
      <button type="button" onClick={()=>showMenu('mentions')}>@ 提及卡片</button></div>
    <textarea ref={area} aria-label="卡片正文" placeholder="写点什么，或输入 / 插入内容块…" value={body}
      onChange={e=>{const input=e.target;setBody(input.value);updateCommands(input.value,input.selectionStart);}}
      onClick={()=>setMenu(null)} onKeyDown={e=>{
        if(e.nativeEvent.isComposing)return;
        if((e.metaKey||e.ctrlKey)&&e.key==='Enter'){e.preventDefault();submit();return;}
        if(!menu)return;
        if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setMenu(null);}
        if(!options.length)return;
        if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();setActive((active+(e.key==='ArrowDown'?1:-1)+options.length)%options.length);}
        if(e.key==='Enter'){e.preventDefault();insert(options[active].value);}
      }}/>
    {menu&&<div className="cw-command-list" role="group" aria-label={menu==='mentions'?'可提及的卡片':'内容块'}>
      {options.map((entry,i)=><button type="button" key={entry.value} className={active===i?'cw-active':''}
        onMouseDown={e=>e.preventDefault()} onClick={()=>insert(entry.value)}>{entry.title}</button>)}
      {!options.length&&<p>没有匹配项</p>}
    </div>}
    <div className="cw-buttons">{onCancel&&<button type="button" onClick={()=>{clearDraft();onCancel();}}>取消</button>}
      <button className="cw-primary" disabled={!canSave}>保存卡片</button></div>
  </form>;
}

export function CardBlocks({body,cards,onOpen,onToggle}:{body:string;cards:WorkspaceCard[];onOpen:(ref:ObjectRef)=>void;onToggle?:(body:string)=>void}) {
  const lines=body.split('\n');
  function inline(text:string){
    const parts=[];
    let last=0;
    for(const match of text.matchAll(/@\[([^\]\n]*)\]\((resource|idea|note):([^()\s]+)\)/g)){
      parts.push(text.slice(last,match.index));
      const ref=cardMentionRef(match);
      const found=cards.find(c=>sameCard(c.ref,ref));
      parts.push(found?<button key={match.index} type="button" className="cw-reference" onClick={()=>onOpen(found.ref)}>@{noteLinkLabel(found.title,found.body)}</button>:'@'+match[1]);
      last=match.index!+match[0].length;
    }
    parts.push(text.slice(last));
    return parts;
  }
  return <div className="cw-blocks">{lines.map((line,i)=>{
    const todo=line.match(/^- \[([ xX])\] (.*)$/);
    if(todo)return <label className="cw-todo" key={i}><input type="checkbox" disabled={!onToggle} checked={todo[1]!==' '}
      onChange={()=>{const updated=[...lines];updated[i]='- ['+(todo[1]===' '?'x':' ')+'] '+todo[2];onToggle?.(updated.join('\n'));}}/>{inline(todo[2])}</label>;
    if(line.startsWith('## '))return <h4 key={i}>{inline(line.slice(3))}</h4>;
    if(line.startsWith('# '))return <h3 key={i}>{inline(line.slice(2))}</h3>;
    if(line.startsWith('> '))return <blockquote key={i}>{inline(line.slice(2))}</blockquote>;
    const bullet=line.match(/^([-*]|\d+\.) (.*)/);
    if(bullet)return <div className="cw-bullet" key={i}><span>{bullet[1]==='-'||bullet[1]==='*'?'•':bullet[1]}</span>{inline(bullet[2])}</div>;
    return <p key={i}>{inline(line)||' '}</p>;
  })}</div>;
}
