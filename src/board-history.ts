import {cardMentions} from './workspace-cards';
import type {AppData,ObjectRef} from '../contracts/domain';

const collections=['boardNodes','edgeBindings','relations','groups','notes','anchors','ideas','projectMembers','researchPlans','whiteboards','boardObjects'] as const;
type Collection = typeof collections[number];
type Item = NonNullable<AppData[Collection]>[number];
type Change = {table:Collection;id:string;before?:Item;after?:Item;beforeIndex:number;afterIndex:number;fields?:string[]};
export type BoardChange = Change[];

const itemKey=(item:Item)=>'id' in item?item.id:item.projectId;
const record=(item:Item)=>item as unknown as Record<string,unknown>;
const equal=(a:unknown,b:unknown)=>a===b || JSON.stringify(a)===JSON.stringify(b);

// Store only records that actually changed, so unrelated library edits survive Undo.
export function boardChanges(before:AppData,after:AppData):BoardChange {
  const changes:BoardChange=[];
  for (const table of collections) {
    const original:Item[]=before[table]??[],updated:Item[]=after[table]??[];
    const oldIndex=new Map(original.map((item,i)=>[itemKey(item),i]));
    const newIndex=new Map(updated.map((item,i)=>[itemKey(item),i]));
    for (const id of new Set([...oldIndex.keys(),...newIndex.keys()])) {
      const beforeIndex=oldIndex.get(id)??-1, afterIndex=newIndex.get(id)??-1;
      const a=original[beforeIndex],b=updated[afterIndex];
      if (equal(a,b))continue;
      const fields=a&&b?[...new Set([...Object.keys(a),...Object.keys(b)])].filter(key=>!equal(record(a)[key],record(b)[key])):undefined;
      changes.push({table,id,before:a&&structuredClone(a),after:b&&structuredClone(b),beforeIndex,afterIndex,fields});
    }
  }
  return changes;
}

export function replayBoardChange(data:AppData,changes:BoardChange,redo:boolean) {
  const from=redo?'before':'after',to=redo?'after':'before',index=redo?'afterIndex':'beforeIndex';
  // Validate the whole transaction before making any changes to shared cards.
  for (const change of changes) {
    const items:Item[]=data[change.table]??[];
    const current=items.find(item=>itemKey(item)===change.id),expected=change[from];
    const matches=change.fields && expected ? !!current && change.fields.every(key=>equal(record(current)[key],record(expected)[key])) : equal(current,expected);
    if (!matches) throw Error('卡片已有新的修改，无法重放这一步。');
  }
  const deleting=changes.filter(change=>!change[to]);
  const removedNodes=new Set(deleting.filter(c=>c.table==='boardNodes').map(c=>c.id));
  const removedMembers=new Set(deleting.filter(c=>c.table==='projectMembers').map(c=>c.id));
  const removedRelations=new Set(deleting.filter(c=>c.table==='relations').map(c=>c.id));
  for (const change of deleting) {
    if (change.table==='ideas'||change.table==='notes') {
      const kind=change.table==='ideas'?'idea':'note';
      const matches=(ref:ObjectRef)=>ref.kind===kind && ref.id===change.id;
      const inUse=data.boardNodes.some(n=>matches(n.ref) && !removedNodes.has(n.id)) ||
        data.projectMembers.some(m=>matches(m.ref) && !removedMembers.has(m.id)) ||
        data.relations.some(r=>(matches(r.from)||matches(r.to)) && !removedRelations.has(r.id)) ||
        data.cardTags?.some(tag=>tag.cards.some(matches)) || data.collections.some(c=>c.members.some(matches)) ||
        data.groups.some(g=>g.memberRefs.some(matches)) ||
        data.researchPlans.some(plan=>Object.values(plan.sections).some(section=>section.refs.some(matches))) ||
        data.ideas.some(i=>i.id!==change.id && (i.summary?.sources.some(s=>matches(s.ref)) || cardMentions(i.body).some(matches))) ||
        data.notes.some(n=>n.id!==change.id && (kind==='note' && n.relatedNoteIds.includes(change.id) ||
          n.revisions.some(r=>cardMentions(r.body).some(matches))));
      if(inUse)throw Error('卡片已被其他位置引用，无法撤销这一步。');
    }
    if (change.table==='anchors') {
      const deletingNote=(id:string)=>deleting.some(c=>c.table==='notes' && c.id===id);
      const inUse=data.notes.some(n=>!deletingNote(n.id) && n.revisions.some(r=>r.anchorIds.includes(change.id))) ||
        data.relations.some(r=>!removedRelations.has(r.id) && r.anchorIds.includes(change.id)) ||
        data.ideas.some(i=>i.summary?.sources.some(s=>s.anchorIds.includes(change.id))) ||
        data.aiCandidates.some(c=>c.anchorIds.includes(change.id));
      if(inUse)throw Error('原文位置已被另一条记录引用，无法撤销这一步。');
    }
    if (change.table==='projectMembers') {
      const member=data.projectMembers.find(m=>m.id===change.id);
      if(member && data.boardNodes.some(n=>!removedNodes.has(n.id) && n.projectId===member.projectId &&
        n.ref.kind===member.ref.kind && n.ref.id===member.ref.id))throw Error('其他白板正在使用这张卡片，无法撤销这一步。');
    }
  }
  for (const table of collections) {
    const editing=changes.filter(change=>change.table===table);
    if (!editing.length) continue;
    const items:Item[]=data[table]??(data[table]=[]);
    for (const change of editing) {
      const i=items.findIndex(item=>itemKey(item)===change.id);
      if (i<0) continue;
      const next=change[to];
      if (!next)items.splice(i,1);
      else if(change.fields){
        const current=record(items[i]),target=record(next);
        for(const key of change.fields){
          if(Object.hasOwn(target,key))current[key]=structuredClone(target[key]);
          else delete current[key];
        }
      }
    }
    for (const change of editing.filter(item=>!item[from] && item[to]).sort((a,b)=>a[index]-b[index])) {
      items.splice(change[index],0,structuredClone(change[to]!));
    }
  }
}

export type BoardCommit=(recipe:(d:AppData)=>void,message?:string)=>boolean;
type Stack={undo:BoardChange[];redo:BoardChange[]};

// Each workspace session retains a separate history for each whiteboard, including
// when the reader or library temporarily replaces the board component.
export class BoardHistory {
  private stacks=new Map<string,Stack>();

  get(key:string):Stack {
    return this.stacks.get(key)??{undo:[],redo:[]};
  }
  record(key:string,before:AppData,after:AppData) {
    const change=boardChanges(before,after);
    if(!change.length)return;
    this.stacks.set(key,{undo:[...this.get(key).undo.slice(-49),change],redo:[]});
  }
  replay(key:string,redo:boolean,commit:BoardCommit) {
    const stack=this.get(key),from=redo?'redo':'undo',to=redo?'undo':'redo';
    const step=stack[from].at(-1);
    if(!step || !commit(d=>replayBoardChange(d,step,redo),redo?'已重做':'已撤销'))return false;
    this.stacks.set(key,{...stack,[from]:stack[from].slice(0,-1),[to]:[...stack[to],step]});
    return true;
  }
  clear(){this.stacks.clear();}
}
