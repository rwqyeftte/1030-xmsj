import {useState} from 'react';
import type {WorkspaceTag,WorkspaceTagProperty,ObjectRef} from '../contracts/domain';
import {useApp,uid} from './store';
import {noteLinkLabel} from './presentation';
import {addTagProperty,setTagValue,cardKey,sameCard,type WorkspaceCard} from './workspace-cards';

const dragType='application/x-workspace-tag-card';
function cellValue(tag:WorkspaceTag,ref:ObjectRef,propertyId:string) {
  return tag.values?.find(cell=>cell.propertyId===propertyId&&sameCard(cell.card,ref))?.value??'';
}
function PropertyCell({tag,card,property}:{tag:WorkspaceTag;card:WorkspaceCard;property:WorkspaceTagProperty}){
  const {commit}=useApp();
  const value=cellValue(tag,card.ref,property.id);
  const label=noteLinkLabel(card.title,card.body)+' · '+property.name;
  const [draft,setDraft]=useState<string|null>(null);
  function save(next:string){
    if(next===value||commit(d=>setTagValue(d,tag.id,card.ref,property.id,next),'属性已更新'))setDraft(null);
  }
  return property.type==='select'?<select aria-label={label} value={value} onChange={e=>save(e.target.value)}>
    <option value="">未设置</option>{property.options.map(o=><option key={o}>{o}</option>)}
  </select>:<input aria-label={label} value={draft??value} placeholder="—" onChange={e=>setDraft(e.target.value)}
    onBlur={()=>{if(draft!==null)save(draft);}} onKeyDown={e=>{
      if(e.nativeEvent.isComposing)return;
      if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}
      if(e.key==='Escape'){e.preventDefault();setDraft(null);}
    }}/>;
}

export default function TagDatabase({tag,cards,mode,onOpen}:{tag:WorkspaceTag;cards:WorkspaceCard[];mode:'table'|'kanban';onOpen:(ref:ObjectRef)=>void}){
  const {commit}=useApp();
  const properties=tag.properties??[],selects=properties.filter(p=>p.type==='select');
  const [propertyId,setPropertyId]=useState('');
  const [editor,setEditor]=useState(false),[name,setName]=useState(''),[type,setType]=useState<'text'|'select'>('text'),[choices,setChoices]=useState('');
  const [dragged,setDragged]=useState(''),[over,setOver]=useState<string|null>(null);
  const grouping=selects.find(p=>p.id===propertyId)??selects[0];
  function openNew(){setEditor(true);setName('');setType(mode==='kanban'?'select':'text');setChoices('');}
  return <div className="cw-database">
    <div className="cw-db-toolbar">{mode==='kanban'&&grouping&&<label>分组依据 <select value={grouping.id} onChange={e=>setPropertyId(e.target.value)}>{selects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
      <button onClick={openNew}>＋ 添加属性</button></div>
    {editor&&<form className="cw-property-editor" onSubmit={e=>{
      e.preventDefault();
      const id=uid('property');
      if(commit(d=>addTagProperty(d,tag.id,id,name,type,choices.split(/[,，\n]/u)),'属性已添加')){
        setEditor(false);if(type==='select')setPropertyId(id);
      }
    }}><label>属性名称<input autoFocus value={name} onChange={e=>setName(e.target.value)} required/></label>
      <label>属性类型<select value={type} onChange={e=>setType(e.target.value as 'text'|'select')}><option value="text">文本</option><option value="select">单选</option></select></label>
      {type==='select'&&<label>选项<input value={choices} onChange={e=>setChoices(e.target.value)} required placeholder="待阅读，阅读中，完成"/></label>}
      <div className="cw-buttons"><button type="button" onClick={()=>setEditor(false)}>取消</button><button className="cw-primary" disabled={!name.trim()||type==='select'&&!choices.trim()}>保存属性</button></div>
    </form>}
    {mode==='table'?<div className="cw-table-scroll"><table className="cw-db-table"><thead><tr><th scope="col">卡片名称</th>{properties.map(p=><th scope="col" key={p.id}>{p.name}</th>)}</tr></thead>
      <tbody>{cards.map(card=><tr key={cardKey(card.ref)}><th scope="row"><button onClick={()=>onOpen(card.ref)}>{noteLinkLabel(card.title,card.body)}</button></th>
        {properties.map(p=><td key={p.id}><PropertyCell tag={tag} card={card} property={p}/></td>)}</tr>)}</tbody>
    </table></div>:grouping?<div className="cw-kanban" aria-label={'按'+grouping.name+'分组的看板'}>{['',...grouping.options].map(value=>{
      const lane=cards.filter(card=>cellValue(tag,card.ref,grouping.id)===value);
      return <section key={value} className={'cw-lane'+(over===value?' cw-over':'')} aria-label={value||'未设置'}
        onDragOver={e=>{if(dragged&&e.dataTransfer.types.includes(dragType)){e.preventDefault();e.dataTransfer.dropEffect='move';setOver(value);}}}
        onDrop={e=>{e.preventDefault();const item=cards.find(c=>cardKey(c.ref)===dragged&&cardKey(c.ref)===e.dataTransfer.getData(dragType));
          if(item)commit(d=>setTagValue(d,tag.id,item.ref,grouping.id,value),'已移动卡片');
          setDragged('');setOver(null);
        }}><h3>{value||'未设置'} <small>{lane.length}</small></h3>
        {lane.map(card=><div className="cw-lane-card" key={cardKey(card.ref)} draggable
          onDragStart={e=>{const key=cardKey(card.ref);e.dataTransfer.setData(dragType,key);e.dataTransfer.effectAllowed='move';setDragged(key);}}
          onDragEnd={()=>{setDragged('');setOver(null);}}>
          <button onClick={()=>onOpen(card.ref)}>{noteLinkLabel(card.title,card.body)}</button>
          <PropertyCell tag={tag} card={card} property={grouping}/>
        </div>)}</section>;
    })}</div>:<p className="cw-empty">添加一个单选属性，即可按选项排列卡片。</p>}
  </div>;
}
