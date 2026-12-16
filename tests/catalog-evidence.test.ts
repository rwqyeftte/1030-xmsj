import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import type {AppData} from '../contracts/domain';
import fixture from '../contracts/fixtures.json';
import comparisons from '../contracts/catalog-evidence-relations.json';
import {withCourseFiles} from '../src/featured';
import {withLocalImages} from '../src/local-images';
import {withLocalPapers} from '../src/local-papers';
import {bookPageReadings,buildLiteratureGraph} from '../src/literature-relations';
import {craftBookId,craftCover,craftPageForId} from '../src/craft-book';

function readContract<T>(name: string): T {
  return JSON.parse(readFileSync(new URL('../contracts/'+name+'.json', import.meta.url), 'utf8'));
}

type Paper = {id:string; version:string; filename:string; materialNote?:string};
type Image = {id:string; version:string; caption:string; description:string};
type Excerpt = {paperId:string; kind:string; catalogNote?:boolean; heading:string; version:string; page?:number; quote:string; highlights:string[]};

test('每条补录关系的两端都有可复核的原页、原图或明确标注的编目依据', () => {
  const papers = new Map([...readContract<Paper[]>('local-paper-catalog'),
    ...readContract<Paper[]>('craft-paper-catalog')].map(p => [p.id, p]));
  const images = new Map([...readContract<Image[]>('local-image-catalog'),
    ...readContract<Image[]>('craft-image-catalog')].map(i => [i.id, i]));
  type Pages = Record<string,{version:string; pages:string[]}>;
  const localText: Pages = {...readContract<Pages>('local-paper-pages'), ...readContract<Pages>('craft-paper-pages')};
  const courseText = readContract<Record<string,string[]>>('pdf-passages');
  const courseImages = {...readContract<Record<string,{description:string}>>('featured-images'),
    ...readContract<Record<string,{description:string}>>('new-arrivals-images')};
  const courseVersions = new Map(fixture.resources.map(r => [r.id,r.versionId]));
  const used = new Set<string>();
  const pairKeys = new Set<string>();
  assert.equal(new Set(comparisons.map(r => r.id)).size,comparisons.length);
  for (const relation of comparisons) {
    const evidence: Excerpt[] = relation.evidence;
    assert.equal(evidence.length,2,relation.id);
    assert.notEqual(evidence[0].paperId,evidence[1].paperId,relation.id);
    const pair = evidence.map(e => e.paperId).sort().join('/');
    assert.ok(!pairKeys.has(pair),relation.id);
    pairKeys.add(pair);
    for (const source of evidence) {
      const {paperId:id, page, kind, quote} = source;
      const paper = papers.get(id), image = images.get(id);
      assert.equal(source.version, paper?.version ?? image?.version ?? courseVersions.get(id), relation.id);
      let fields: (string|undefined)[];
      if (kind === 'pdf') {
        assert.ok(page && Number.isInteger(page) && page > 0,relation.id);
        fields = [(localText[id]?.pages ?? courseText[id] ?? [])[page-1]];
      } else if (kind === 'record') {
        assert.ok(paper && source.heading.includes('编目'),relation.id);
        fields = [paper.filename, paper.materialNote];
      } else {
        assert.equal(kind,'image',relation.id);
        assert.equal(page,undefined,relation.id);
        const isCatalogNote = source.heading === '原图画面编目' || source.heading === '馆藏照片编目';
        assert.equal(source.catalogNote === true,isCatalogNote,relation.id);
        fields = isCatalogNote ? [image?.description,courseImages[id]?.description] : [image?.caption];
      }
      assert.ok(quote.trim() && fields.some(field => field?.includes(quote)),relation.id+' '+id);
      assert.ok(source.highlights.length && source.highlights.every(h => h.length && quote.includes(h)),relation.id);
      used.add(id);
    }
    if ('direction' in relation) {
      assert.equal(relation.direction,'cites');
      assert.equal(relation.evidence[0].heading,'参考文献');
      assert.equal(relation.evidence[1].heading,'被引文献题名页');
    }
  }
  for (const record of [...readContract<Paper[]>('craft-paper-catalog'),...readContract<Image[]>('craft-image-catalog')]) {
    assert.ok(used.has(record.id),record.id);
  }
});

test('混合馆藏中每条已核对关系都能打开双方原件，隐藏一端后该关系随之消失', () => {
  const data = withLocalImages(withLocalPapers(withCourseFiles(structuredClone(fixture) as AppData)));
  const graph = buildLiteratureGraph(data.resources,data.contents);
  const book = graph.nodes.find(node=>node.id===craftBookId)!;
  const pairs = graph.edges.flatMap(edge=>[edge,...edge.alternatives??[]]);
  const actual = new Map([...pairs,...bookPageReadings(book)].map(item => [item.id,item]));
  for (const relation of comparisons) {
    const edge = actual.get(relation.id);
    assert.ok(edge,relation.id);
    for (const [i,evidence] of edge.evidence.entries()) {
      const source=relation.evidence[i];
      const page=craftPageForId(source.paperId);
      const cover=source.paperId===craftCover.id;
      assert.equal(evidence.paperId, page || cover ? craftBookId : source.paperId);
      assert.equal(evidence.page,page?.order ?? source.page);
      assert.equal(evidence.quote,source.quote);
      const url = new URL(evidence.href,'http://localhost');
      assert.equal(url.pathname,'/resources/'+(cover?craftCover.id:evidence.paperId)+'/read');
      if (evidence.page) assert.equal(url.searchParams.get('page'),String(evidence.page));
    }
  }
  const bicycle = graph.edges.find(edge=>edge.id==='collection-cycle-fig1-21')!;
  const before = data.resources.filter(r => r.id===bicycle.from || r.id===bicycle.to);
  const check = (resources: typeof before) => buildLiteratureGraph(resources,data.contents).edges.some(e => e.id===bicycle.id);
  assert.ok(check(before));
  assert.ok(!check(before.map(r=>r.id===bicycle.to?{...r,versionId:r.versionId+'-replaced'}:r)));
  assert.ok(!check(before.filter(r=>r.id!==bicycle.to)));
});
