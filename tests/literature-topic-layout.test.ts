import assert from 'node:assert/strict';
import test from 'node:test';
import type {AppData} from '../contracts/domain';
import fixture from '../contracts/fixtures.json';
import {withCourseFiles} from '../src/featured';
import {withLocalPapers} from '../src/local-papers';
import {buildLiteratureGraph} from '../src/literature-relations';
import {indexNetwork,graphScope} from '../src/literature-network';
import {layoutTopicGraph} from '../src/literature-topic-layout';
import {buildProjectNetwork} from '../src/project-network';
import {buildSearchNetwork} from '../src/search-network';
import {searchCatalog} from '../src/search';

const data=withLocalPapers(withCourseFiles(structuredClone(fixture) as AppData));
const project=buildProjectNetwork(data,'project-demo-01');
const query='保温瓶';
const hits=searchCatalog(data,new URLSearchParams({q:query}));
const search=buildSearchNetwork(data,hits.results,hits.evidence,query);

test('检索与项目使用原始资料类别，保留独立卡片与共享主题',()=>{
  for (const graph of [search,project]) {
    for (const node of graph.nodes.filter(n=>n.kind==='resource')) {
      assert.equal(node.mediaType,data.resources.find(r=>r.id===node.id)!.mediaType);
    }
    assert.ok(graph.nodes.some(n=>n.facet==='subjects'));
  }
  assert.ok(project.nodes.some(n=>n.kind==='idea'));
  const layout=layoutTopicGraph(search,false);
  const center=layout.nodes.find(n=>n.paper.kind==='query')!;
  assert.ok(Math.abs(center.x-layout.width/2)<layout.width*.1);
  assert.ok(Math.abs(center.y-layout.height/2)<layout.height*.15);
});

test('馆藏各主题、检索和白板在不同宽度保留全部关系，标题不重叠，直线不超出画布',()=>{
  const library=buildLiteratureGraph(data.resources,data.contents);
  const {members}=indexNetwork(library);
  const topics=Array.from(members.keys(),key=>graphScope(library,members,key));
  for (const graph of [project,search,...topics]) {
    for (const available of [320,720,1200]) {
      const {nodes,lines,width,height}=layoutTopicGraph(graph,available<535,available);
      assert.deepEqual(new Set(nodes.map(n=>n.paper.id)),new Set(graph.nodes.map(n=>n.id)));
      assert.deepEqual(new Set(lines.map(l=>l.edge.id)),new Set(graph.edges.map(e=>e.id)));
      for (const [i,a] of nodes.entries()) {
        assert.ok(a.lines.length<=2);
        for (const b of nodes.slice(i+1)) {
          const separate=Math.abs(a.x-b.x)>=(a.width+b.width)/2 || a.y+a.height<=b.y || b.y+b.height<=a.y;
          assert.ok(separate,a.paper.title+' / '+b.paper.title);
        }
      }
      for (const {edge,path} of lines) {
        const parts=path.split(' ');
        assert.deepEqual([parts[0],parts[3],parts.length],['M','L',6]);
        const points=[parts[1],parts[2],parts[4],parts[5]].map(Number);
        assert.ok(points.every((v,i)=>v>=0 && v<=(i%2 ? height : width)),edge.id);
        assert.ok(Math.hypot(points[2]-points[0],points[3]-points[1])>16,edge.id);
      }
    }
  }
});

test('同一对节点的反向关系平行分开，两条线可单独点选',()=>{
  const edge=search.edges[0];
  const graph={
    nodes:search.nodes.filter(n=>n.id===edge.from || n.id===edge.to),
    edges:[edge,{...edge,id:'inverse',from:edge.to,to:edge.from}]
  };
  for (const width of [320,720,1200]) {
    const {lines}=layoutTopicGraph(graph,width<535,width);
    const [[x1,y1,x2,y2],[x3,y3,x4,y4]]=lines.map(({path})=>path.split(' ').filter(v=>v!=='M' && v!=='L').map(Number));
    const dx=x2-x1,dy=y2-y1;
    assert.ok(Math.abs(dx*(y4-y3)-dy*(x4-x3))<1e-6);
    assert.ok(dx*(x4-x3)+dy*(y4-y3)<0);
    assert.ok(Math.abs(dx*(y3-y1)-dy*(x3-x1))/Math.hypot(dx,dy)>=20);
  }
});
