import type {AppData} from '../contracts/domain';

const collections=['boardNodes','edgeBindings','relations','groups','ideas','projectMembers','researchPlans','whiteboards','boardObjects'] as const;
type Collection = typeof collections[number];
type Item = NonNullable<AppData[Collection]>[number];
type Change = {table:Collection;id:string;before?:Item;after?:Item;beforeIndex:number;afterIndex:number};
export type BoardChange = Change[];

const itemKey=(item:Item)=>'id' in item?item.id:item.projectId;
const equal=(a?:Item,b?:Item)=>a===b || JSON.stringify(a)===JSON.stringify(b);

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
      if (!equal(a,b)) changes.push({table,id,before:a,after:b,beforeIndex,afterIndex});
    }
  }
  return changes;
}

export function replayBoardChange(data:AppData,changes:BoardChange,redo:boolean) {
  const from=redo?'before':'after',to=redo?'after':'before',index=redo?'afterIndex':'beforeIndex';
  // Validate the whole transaction before making any changes to shared cards.
  for (const change of changes) {
    const items:Item[]=data[change.table]??[];
    if (!equal(items.find(item=>itemKey(item)===change.id),change[from])) throw Error('卡片已有新的修改，无法重放这一步。');
  }
  const deleting=changes.filter(change=>!change[to]);
  const removedNodes=new Set(deleting.filter(c=>c.table==='boardNodes').map(c=>c.id));
  const removedMembers=new Set(deleting.filter(c=>c.table==='projectMembers').map(c=>c.id));
  const removedRelations=new Set(deleting.filter(c=>c.table==='relations').map(c=>c.id));
  for (const change of deleting) {
    if (change.table==='ideas') {
      const isIdea=(ref:{kind:string;id:string})=>ref.kind==='idea' && ref.id===change.id;
      const inUse=data.boardNodes.some(n=>isIdea(n.ref) && !removedNodes.has(n.id)) ||
        data.projectMembers.some(m=>isIdea(m.ref) && !removedMembers.has(m.id)) ||
        data.relations.some(r=>(isIdea(r.from)||isIdea(r.to)) && !removedRelations.has(r.id)) ||
        data.cardTags?.some(tag=>tag.cards.some(isIdea)) ||
        data.researchPlans.some(plan=>Object.values(plan.sections).some(section=>section.refs.some(isIdea)));
      if(inUse)throw Error('卡片已被其他位置引用，无法撤销这一步。');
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
      if (change[to]) items[i]=structuredClone(change[to]!);
      else items.splice(i,1);
    }
    for (const change of editing.filter(item=>!item[from] && item[to]).sort((a,b)=>a[index]-b[index])) {
      items.splice(change[index],0,structuredClone(change[to]!));
    }
  }
}
