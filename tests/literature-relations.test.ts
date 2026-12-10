import assert from 'node:assert/strict';
import test from 'node:test';
import type {AppData} from '../contracts/domain';
import fixture from '../contracts/fixtures.json';
import {withCourseFiles} from '../src/featured';
import {buildLiteratureGraph} from '../src/literature-relations';
import {paperParagraphs} from '../src/paper-text';
import {searchCatalog} from '../src/search';

const seed = () => withCourseFiles(structuredClone(fixture) as AppData);

test('馆内四篇论文有三条对读关系，每条证据逐字连续，原文链接定位到该段', () => {
  const {resources, contents} = seed();
  const graph = buildLiteratureGraph(resources.filter(r=>r.mediaType==='paper'), contents);
  assert.deepEqual(graph.nodes.map(p => p.id), ['A01', 'A02', 'A03', 'A04']);
  assert.deepEqual(graph.edges.map(e => [e.id,e.from,e.to]), [
    ['object','A01','A02'], ['method','A02','A03'], ['theme','A03','A04']
  ]);
  for (const edge of graph.edges) {
    for (const evidence of edge.evidence) {
      const url = new URL(evidence.href, 'https://example.test');
      assert.equal(url.pathname, '/resources/' + evidence.paperId + '/read');
      assert.equal(url.searchParams.get('view'), 'text');
      const source = paperParagraphs(evidence.paperId).find(row => row.id === url.searchParams.get('paragraphId'))!;
      assert.equal(source.page, evidence.page);
      assert.equal(source.heading, evidence.heading);
      assert.ok(source.text.includes(evidence.quote));
      assert.ok(evidence.highlights.every(term => evidence.quote.includes(term)));
    }
  }
});

test('沿用搜索和筛选的命中范围，单篇和无结果也能表示', () => {
  const data = seed();
  const searchGraph = (q: string) => {
    const {results} = searchCatalog(data, new URLSearchParams({q,types:'paper'}));
    return buildLiteratureGraph(results, data.contents);
  };
  const packaging = searchGraph('包装设计');
  assert.deepEqual(packaging.nodes.map(n => n.id), ['A01', 'A02']);
  assert.deepEqual(packaging.edges.map(e => e.id), ['object']);
  const single = searchGraph('知识图谱视角下的设计元研究管窥');
  assert.deepEqual(single.nodes.map(n => n.id), ['A04']);
  assert.deepEqual(single.edges, []);
  assert.deepEqual(searchGraph('不存在的论文题名'), {nodes: [], edges: []});
});

test('内容失效时不展示旧版本证据，其他仍可访问的论文不受影响', () => {
  const data = seed();
  const a01 = data.resources.find(r => r.id === 'A01')!;
  a01.visibility = 'private';
  const a04 = data.resources.find(r => r.id === 'A04')!;
  a04.versionId += '-updated';
  const a03 = data.resources.find(r => r.id === 'A03')!;
  const text = data.contents.find(c => c.id === a03.contentId)!;
  assert.equal(text.kind, 'text');
  if (text.kind !== 'text') throw new Error('缺少 A03 文字版');
  text.paragraphs = text.paragraphs.map(p => p.id.endsWith('-abstract') ? {...p,text:'原段落已修订'} : p);
  const changed = buildLiteratureGraph(data.resources.filter(r=>r.mediaType==='paper'), data.contents);
  assert.deepEqual(changed.nodes.map(n => n.id), ['A02', 'A03']);
  assert.deepEqual(changed.edges, []);
});

