import test from 'node:test';
import assert from 'node:assert/strict';
import fixture from '../contracts/fixtures.json';
import type {AppData} from '../contracts/domain';
import {addConnector,addResearchConnection,plainConnector} from '../src/board-connectors';
import {boardChanges,replayBoardChange} from '../src/board-history';
import {connectedCards,addSummaryCard} from '../src/board-summary';
import {commitData} from '../src/store';

const pid='project-demo-01';
const seed=()=>structuredClone(fixture) as AppData;
test('ordinary connectors save immediately, join the connected selection and do not create evidence claims',()=>{
  const data=seed();
  const [a,,b]=data.boardNodes.filter(n=>n.projectId===pid);
  const count=data.relations.length;
  const edge=addConnector(data,pid,undefined,a.id,b.id);
  assert.equal(edge.relationId,null);
  assert.equal(addConnector(data,pid,undefined,b.id,a.id),edge);
  assert.equal(data.relations.length,count);
  assert.ok(connectedCards(data,pid,[a.id]).includes(b.id));
  plainConnector(data,pid,undefined,edge.id).label='图像和文字';
  const result=addSummaryCard(data,pid,[a.id,b.id],'','整理','test-plain','now');
  assert.doesNotMatch(data.ideas.find(i=>i.id===result.ref.id)!.body,/图像和文字/);
  assert.throws(()=>addConnector(data,pid,'wrong-board',a.id,b.id),/同一白板/);
  assert.throws(()=>addConnector(data,pid,undefined,a.id,a.id),/不同/);
});

test('upgrading a named connector binds one research relation; undo recovers the same ordinary line and its label',()=>{
  const data=seed(),[a,,b]=data.boardNodes.filter(n=>n.projectId===pid);
  const edge=addConnector(data,pid,undefined,a.id,b.id);
  edge.label='构图比较';
  const before=structuredClone(data),count=data.edgeBindings.length;
  assert.throws(()=>addResearchConnection(data,pid,undefined,a.id,b.id,'compare',' ',edge.id),/理由/);
  addResearchConnection(data,pid,undefined,a.id,b.id,'compare',' 比较用字 ',edge.id);
  assert.equal(data.edgeBindings.length,count);
  assert.equal(data.relations.find(r=>r.id===edge.relationId)!.rationale,'比较用字');
  const change=boardChanges(before,data);
  replayBoardChange(data,change,false);
  assert.deepEqual(plainConnector(data,pid,undefined,edge.id),before.edgeBindings.at(-1));
  replayBoardChange(data,change,true);
  assert.ok(data.edgeBindings.find(e=>e.id===edge.id)!.relationId);
  assert.equal(data.edgeBindings.length,count);
  data.projects.find(p=>p.id===pid)!.status='archived';
  assert.throws(()=>addConnector(data,pid,undefined,a.id,b.id),/只读/);
  assert.throws(()=>commitData(data,d=>{d.edgeBindings=d.edgeBindings.filter(e=>e.id!==edge.id);},()=>{}),/只读/);
});
