import assert from 'node:assert/strict';
import test from 'node:test';
import type {AppData} from '../contracts/domain';
import fixture from '../contracts/fixtures.json';
import {withCourseFiles} from '../src/featured';
import {bookPageReadings, buildLiteratureGraph} from '../src/literature-relations';
import {craftBookId,craftCover,craftPageForId} from '../src/craft-book';
import {findNetworkEdge} from '../src/context-network';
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

test('画集在搜索与项目图各占一个节点，跨馆藏对读合并到同一条线并保留不同页的证据', async () => {
  const {withLocalPapers} = await import('../src/local-papers');
  const {withLocalImages} = await import('../src/local-images');
  const {buildProjectNetwork} = await import('../src/project-network');
  const {buildSearchNetwork} = await import('../src/search-network');
  const data = withLocalImages(withLocalPapers(seed()));
  const graph = buildLiteratureGraph(data.resources,data.contents);
  const nodes = new Map(graph.nodes.map(r=>[r.id,r]));
  const book=nodes.get(craftBookId)!;
  assert.ok(book);
  assert.ok(!graph.nodes.some(node=>node.id===craftCover.id || craftPageForId(node.id)));
  const links=graph.edges.filter(edge=>[edge.from,edge.to].includes(craftBookId));
  assert.equal(new Set(links.map(edge=>edge.from===craftBookId?edge.to:edge.from)).size,links.length);
  const pair=findNetworkEdge(links,'collection-artist-xu-fieldwork')!;
  assert.equal(pair.id,'collection-factory-art-tapestries');
  const records = [book,nodes.get(pair.to)!,data.resources.find(r=>r.id===craftCover.id)!];
  const search = buildSearchNetwork(data,records,new Map(),'匠韵炫彩');
  const projectId = 'project-empty';
  for (const {id} of records) {
    data.projectMembers.push({...data.projectMembers[0],id:'test-'+id,projectId,ref:{kind:'resource',id}});
  }
  const project = buildProjectNetwork(data,projectId);
  for (const result of [search,project]) {
    assert.deepEqual(result.nodes.filter(n=>n.kind==='resource').map(n=>n.id).sort(),[book.id,pair.to].sort());
    assert.equal(result.edges.filter(e=>e.group).length,1);
    const edge = findNetworkEdge(result.edges,'collection-factory-jacket');
    assert.ok(edge);
    assert.deepEqual(edge,pair);
    const excerpts=[edge,...edge.alternatives!].map(r=>r.evidence.find(e=>e.paperId===book.id)!);
    assert.deepEqual(excerpts.map(e=>e.page),[4,12,undefined]);
    assert.ok(excerpts[1].href?.includes('/'+book.id+'/read?view=pdf&page=12'));
    const image=excerpts[2];
    assert.ok(image.image?.src);
    assert.equal(image.href,'/resources/'+craftCover.id+'/read');
    assert.equal(image.linkLabel,'查看原图');
  }
  const readings=bookPageReadings(book);
  assert.equal(readings.length,57);
  assert.deepEqual(readings.find(r=>r.id==='collection-jacket-contents')!.evidence.map(e=>e.page),[undefined,2]);
  assert.deepEqual(buildLiteratureGraph([book],data.contents).edges,[]);
  const revised = {...book,versionId:'updated'};
  assert.deepEqual(bookPageReadings(revised),[]);
  assert.deepEqual(buildLiteratureGraph([revised,records[1]],data.contents).edges,[]);
});

test('旧项目只收录封面图时也归入画集，笔记仍能定位原图选区', async () => {
  const {withLocalPapers} = await import('../src/local-papers');
  const {withLocalImages} = await import('../src/local-images');
  const {buildProjectNetwork} = await import('../src/project-network');
  const data=withLocalImages(withLocalPapers(seed()));
  const projectId='project-empty';
  data.anchors.push({kind:'image',id:'jacket-selection',resourceId:craftCover.id,resourceVersionId:craftCover.version,
    x:0.1,y:0.1,width:0.2,height:0.2,isDemo:false});
  const note=data.notes[0];
  note.revisions.find(revision=>revision.revision===note.currentRevision)!.anchorIds=['jacket-selection'];
  data.projectMembers.push(
    {...data.projectMembers[0],projectId,id:'jacket',ref:{kind:'resource',id:craftCover.id}},
    {...data.projectMembers[0],projectId,id:'annotation',ref:{kind:'note',id:note.id}},
  );
  const graph=buildProjectNetwork(data,projectId);
  assert.deepEqual(graph.nodes.filter(node=>node.kind==='resource').map(node=>node.id),[craftBookId]);
  const source=graph.edges.find(edge=>edge.to===craftBookId && edge.category==='笔记来源')!;
  assert.equal(source.evidence[1].href,'/resources/'+craftCover.id+'/read?anchorId=jacket-selection');
});
