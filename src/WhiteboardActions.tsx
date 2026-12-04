import {useState} from 'react';
import {createPortal} from 'react-dom';
import type {Whiteboard} from '../contracts/domain';
import {useApp} from './store';
import {Modal,nav} from './ui';
import {currentLocation} from './routing';
import {canvasUrl} from './workbench-navigation';
import {deleteWhiteboard,moveWhiteboard,renameWhiteboard,whiteboardPath} from './whiteboards';
import Icon from './WorkspaceIcon';

type Action='rename'|'move'|'delete';
const labels:Record<Action,string>={rename:'重命名白板',move:'移动白板',delete:'删除白板'};

export default function WhiteboardActions({board}:{board:Whiteboard}) {
  const {data,commit,error}=useApp();
  const [dialog,setDialog]=useState<'menu'|Action|null>(null);
  const [value,setValue]=useState('');
  const [failed,setFailed]=useState(false);
  const {projectId,id}=board;
  function open(action:Action) {
    setFailed(false);
    setValue(action==='rename'?board.title:board.parentId??'');
    setDialog(action);
  }
  const options=dialog==='move'?[undefined,...(data.whiteboards??[]).filter(b=>b.projectId===projectId).map(b=>b.id)].map(id=>{
    const path=whiteboardPath(data,projectId,id);
    return {id,title:path.map(item=>item.title).join(' / '),isDescendant:path.some(item=>item.id===board.id)};
  }).filter(item=>!item.isDescendant):[];
  function save() {
    if (!dialog || dialog==='menu')return;
    const ok=commit(d=>{
      if (dialog==='rename')renameWhiteboard(d,projectId,id,value);
      else if (dialog==='move')moveWhiteboard(d,projectId,id,value||undefined);
      else deleteWhiteboard(d,projectId,id);
    },{rename:'白板已重命名',move:'白板已移动',delete:'白板已删除'}[dialog]);
    if(!ok){setFailed(true);return;}
    setDialog(null);
    const {pathname,search}=currentLocation();
    if(dialog==='delete' && pathname===canvasUrl(projectId).split('?')[0] && new URLSearchParams(search).get('boardId')===id) {
      nav(canvasUrl(projectId,board.parentId),{replace:true});
    }
  }
  return <>
    <button type="button" className="desk-child-more" aria-label={board.title+'的更多操作'} title="白板操作" onClick={()=>setDialog('menu')}><Icon name="more" size={14}/></button>
    {dialog&&createPortal(<Modal title={dialog==='menu'?board.title:labels[dialog]} onClose={()=>setDialog(null)}>
      {dialog==='menu'?<div className="stack">{(Object.keys(labels) as Action[]).map(key=><button key={key} onClick={()=>open(key)}>{labels[key]}</button>)}</div>:
      <form className="stack" onSubmit={event=>{event.preventDefault();save();}}>
        {dialog==='rename'?<label>白板名称<input required value={value} onChange={e=>setValue(e.target.value)}/></label>:
         dialog==='move'?<label>上一级白板<select value={value} onChange={e=>setValue(e.target.value)}>{options.map(item=><option key={item.id??'root'} value={item.id??''}>{item.title}</option>)}</select></label>:
         <p>删除「{board.title}」及其画布布局？卡片仍在卡片库中，子白板会移到上一级。</p>}
        {failed&&<p role="alert">{error}</p>}
        <div className="actions"><button type="button" onClick={()=>setDialog(null)}>取消</button>
          <button className="primary" disabled={dialog==='rename'?!value.trim():dialog==='move'?value===(board.parentId??''):false}>{dialog==='delete'?'确认删除':dialog==='move'?'确认移动':'保存名称'}</button>
        </div>
      </form>}
    </Modal>,document.body)}
  </>;
}
