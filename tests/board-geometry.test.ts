import test from 'node:test';
import assert from 'node:assert/strict';
import {boardBounds,fitBoard,fitIfOutside,centerNode,zoomBoard,gestureKind,freeCardPosition,screenToBoard,selectionBox,selectedInBox,zoomAtPoint} from '../src/board-geometry';
test('适应画布包含所有分散卡片，兼容负坐标与空画布',()=>{
  const cards=[{x:-200,y:40,width:260,height:220},{x:2400,y:1800,width:320,height:260}];
  const view=fitBoard(cards,900,520);
  for(const n of cards){assert.ok(n.x*view.zoom+view.x>=0);assert.ok(n.y*view.zoom+view.y>=0);assert.ok((n.x+n.width)*view.zoom+view.x<=900);assert.ok((n.y+n.height)*view.zoom+view.y<=520);}
  assert.deepEqual(fitBoard([],900,520),{x:0,y:0,zoom:1});
  assert.deepEqual(boardBounds([],20),null);
});
test('窄屏只临时适配全部不可见的卡片，保留局部可见的已保存位置',()=>{
  const cards=[{x:60,y:60,width:260,height:160},{x:390,y:60,width:260,height:160}];
  const saved={x:431,y:0,zoom:1};
  for(const width of [390,480])assert.deepEqual(fitIfOutside(cards,saved,width,720),fitBoard(cards,width,720));
  assert.equal(fitIfOutside(cards,saved,492,720),null);
  assert.equal(fitIfOutside(cards,{x:-300,y:0,zoom:.5},390,720),null);
  assert.equal(fitIfOutside(cards,{x:0,y:-110,zoom:.5},390,720)?.zoom,fitBoard(cards,390,720).zoom);
  assert.equal(fitIfOutside(cards,saved,0,720),null);
  assert.equal(fitIfOutside([],saved,390,720),null);
  assert.deepEqual(saved,{x:431,y:0,zoom:1});
});
test('定位让卡片居中，缩放保留当前画布中心位置',()=>{
  const n={x:1400,y:800,width:260,height:180},v=centerNode(n,800,600,.8);
  assert.equal((n.x+n.width/2)*v.zoom+v.x,400);assert.equal((n.y+n.height/2)*v.zoom+v.y,300);
  const z=zoomBoard(v,1.2,800,600);
  assert.ok(Math.abs((400-v.x)/v.zoom-(400-z.x)/z.zoom)<1e-9);
  assert.ok(Math.abs((300-v.y)/v.zoom-(300-z.y)/z.zoom)<1e-9);
});
test('中键优先平移，归档允许浏览且不能拖动卡片，右键不操作',()=>{
  for(const readonly of [false,true]){assert.equal(gestureKind(1,false,false,true,readonly),'pan');assert.equal(gestureKind(0,true,false,true,readonly),'pan');assert.equal(gestureKind(0,false,true,false,readonly),'pan');assert.equal(gestureKind(2,true,true,true,readonly),null);}
  assert.equal(gestureKind(0,false,false,true,false),'node');assert.equal(gestureKind(0,false,false,true,true),null);assert.equal(gestureKind(0,false,false,false,false),null);
});
test('新增卡片不会覆盖已有材料或研究问题',()=>{
  const nodes=[{x:60,y:60,width:260,height:180},{x:390,y:60,width:260,height:180},{x:60,y:300,width:260,height:190},{x:390,y:300,width:260,height:160}];
  const before=structuredClone(nodes);
  for(let i=0;i<12;i++){const p=freeCardPosition(nodes);assert.ok(nodes.every(n=>p.x+280<=n.x||p.x>=n.x+n.width+20||p.y+200<=n.y||p.y>=n.y+n.height+20));nodes.push({...p,width:260,height:180});}
  assert.deepEqual(nodes.slice(0,4),before);
});

test('双击建卡和拖入材料按平移、缩放后的指针落点放置，支持负坐标',()=>{
  const view={x:450,y:-40,zoom:.5};
  assert.deepEqual(screenToBoard({x:250,y:300},view),{x:-400,y:680});
});

test('反向框选与 Shift 框选保留相交卡片并去重',()=>{
  const box=selectionBox({x:20,y:10},{x:-20,y:-10});
  const nodes=[{id:'a',x:-80,y:-30,width:65,height:100},{id:'b',x:16,y:9,width:4,height:4},
    {id:'c',x:21,y:-3,width:10,height:8}];
  assert.deepEqual(selectedInBox(nodes,box),['a','b']);
  assert.deepEqual(selectedInBox(nodes,box,['c','b']),['c','b','a']);
  const anchor={x:90,y:120},view={x:-50,y:20,zoom:.7};
  assert.deepEqual(screenToBoard(anchor,zoomAtPoint(view,1.4,anchor)),screenToBoard(anchor,view));
});
