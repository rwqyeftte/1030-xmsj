import test from 'node:test';
import assert from 'node:assert/strict';
import type {AppData} from '../contracts/domain';
import fixtures from '../contracts/fixtures.json';
import {workbenchUrl, canvasUrl, lastCanvasUrl, lastOpenedCanvas, lastOpenedProject, rememberCanvas, resolveBoardLocation} from '../src/workbench-navigation';

test('the workbench directory is independent of the optional last active canvas for this user', () => {
  const data = structuredClone(fixtures) as AppData;
  const entries = new Map<string,string>();
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {configurable:true, value:{
    setItem: (key:string, value:string) => entries.set(key,value),
    getItem: (key:string) => entries.get(key) ?? null,
  }});
  try {
    const [first, second] = data.projects.filter(project => project.status === 'active');
    const userId = data.session.userId!;
    assert.equal(lastOpenedProject(data), undefined);
    assert.equal(workbenchUrl,'/me/projects');
    assert.equal(lastOpenedCanvas(data),undefined);
    assert.equal(lastCanvasUrl({...data,projects:[]}),undefined);
    rememberCanvas(first, userId);
    rememberCanvas(second, userId);
    first.updatedAt = '2100-01-01';
    assert.equal(lastCanvasUrl(data),canvasUrl(second.id));
    assert.equal(lastOpenedCanvas(data)?.project.id,second.id);
    assert.equal(lastOpenedCanvas(data)?.board,undefined);
    assert.equal(lastOpenedProject(data)?.id, second.id);
    assert.equal(lastOpenedProject({...data, session:{userId:null,isDemo:true}}), undefined);
    const other = {...first, ownerId:'another-user'};
    rememberCanvas(other, userId);
    assert.equal(lastOpenedProject(data)?.id, second.id);
    assert.equal(lastOpenedProject({...data, projects:[first]}), undefined);
    second.status = 'archived';
    assert.equal(lastOpenedProject(data), undefined);
    assert.equal(lastCanvasUrl(data),undefined);
    entries.set('literature-center:last-canvas:'+userId,first.id);
    assert.equal(lastOpenedCanvas(data)?.project.id,first.id);
    assert.equal(lastCanvasUrl(data),canvasUrl(first.id));
    assert.equal(canvasUrl('a b'), '/me/projects/a%20b/archive?view=board');
  } finally {
    if(previous)Object.defineProperty(globalThis, 'localStorage', previous);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});

test('returning to the canvas restores the selection, while a source link targets its specific card', () => {
  const {boardNodes,boardViews} = fixtures as AppData;
  const nodes = boardNodes.filter(node => node.projectId === boardViews[0].projectId);
  const [a,b] = nodes;
  const saved = {...boardViews[0], selectedNodeIds:[b.id,'removed',a.id], mode:'preview' as const, view:'files' as const};
  const resume = resolveBoardLocation(new URLSearchParams('view=board'), saved, nodes);
  assert.deepEqual(resume, {view:'board', mode:'preview', selected:[b.id,a.id]});
  const deepLink = resolveBoardLocation(new URLSearchParams({focusNodeId:a.id,view:'board'}), saved, nodes);
  assert.deepEqual(deepLink.selected, [a.id]);
  const stale = resolveBoardLocation(new URLSearchParams({focusNodeId:'deleted'}), saved, nodes);
  assert.deepEqual(stale.selected, []);
  assert.equal(stale.mode, 'overview');
});
