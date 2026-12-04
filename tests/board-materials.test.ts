import test from 'node:test';
import assert from 'node:assert/strict';
import type {AppData} from '../contracts/domain';
import fixture from '../contracts/fixtures.json';
import {boardShelfMaterials,boardTextPreview} from '../src/board-materials';
import {cardKey,newWorkspaceNote} from '../src/workspace-cards';

const seed=()=>structuredClone(fixture) as AppData;

test('资料侧栏合并项目与个人材料，优先本项目并保留已有引用版本',()=>{
  const d=seed(),pid='project-demo-01';
  const note=d.notes.find(n=>n.id==='note-demo-01')!;
  const revision=note.revisions[0];
  note.currentRevision=2;
  note.revisions.push({...revision,revision:2,body:'仅新修订出现'});
  const extra=newWorkspaceNote(d,'independent-test','2026-11-30','我的独立卡片','自由观察');
  const items=boardShelfMaterials(d,pid), keys=items.map(m=>cardKey(m.ref));
  assert.equal(new Set(keys).size,keys.length);
  assert.equal(items.find(m=>m.ref.id===note.id)?.ref.revision,1);
  assert.ok(!items.find(m=>m.ref.id===note.id)?.searchText.includes('仅新修订出现'));
  const ad=items.findIndex(m=>m.ref.id==='I05');
  assert.ok(ad>=0&&ad<items.findIndex(m=>m.ref.id==='DEMO-TEXT'));
  assert.equal(items.find(m=>m.ref.id===extra.id)?.project,false);
  assert.ok(items.find(m=>m.ref.id==='idea-demo-01')?.project);
  assert.ok(items.every((m,i)=>!m.project||i===0||items[i-1].project));
});

test('新白板可找回本人摘录与研究卡，私有资料和已移除卡不会出现',()=>{
  const d=seed(), empty='project-empty';
  const shared=boardShelfMaterials(d,empty);
  assert.ok(shared.some(m=>!m.project&&m.ref.kind==='idea'));
  const excerpt=shared.find(m=>m.ref.id==='note-demo-01')!;
  assert.ok(excerpt.kind.startsWith('摘录'));
  assert.ok(excerpt.searchText.includes(excerpt.description));
  d.notes.find(n=>n.id===excerpt.ref.id)!.trashedAt='2026-11-30';
  const ad=d.resources.find(r=>r.id==='I05')!;
  ad.visibility='private';ad.ownerId='someone-else';
  const items=boardShelfMaterials(d,empty);
  assert.ok(!items.some(m=>m.ref.id===ad.id||m.ref.id===excerpt.ref.id));
  d.session.userId=null;
  assert.deepEqual(boardShelfMaterials(d,empty),[]);
});

test('卡面只预览与标题不同的一段，保留原笔记和搜索内容',()=>{
  const body='保温瓶   版式\n\n  品牌文字在右侧。\n瓶身插图在左侧。';
  assert.equal(boardTextPreview('保温瓶 版式',body),'品牌文字在右侧。');
  assert.equal(boardTextPreview('保温瓶 版式','保温瓶  版式'),'');
  const d=seed();
  const idea=d.ideas[0];
  idea.title='保温瓶 版式';
  idea.body=body;
  const shelf=boardShelfMaterials(d,idea.projectId).find(item=>item.ref.id===idea.id)!;
  assert.ok(shelf.searchText.includes('瓶身插图在左侧。'));
  assert.equal(idea.body,body);
});
