import assert from 'node:assert/strict';
import test from 'node:test';
import type {AppData,ObjectRef} from '../contracts/domain';
import fixture from '../contracts/fixtures.json';
import {withCourseFiles} from '../src/featured';
import {buildProjectNetwork} from '../src/project-network';
import {projectNetworkUrl} from '../src/workbench-navigation';

const demo='project-demo-01';
const seed=()=>withCourseFiles(structuredClone(fixture) as AppData);
const add=(d:AppData,projectId:string,ref:ObjectRef)=>d.projectMembers.push({...d.projectMembers[0],id:'member-'+ref.id,projectId,ref});

test('项目汇集未摆放资料、笔记、子白板和独立卡，去重并保留双侧原始定位',()=>{
  const d=seed();
  d.whiteboards=[{id:'child',projectId:demo,title:'版面观察'}];
  const nested={...d.boardNodes[0],id:'nested',boardId:'child',ref:{kind:'resource' as const,id:'A02'}};
  d.boardNodes.push(nested,{...nested,id:'nested-copy',ref:{kind:'resource',id:'A01'}});
  d.edgeBindings.push({id:'child-line',sourceNodeId:'nested',targetNodeId:'nested-copy',label:'案例对照',relationId:null});
  d.ideas[0].body+=' @[论文](resource:A02) @[同一论文](resource:A02) @[范围外](resource:A03)';
  const graph=buildProjectNetwork(d,demo);
  assert.equal(graph.edges.filter(e=>e.category==='笔记关联').length,1);
  assert.equal(graph.edges.filter(e=>e.category==='卡片引用').length,1);
  assert.equal(graph.nodes.filter(n=>n.id==='A01').length,1);
  assert.ok(graph.nodes.some(n=>n.id==='DEMO-VIDEO'));
  assert.ok(graph.nodes.some(n=>n.id==='idea:idea-demo-01'));
  assert.ok(!graph.nodes.some(n=>n.id==='A03'||n.id==='note:note-demo-03'));
  assert.ok(graph.edges.some(e=>e.id==='binding:child-line'&&e.summary.includes('版面观察')));
  assert.ok(graph.edges.some(e=>e.id==='object'&&e.evidence.every(v=>v.href?.includes('paragraphId='))));
  const compare=graph.edges.find(e=>e.id==='relation-demo-01')!;
  assert.deepEqual([compare.from,compare.to],['DEMO-TEXT','DEMO-IMAGE']);
  assert.deepEqual(compare.evidence.map(v=>v.href),[
    '/resources/DEMO-TEXT/read?anchorId=anchor-text-01','/resources/DEMO-IMAGE/read?anchorId=anchor-image-01',
  ]);
  const source=graph.edges.find(e=>e.from==='note:note-demo-01'&&e.to==='DEMO-TEXT')!;
  assert.equal(source.label,'摘录自');
  assert.equal(source.evidence[1].quote,d.anchors.find(a=>a.kind==='text')!.quote);
  assert.ok(graph.edges.every(e=>e.from!==e.to&&[e.from,e.to].every(id=>graph.nodes.some(n=>n.id===id))));
  assert.equal(projectNetworkUrl(demo,'child'),'/me/projects/project-demo-01/archive?view=network&boardId=child');
});

test('项目范围、权限和回收站限制同时适用于节点、原文和连线',()=>{
  const d=seed(),ref={kind:'resource' as const,id:'A04'};
  add(d,'project-empty',ref);
  add(d,demo,{kind:'resource',id:'PRIVATE-DEMO'});
  d.resources.find(r=>r.id==='PRIVATE-DEMO')!.ownerId='different-owner';
  d.notes[0].trashedAt='today';
  d.boardNodes.push({...d.boardNodes[0],id:'other-project-placement',projectId:'project-empty',ref});
  d.edgeBindings.push({id:'outside',relationId:null,sourceNodeId:'node-1',targetNodeId:'other-project-placement'});
  const empty=buildProjectNetwork(d,'project-empty'),graph=buildProjectNetwork(d,demo);
  assert.deepEqual(empty.nodes.map(n=>n.id),['A04']);
  assert.deepEqual(empty.edges,[]);
  assert.ok(!graph.nodes.some(n=>['PRIVATE-DEMO','note:note-demo-01','A04'].includes(n.id)));
  assert.ok(!graph.edges.some(e=>e.id==='binding:outside'||e.to==='note:note-demo-01'||e.from==='note:note-demo-01'));
  d.projects.find(p=>p.id===demo)!.status='archived';
  assert.deepEqual(buildProjectNetwork(d,demo),graph);
  d.session.userId='different-owner';
  assert.deepEqual(buildProjectNetwork(d,demo),{nodes:[],edges:[]});
  d.session.userId=null;
  assert.deepEqual(buildProjectNetwork(d,'missing'),{nodes:[],edges:[]});
});

test('笔记来源使用项目固定版本，失效选段不作为原文，撤销项目关系后不重画其绑定',()=>{
  const d=seed();
  const note=d.notes[0],original=note.revisions[0].body;
  note.revisions.push({...note.revisions[0],revision:2,body:'新版本内容',anchorIds:['anchor-image-01']});
  note.currentRevision=2;
  const graph=buildProjectNetwork(d,demo);
  const source=graph.edges.find(e=>e.from==='note:note-demo-01'&&e.category==='笔记来源')!;
  assert.equal(source.to,'DEMO-TEXT');
  assert.equal(source.evidence[0].quote,original);
  d.anchors.find(a=>a.id==='anchor-text-01')!.resourceVersionId='older-file';
  d.relations[0].state='inactive';
  const changed=buildProjectNetwork(d,demo);
  assert.ok(!changed.edges.some(e=>e.from==='note:note-demo-01'&&e.category==='笔记来源'));
  assert.ok(!changed.edges.some(e=>e.id==='relation-demo-01'||e.id==='binding:edge-1'));
  assert.ok(changed.edges.every(e=>e.evidence.every(v=>!v.href?.includes('anchor-text-01'))));
});
