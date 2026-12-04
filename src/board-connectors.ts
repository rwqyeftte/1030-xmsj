import type {AppData, EdgeBinding, Relation} from '../contracts/domain';
import {assertWritable,uid} from './store';

export type ResearchType=Exclude<Relation['type'],'summary_source'>;

function endpoints(data:AppData,projectId:string,boardId:string|undefined,fromId:string,toId:string) {
  assertWritable(data,projectId);
  const onBoard=(id:string)=>data.boardNodes.find(n=>n.id===id && n.projectId===projectId && n.boardId===boardId);
  const from=onBoard(fromId),to=onBoard(toId);
  if (!from||!to||from===to)throw Error('请在同一白板上选择两张不同的卡片。');
  return {from,to};
}

export function addConnector(data:AppData,projectId:string,boardId:string|undefined,fromId:string,toId:string):EdgeBinding {
  endpoints(data,projectId,boardId,fromId,toId);
  const same=data.edgeBindings.find(e=>e.relationId===null &&
    ((e.sourceNodeId===fromId && e.targetNodeId===toId)||(e.sourceNodeId===toId && e.targetNodeId===fromId)));
  if (same)return same;
  const edge:EdgeBinding={id:uid('edge'),sourceNodeId:fromId,targetNodeId:toId,relationId:null};
  data.edgeBindings.push(edge);
  return edge;
}

export function plainConnector(data:AppData,projectId:string,boardId:string|undefined,id:string) {
  const edge=data.edgeBindings.find(e=>e.id===id && e.relationId===null);
  if(!edge)throw Error('这条普通连线已不存在。');
  endpoints(data,projectId,boardId,edge.sourceNodeId,edge.targetNodeId);
  return edge;
}

export function addResearchConnection(data:AppData,projectId:string,boardId:string|undefined,fromId:string,toId:string,
  type:ResearchType,reason:string,edgeId?:string) {
  const {from,to}=endpoints(data,projectId,boardId,fromId,toId);
  if (!reason.trim())throw Error('请填写研究关系的理由。');
  const edge=edgeId?plainConnector(data,projectId,boardId,edgeId):addConnector(data,projectId,boardId,fromId,toId);
  if (![edge.sourceNodeId,edge.targetNodeId].every(id=>id===fromId || id===toId))throw Error('连线端点已改变。');
  const relation:Relation={id:uid('relation'),projectId,from:from.ref,to:to.ref,type,rationale:reason.trim(),
    anchorIds:[],state:'confirmed',aiAssisted:false,needsReview:false};
  data.relations.push(relation);
  Object.assign(edge,{relationId:relation.id,sourceNodeId:from.id,targetNodeId:to.id});
}