test('新增馆藏按原件版本和检索范围组网；每条连线两端各有可定位的证据', async () => {
  const {withLocalPapers,localPaper} = await import('../src/local-papers');
  const {resources,contents} = withLocalPapers(seed());
  const graph = buildLiteratureGraph(resources,contents);
  assert.equal(graph.nodes.filter(n => n.catalogOrigin === 'local_catalog').length,
    resources.filter(n => n.catalogOrigin === 'local_catalog').length);
  assert.equal(new Set(graph.edges.map(e => e.id)).size, graph.edges.length);
  assert.ok(graph.edges.some(e => e.direction === 'cites'));
  assert.ok(graph.edges.some(e => e.from === 'A04' && e.to.startsWith('LP-')));
  const ids = new Set(graph.nodes.map(n => n.id));
  for (const edge of graph.edges) {
    assert.ok(edge.summary.trim() && edge.summary !== edge.label, edge.id);
    assert.notEqual(edge.from, edge.to);
    assert.deepEqual(edge.evidence.map(e => e.paperId), [edge.from,edge.to]);
    for (const e of edge.evidence) {
      assert.ok(ids.has(e.paperId));
      assert.ok(e.quote.trim() && e.highlights.length && e.highlights.every(h => e.quote.includes(h)));
      const local = localPaper(e.paperId);
      if (!local) continue;
      const url = new URL(e.href,'http://localhost');
      assert.equal(url.pathname,'/resources/'+e.paperId+'/read');
      assert.equal(url.searchParams.get('view'),'pdf');
      assert.equal(url.searchParams.get('page'),String(e.page));
      assert.ok(Number.isSafeInteger(e.page) && e.page >= 1 && e.page <= local.pageCount);
    }
  }
  const pair = graph.edges.find(e => e.id === 'tianjin-carpets')!;
  const sources = resources.filter(n => n.id === pair.from || n.id === pair.to);
  assert.ok(buildLiteratureGraph(sources,contents).edges.some(e => e.id === pair.id));
  assert.deepEqual(buildLiteratureGraph(sources.slice(0,1),contents).edges,[]);
  const updated = sources.map((r,i) => i ? {...r,versionId:r.versionId+'-new'} : r);
  assert.equal(buildLiteratureGraph(updated,contents).nodes.length,1);
  assert.deepEqual(buildLiteratureGraph(updated,contents).edges,[]);
  const hidden = sources.map((r,i) => i ? {...r,visibility:'private' as const} : r);
  assert.deepEqual(buildLiteratureGraph(hidden,contents).edges,[]);
});

test('公开检索与白板使用同一条图文证据，图像端回到原图且不产生页码', async () => {
  const {withLocalPapers} = await import('../src/local-papers');
  const {withLocalImages} = await import('../src/local-images');
  const {buildProjectNetwork} = await import('../src/project-network');
  const {buildSearchNetwork} = await import('../src/search-network');
  const {craftItem} = await import('../src/catalog-sources');
  const data = withLocalImages(withLocalPapers(seed()));
  const graph = buildLiteratureGraph(data.resources,data.contents);
  const nodes = new Map(graph.nodes.map(r=>[r.id,r]));
  const coverPair = graph.edges.find(edge=>edge.evidence.some(e=>e.image && nodes.get(e.paperId)?.mediaType==='image'
    && craftItem(nodes.get(e.paperId)!)) && edge.evidence.some(e=>nodes.get(e.paperId)?.mediaType!=='image'));
  assert.ok(coverPair,'画集封面和图文分件应有可核验的对读关系');
  const sourceIds = [coverPair.from,coverPair.to];
  const records = sourceIds.map(id=>nodes.get(id)!);
  const search = buildSearchNetwork(data,records,new Map(),'匠韵炫彩');
  const projectId = 'project-empty';
  for (const id of sourceIds) {
    data.projectMembers.push({...data.projectMembers[0],id:'test-'+id,projectId,ref:{kind:'resource',id}});
  }
  const project = buildProjectNetwork(data,projectId);
  for (const result of [search,project]) {
    const edge = result.edges.find(item=>item.id===coverPair.id);
    assert.ok(edge);
    assert.deepEqual(edge.evidence,coverPair.evidence);
    assert.ok(edge.evidence.every(e=>e.href?.startsWith('/resources/'+e.paperId+'/read')));
    const image = edge.evidence.find(e=>nodes.get(e.paperId)?.mediaType==='image')!;
    assert.ok(image.image?.src);
    assert.equal(image.page,undefined);
    assert.equal(image.linkLabel,'查看原图');
  }
  assert.ok(graph.edges.some(e=>Boolean(craftItem(nodes.get(e.from)!))!==Boolean(craftItem(nodes.get(e.to)!))),
    '画集与旧馆藏之间应有独立的关联依据');
  const removed = buildSearchNetwork(data,records.slice(0,1),new Map(),'匠韵炫彩');
  assert.ok(!removed.edges.some(e=>e.id===coverPair.id));
  const revised = records.map((r,i)=>i===0?{...r,versionId:'updated'}:r);
  assert.ok(!buildLiteratureGraph(revised,data.contents).edges.some(e=>e.id===coverPair.id));
});
