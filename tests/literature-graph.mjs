import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {chromium, expect} from '@playwright/test';

const readCatalog = async file => JSON.parse(await readFile(new URL('../contracts/' + file, import.meta.url), 'utf8'));
const [papers, texts, localPapers, relations] = await Promise.all([
  readCatalog('course-articles.json'), readCatalog('paper-texts.json'), readCatalog('local-paper-catalog.json'),
  Promise.all([readCatalog('local-paper-relations.json'),readCatalog('catalog-evidence-relations.json')]).then(rows=>rows.flat())
]);
const comparisons = [
  {id:'method',label:'归纳设计特征', passages:['A02-p2-features','A03-p1-abstract']},
  {id:'object',label:'包装设计', passages:['A01-p2-intro','A02-p1-abstract']},
  {id:'theme',label:'人机交互', passages:['A03-p1-abstract','A04-p2-structure']}
];
const searchPath = '/search/results?' + new URLSearchParams({q:'设计', types:'paper'});

const carpet = '地毯与纹样';
const [book, plates, jackets] = await Promise.all([
  readCatalog('craft-book.json'), readCatalog('craft-paper-catalog.json'), readCatalog('craft-image-catalog.json')
]);
const bookSources = new Set([...plates,...jackets].map(item=>item.id));
const carpetEdges = [];
const bookNeighbors = new Set();
for (const edge of relations.filter(item => item.group === carpet)) {
  const evidence = edge.evidence.map(e=>bookSources.has(e.paperId) ? {...e,paperId:book.id} : e);
  if (evidence.some(e=>e.paperId===book.id)) {
    const other = evidence.find(e=>e.paperId!==book.id);
    if (!other || bookNeighbors.has(other.paperId)) continue;
    bookNeighbors.add(other.paperId);
  }
  carpetEdges.push({...edge,evidence});
}
const carpetIds = [...new Set(carpetEdges.flatMap(edge => edge.evidence.map(e => e.paperId)))].sort();

function mapEdge(page,id) {
  return page.locator('[data-edge-id="' + id + '"]');
}

function graphIds(graph, attribute) {
  return graph.locator('[' + attribute + ']').evaluateAll(
    (elements, key) => elements.map(element => element.getAttribute(key)).sort(), attribute
  );
}

function pageQuery(page) {
  const url = new URL(page.url());
  return (url.hash.startsWith('#/') ? new URL(url.hash.slice(1),url) : url).searchParams;
}

async function checkCarpetMap(page) {
  const graph = page.getByTestId('literature-graph');
  await expect.poll(() => graphIds(graph,'data-paper-id')).toEqual(carpetIds);
  await expect.poll(() => graphIds(graph,'data-edge-id')).toEqual(carpetEdges.map(e => e.id).sort());
}

async function linePoint(page,id) {
  const edge = mapEdge(page,id);
  await edge.scrollIntoViewIfNeeded();
  const point = await edge.evaluate(path => {
    const matrix = path.getScreenCTM();
    const length = path.getTotalLength();
    for (let i = 5; i < 95; i += 3) {
      const {x,y} = path.getPointAtLength(length * i / 100).matrixTransform(matrix);
      if (document.elementFromPoint(x,y)?.closest('[data-edge-id]') === path) return {x,y};
    }
    return null;
  });
  expect(point, '可直接点击的连线 ' + id).not.toBeNull();
  return point;
}

async function clickLine(page,id,touch = false) {
  const point = await linePoint(page,id);
  if (touch) await page.touchscreen.tap(point.x,point.y);
  else await page.mouse.click(point.x,point.y);
  await expect(mapEdge(page,id)).toHaveAttribute('aria-pressed','true');
  await expect(page.getByRole('tooltip')).toBeHidden();
}

async function checkPreview(page,edge) {
  const tooltip = page.getByRole('tooltip');
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toContainText(edge.summary);
  await expect.poll(() => tooltip.evaluate(el => new Promise(resolve => {
    const observer = new IntersectionObserver(([entry]) => {
      observer.disconnect();
      resolve(entry.intersectionRatio);
    });
    observer.observe(el);
  }))).toBeGreaterThan(0.99);
  await expect.poll(() => page.locator('[data-paper-id][data-preview="true"]').evaluateAll(nodes =>
    nodes.map(node => node.getAttribute('data-paper-id')).sort()
  )).toEqual(edge.evidence.map(source => source.paperId).sort());
}

async function hoverLine(page,edge) {
  const url = page.url();
  const {x,y} = await linePoint(page,edge.id);
  await page.mouse.move(x,y);
  await checkPreview(page,edge);
  await expect(mapEdge(page,edge.id)).toHaveAttribute('aria-pressed','false');
  expect(page.url()).toBe(url);
}

async function leavePreview(page) {
  await page.mouse.move(1,1);
  await expect(page.getByRole('tooltip')).toBeHidden();
  await expect(page.locator('[data-paper-id][data-preview="true"]')).toHaveCount(0);
}

async function courseGroup(page) {
  const scope = page.getByRole('combobox', {name:'主题范围'});
  if (await scope.count() && await scope.locator('option[value="课程论文"]').count()) {
    await scope.selectOption('课程论文');
  }
}

async function checkLocalSources(page, edge) {
  const panel = page.getByTestId('literature-evidence');
  await expect(panel.getByRole('heading',{level:3})).toHaveText(edge.label);
  for (const side of [0,1]) {
    const article = panel.getByRole('article').nth(side);
    const link = article.getByRole('link');
    const raw = await link.getAttribute('href');
    const path = new URL(raw,page.url());
    const id = path.pathname.split('/')[2];
    const target = Number(path.searchParams.get('page'));
    const expected = edge.evidence[side];
    expect(id).toBe(expected.paperId);
    expect(target).toBe(expected.page);
    const record = localPapers.find(p => p.id === id);
    expect(record).toBeTruthy();
    expect(target).toBeGreaterThan(0);
    expect(target).toBeLessThanOrEqual(record.pageCount);
    await expect(link).toContainText('PDF 第 ' + target + ' 页');
    await expect(article.getByRole('heading')).toHaveText(record.title);
    await expect(article.locator('blockquote')).toHaveText(expected.quote);
    await link.click();
    await expect(page.locator('.pdf-page-number')).toHaveText('第 ' + target + ' / ' + record.pageCount + ' 页',{timeout:25000});
    await page.getByRole('link',{name:/返回来源页面|返回原位置/}).click();
    await expect(panel.getByRole('heading',{level:3})).toHaveText(edge.label);
    await expect(mapEdge(page,edge.id)).toHaveAttribute('aria-pressed','true');
    await checkCarpetMap(page);
  }
}

async function checkEvidence(page, comparison) {
  await expect(mapEdge(page, comparison.id)).toHaveAttribute('aria-pressed','true');
  const panel = page.getByTestId('literature-evidence');
  await expect(panel.getByRole('heading',{level:3})).toHaveText(comparison.label);
  const articles = panel.getByRole('article');
  await expect(articles).toHaveCount(2);
  for (const [i, paragraphId] of comparison.passages.entries()) {
    const id = paragraphId.split('-')[0];
    const source = texts[id].find(p => p.id === paragraphId);
    const article = articles.nth(i);
    await expect(article.getByRole('heading')).toHaveText(papers[id].title);
    const quote = article.locator('blockquote');
    const excerpt = await quote.innerText();
    expect(excerpt.length).toBeGreaterThan(0);
    expect(source.text).toContain(excerpt);
    expect(await quote.locator('mark').count()).toBeGreaterThan(0);
    const link = article.getByRole('link',{name:'阅读原文：' + papers[id].title});
    await expect(link).toContainText('节选第 ' + source.page + ' 页');
    await expect(link).toHaveAttribute('href',new RegExp(paragraphId));
  }
}

async function readAndReturn(page, comparison, side) {
  const paragraphId = comparison.passages[side];
  const id = paragraphId.split('-')[0];
  await page.getByRole('link',{name:'阅读原文：' + papers[id].title,exact:true}).click();
  await expect(page).toHaveURL(new RegExp('/resources/' + id + '/read\\?.*paragraphId=' + paragraphId));
  const target = page.getByTestId('reader-content').locator('[data-current-paragraph="true"] [data-text-paragraph="' + paragraphId + '"]');
  await expect(target).toBeVisible();
  await page.getByRole('link',{name:/返回来源页面|返回原位置/}).click();
  await checkEvidence(page,comparison);
}

async function addToProject(page, expectedIds) {
  await page.getByTestId('literature-evidence').getByRole('button',{name:'将这两篇加入项目'}).click();
  const picker = page.getByRole('dialog',{name:'加入项目'});
  await expect(picker).toContainText('选中 2 项');
  for (const id of expectedIds) await expect(picker).toContainText(papers[id].title);
  await picker.getByRole('textbox',{name:'或新建项目'}).fill('对读验收');
  await picker.getByRole('button',{name:'确认加入'}).click();
  await expect(picker).toHaveCount(0);
  const members = await page.evaluate(() => {
    const data = JSON.parse(localStorage.getItem('literature-center:v1:data'));
    const project = data.projects.find(row => row.title === '对读验收');
    return data.projectMembers.filter(row => row.projectId === project.id).map(row => row.ref.id).sort();
  });
  expect(members).toEqual([...expectedIds].sort());
}

async function submitSearch(page, phrase) {
  await page.getByTestId('search-input').fill(phrase);
  await page.getByTestId('search-submit').click();
  await expect(page.getByTestId('search-input')).toHaveValue(phrase);
  await expect.poll(() => pageQuery(page).get('q')).toBe(phrase);
}

async function searchNetworks(page,tianjin) {
  await page.getByTestId('global-nav').getByRole('link',{name:'全站搜索',exact:true}).click();
  await submitSearch(page,'天津地毯');
  const graph = page.getByTestId('context-network');
  const panel = page.getByTestId('network-evidence');
  const ids = tianjin.evidence.map(item => item.paperId);
  await expect.poll(()=>graphIds(graph,'data-paper-id')).toEqual(expect.arrayContaining(['search-query',...ids]));
  const shown=await page.locator('article[data-resource-id]').evaluateAll(items=>items.map(item=>item.dataset.resourceId).sort());
  const searchEdges=await graphIds(graph,'data-edge-id');
  expect(searchEdges).toContain(tianjin.id);
  expect(searchEdges.filter(id=>id.startsWith('hit:')).map(id=>id.slice(4)).sort()).toEqual(shown);
  await expect(graph.locator('[data-paper-id="search-query"]')).toContainText('天津地毯');
  await expect(panel).toHaveCount(0);
  await hoverLine(page,tianjin);
  await expect(panel).toHaveCount(0);
  await clickLine(page,tianjin.id);
  for (const item of tianjin.evidence) {
    const link = panel.locator('a[href*="/resources/'+item.paperId+'/read"]');
    await expect(panel).toContainText(item.quote);
    await link.click();
    await expect(page.locator('.pdf-page-number')).toContainText('第 '+item.page+' / ',{timeout:25000});
    await page.getByRole('link',{name:/返回来源页面|返回原位置/}).click();
    expect(pageQuery(page).get('networkRelation')).toBe(tianjin.id);
    await expect(mapEdge(page,tianjin.id)).toHaveAttribute('aria-pressed','true');
  }

  await submitSearch(page,'保温瓶');
  await expect(graph.locator('[data-paper-id="search-query"]')).toContainText('保温瓶');
  await expect.poll(()=>pageQuery(page).get('networkRelation')).toBeNull();
  await expect(panel).toHaveCount(0);
  await expect(graph.locator('[data-paper-id="I16"]')).toContainText('保温瓶');
  const images = page.getByRole('group',{name:'资料类型'}).getByRole('checkbox',{name:/图片/});
  await images.check();
  await expect(graph.locator('[data-paper-id="DEMO-TEXT"]')).toHaveCount(0);
  const filteredIds = (await graphIds(graph,'data-edge-id')).filter(id => id.startsWith('hit:')).map(id => id.slice(4));
  expect(filteredIds).toContain('I16');
  await clickLine(page,'hit:I16');
  await expect(panel).toContainText('保温瓶');
  await panel.locator('a[href*="/resources/I16"]').first().click();
  await expect(page).toHaveURL(/\/resources\/I16/);
  await page.getByRole('link',{name:/返回来源页面|返回原位置/}).or(page.getByRole('button',{name:/返回来源页面|返回原位置/})).first().click();
  await expect(mapEdge(page,'hit:I16')).toHaveAttribute('aria-pressed','true');
  await expect(images).toBeChecked();

  const views = page.getByRole('group',{name:'结果视图'});
  await views.getByRole('button',{name:'列表',exact:true}).click();
  await expect(graph).toHaveCount(0);
  await expect(page.getByTestId('resource-card-I16')).toBeVisible();
  for (const id of filteredIds) await expect(page.getByTestId('resource-card-'+id)).toHaveCount(1);
  await views.getByRole('button',{name:'检索关系网',exact:true}).click();
  await expect.poll(async () => (await graphIds(graph,'data-edge-id')).filter(id => id.startsWith('hit:')).map(id => id.slice(4))).toEqual(filteredIds);
}

function boardViewLink(page, name) {
  return page.getByTestId('board-mode').getByRole('link',{name,exact:true});
}

async function checkBoardView(page,projectId,title,view,boardId = null) {
  await expect(page).toHaveURL(new RegExp('/me/projects/'+projectId+'/archive\\?'));
  await expect.poll(() => pageQuery(page).get('view')).toBe(view);
  expect(pageQuery(page).get('boardId')).toBe(boardId);
  await expect(page.getByRole('heading',{name:title,level:1,exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'切换白板',exact:true})).toBeVisible();
  await expect(boardViewLink(page,view==='network'?'项目关系网':'画布')).toHaveAttribute('aria-current','page');
  await expect(page.getByTestId(view==='network'?'context-network':'board-canvas')).toBeVisible();
  await expect(page.getByTestId('literature-graph')).toHaveCount(0);
}

async function projectNetworks(page,base) {
  const graph = page.getByTestId('context-network');
  const panel = page.getByTestId('network-evidence');
  const project = 'project-demo-01', name = '日用品广告研究';
  const canvas = page.getByTestId('board-canvas');
  const selected = page.getByTestId('board-node-node-1');
  const transform = () => canvas.locator('.board-space').evaluate(el=>el.style.transform);
  const workbench = page.getByTestId('global-nav').getByRole('link',{name:'研究空间',exact:true});
  await page.getByRole('navigation',{name:'研究空间视图'}).getByRole('link',{name:'我的白板'}).click();
  await page.getByRole('link',{name,exact:true}).click();
  await checkBoardView(page,project,name,'board');
  await selected.getByRole('heading').click();
  await expect(selected).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'放大画布',exact:true}).click();
  const savedTransform=await transform();
  await boardViewLink(page,'项目关系网').click();
  await checkBoardView(page,project,name,'network');
  await expect.poll(async () => (await graphIds(graph,'data-paper-id')).filter(id => !id.startsWith('catalog:'))).toEqual([
    'DEMO-TEXT','DEMO-IMAGE','DEMO-VIDEO','I05','I16','A01',
    'note:note-demo-01','note:note-demo-02','idea:idea-demo-01'
  ].sort());
  await expect(graph.locator('[data-edge-id]')).toHaveCount(8);
  await expect(mapEdge(page,'collection-flask-ad-product')).toHaveCount(1);
  await expect(graph.locator('[data-edge-id^="related-note:"]')).toHaveCount(1);
  await expect(panel).toHaveCount(0);
  await clickLine(page,'relation-demo-01');
  await expect(panel).toContainText('对照保温瓶的文字描述与版面中的商品图，记录两者各自强调的细节。');
  for (const [id,anchor] of [['DEMO-TEXT','anchor-text-01'],['DEMO-IMAGE','anchor-image-01']]) {
    const link = panel.locator('a[href*="/resources/'+id+'/read"][href*="'+anchor+'"]');
    await link.click();
    await expect(page.getByTestId('reader-content')).toBeVisible();
    expect(pageQuery(page).get('anchorId')).toBe(anchor);
    expect(pageQuery(page).get('projectId')).toBe(project);
    await page.getByRole('link',{name:/返回来源页面|返回原位置/}).click();
    await checkBoardView(page,project,name,'network');
    await expect(mapEdge(page,'relation-demo-01')).toHaveAttribute('aria-pressed','true');
  }
  await boardViewLink(page,'画布').click();
  await checkBoardView(page,project,name,'board');
  await expect(selected).toHaveAttribute('aria-pressed','true');
  await expect.poll(transform).toBe(savedTransform);

  // Model an existing child board in this isolated browser. Its sole placement
  // must not limit the project-wide relation graph to that one card.
  const child='network-child', childTitle='广告原文核对';
  await page.evaluate(({project,child,childTitle}) => {
    const key='literature-center:v1:data', data=JSON.parse(localStorage.getItem(key));
    (data.whiteboards??=[]).push({id:child,projectId:project,title:childTitle});
    data.boardNodes.push({...data.boardNodes.find(n=>n.id==='node-2'),id:'network-child-photo',boardId:child});
    localStorage.setItem(key,JSON.stringify(data));
  },{project,child,childTitle});
  await page.goto(base+'/me/projects/'+project+'/relations?boardId='+child+'&networkRelation=relation-demo-01');
  await checkBoardView(page,project,childTitle,'network',child);
  await expect(mapEdge(page,'relation-demo-01')).toHaveAttribute('aria-pressed','true');
  await panel.locator('a[href*="anchor-text-01"]').click();
  await page.getByRole('link',{name:/返回来源页面|返回原位置/}).click();
  await checkBoardView(page,project,childTitle,'network',child);
  await expect(mapEdge(page,'relation-demo-01')).toHaveAttribute('aria-pressed','true');
  await boardViewLink(page,'画布').click();
  await checkBoardView(page,project,childTitle,'board',child);
  await expect(page.getByTestId('board-node-network-child-photo')).toBeVisible();
  await expect(selected).toHaveCount(0);
  await boardViewLink(page,'项目关系网').click();
  await expect(graph.locator('[data-edge-id]')).toHaveCount(8);
  await expect(mapEdge(page,'collection-flask-ad-product')).toHaveCount(1);
  await page.goto(base+'/me/literature?projectId='+project+'&networkRelation=relation-demo-01');
  await checkBoardView(page,project,name,'network');
  await expect(mapEdge(page,'relation-demo-01')).toHaveAttribute('aria-pressed','true');

  await workbench.click();
  await page.getByRole('link',{name:'新课题的项目关系网',exact:true}).click();
  await checkBoardView(page,'project-empty','新课题','network');
  await expect(graph.locator('[data-paper-id], [data-edge-id]')).toHaveCount(0);
  await expect(panel).toHaveCount(0);
  await workbench.click();
}

export async function literatureGraphJourney(browser,base) {
  const desktop = await browser.newContext({viewport:{width:1440,height:900}});
  const mobile = await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  const errors = [];
  const [page, phone] = await Promise.all([desktop.newPage(),mobile.newPage()]);
  for (const p of [page,phone]) p.on('pageerror',e => errors.push(e.message));
  try {
    await page.goto(base + '/');
    await page.getByTestId('global-nav').getByRole('link',{name:'研究空间',exact:true}).click();
    await page.getByRole('navigation',{name:'研究空间视图'}).getByRole('link',{name:'主题文献关联图',exact:true}).click();
    await expect(page).toHaveURL(/\/me\/literature/);
    const graph = page.getByTestId('literature-graph');
    const total = await graph.locator('.lit-header p').innerText();
    const counts = total.match(/(\d+) 篇文献、(\d+) 张图片/);
    expect(counts, '目录应分别统计可读文献与图片').toBeTruthy();
    expect(Number(counts[1])).toBeGreaterThanOrEqual(4 + localPapers.length);
    expect(await graph.locator('.lit-directory-body li').count()).toBe(Number(counts[1]) + Number(counts[2]));
    const groups = graph.locator('.lit-group-choice');
    const panel = page.getByTestId('literature-evidence');
    await expect(groups.filter({hasText:carpet})).toBeVisible();
    await expect(panel).toHaveCount(0);
    await groups.filter({hasText:carpet}).click();
    await checkCarpetMap(page);
    await expect(panel).toHaveCount(0);

    const directory = graph.locator('details.lit-directory');
    await directory.locator('summary').click();
    await directory.getByRole('searchbox').fill('艺术挂毯再现国粹');
    await directory.getByRole('button',{name:/艺术挂毯再现国粹/}).click();
    await checkCarpetMap(page);
    await expect(panel).toHaveCount(0);
    const tianjin = carpetEdges.find(edge => edge.id === 'tianjin-carpets');
    const shanghai = carpetEdges.find(edge => edge.id === 'add-shanghai-tapestry');
    await graph.getByRole('button',{name:'放大关系图'}).click();
    await hoverLine(page,tianjin);
    await expect(panel).toHaveCount(0);
    await leavePreview(page);
    await graph.getByRole('button',{name:'适配全图'}).click();
    await clickLine(page,tianjin.id);
    await expect(panel.getByRole('heading',{level:3})).toHaveText(tianjin.label);
    await hoverLine(page,shanghai);
    await expect(panel.getByRole('heading',{level:3})).toHaveText(tianjin.label);
    await expect(mapEdge(page,tianjin.id)).toHaveAttribute('aria-pressed','true');
    await leavePreview(page);
    const selectedPapers = await graph.locator('[data-paper-id][data-active="true"]')
      .evaluateAll(nodes => nodes.map(node => node.getAttribute('data-paper-id')).sort());
    expect(selectedPapers).toEqual(tianjin.evidence.map(source => source.paperId).sort());
    await checkCarpetMap(page);
    for (const edge of carpetEdges) {
      await clickLine(page,edge.id);
      await expect(panel.getByRole('heading',{level:3})).toHaveText(edge.label);
      const active = await graph.locator('[data-paper-id][data-active="true"]')
        .evaluateAll(nodes => nodes.map(n => n.getAttribute('data-paper-id')).sort());
      expect(active).toEqual(edge.evidence.map(e => e.paperId).sort());
    }
    await clickLine(page,'collection-factory-art-tapestries');
    await panel.getByRole('button',{name:'许之坪与地毯研究所'}).click();
    await expect(panel.getByRole('link',{name:/查看原页：西北之行/})).toHaveAttribute('href',/LP-craft-book\/read\?view=pdf&page=12/);
    await page.reload();
    await expect(panel.getByRole('heading',{level:3})).toHaveText('许之坪与地毯研究所');
    await expect(mapEdge(page,'collection-factory-art-tapestries')).toHaveAttribute('aria-pressed','true');
    await clickLine(page,shanghai.id);
    await checkLocalSources(page,shanghai);
    await page.reload();
    await checkCarpetMap(page);
    await expect(panel.getByRole('heading',{level:3})).toHaveText(shanghai.label);
    const citation = carpetEdges.find(edge => edge.id === 'xinjiang-citation');
    await page.keyboard.press('Tab');
    await mapEdge(page,citation.id).focus();
    await checkPreview(page,citation);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('tooltip')).toBeHidden();
    await expect(mapEdge(page,citation.id)).toBeFocused();
    await expect(panel.getByRole('heading',{level:3})).toHaveText(shanghai.label);
    await page.keyboard.press('Enter');
    await expect(panel.getByText('引用方',{exact:true})).toBeVisible();
    await expect(panel.getByText('被引文献',{exact:true})).toBeVisible();
    await checkLocalSources(page,citation);
    await panel.getByRole('button',{name:'收起对读'}).click();
    await expect(panel).toHaveCount(0);
    await expect(mapEdge(page,citation.id)).toBeFocused();
    await checkCarpetMap(page);

    const scope = graph.getByRole('combobox', {name:'主题范围'});
    await scope.selectOption('__unlinked');
    await expect(graph.locator('.lit-isolates a').first()).toBeVisible();
    await expect(panel).toHaveCount(0);
    await scope.selectOption('课程论文');
    await expect(panel).toHaveCount(0);
    await clickLine(page,'object');
    await checkEvidence(page,comparisons[1]);
    await mapEdge(page,'theme').focus();
    await page.keyboard.press('Enter');
    await readAndReturn(page,comparisons[2],1);

    await projectNetworks(page,base);
    await searchNetworks(page,tianjin);

    await page.goto(base + '/me/literature?paperRelation=xinjiang-citation');
    await checkCarpetMap(page);
    await expect(panel.getByRole('heading',{level:3})).toHaveText(citation.label);
    await page.goto(base + '/search/results?' + new URLSearchParams({q:'天津地毯',view:'relations'}));
    await hoverLine(page,tianjin);
    await expect.poll(()=>graphIds(graph,'data-paper-id')).toEqual(expect.arrayContaining(tianjin.evidence.map(e=>e.paperId)));
    await expect(panel).toHaveCount(0);
    await clickLine(page,tianjin.id);
    await expect(panel.getByRole('heading',{level:3})).toHaveText(tianjin.label);

    await page.goto(base + searchPath);
    await page.getByRole('group',{name:'结果视图'}).getByRole('button',{name:/文献关联图/}).click();
    await expect(graph.locator('svg:has([data-edge-id])')).toBeVisible();
    await expect(panel).toHaveCount(0);
    await courseGroup(page);
    await expect(panel).toHaveCount(0);
    await mapEdge(page,'method').focus();
    await page.keyboard.press('Enter');
    await checkEvidence(page,comparisons[0]);
    const facet = page.getByRole('combobox',{name:'主题／对象'});
    await facet.selectOption({label:'包装设计'});
    await expect(graph.locator('[data-paper-id]')).toHaveCount(2);
    await expect(mapEdge(page,'method')).toHaveCount(0);
    await expect(panel).toHaveCount(0);
    await clickLine(page,'object');
    await checkEvidence(page,comparisons[1]);
    await readAndReturn(page,comparisons[1],0);
    await expect(facet).toHaveValue('包装设计');
    await facet.selectOption({label:'虚拟现实'});
    await expect(graph).toContainText('1 篇文献');
    await expect(graph).toContainText(papers.A03.title);
    await expect(page.getByTestId('literature-evidence')).toHaveCount(0);
    await facet.selectOption({label:'保温瓶'});
    await expect(page.getByRole('heading',{name:'当前筛选无匹配资料'})).toBeVisible();
    await expect(graph).toHaveCount(0);

    await phone.goto(base + '/search/results?' + new URLSearchParams({q:'天津地毯',view:'relations'}));
    const phoneGraph = phone.getByTestId('literature-graph');
    await expect.poll(()=>graphIds(phoneGraph,'data-paper-id')).toEqual(expect.arrayContaining(tianjin.evidence.map(e=>e.paperId)));
    const phoneMatches=await graphIds(phoneGraph,'data-paper-id');
    await expect(mapEdge(phone,tianjin.id)).toHaveCount(1);
    await expect(phone.getByTestId('literature-evidence')).toHaveCount(0);
    await clickLine(phone,'tianjin-carpets',true);
    await expect(phone.getByTestId('literature-evidence').getByRole('article')).toHaveCount(2);
    expect(await phone.getByTestId('literature-evidence').getByRole('link').first().getAttribute('href')).toContain('/LP-');
    await phoneGraph.getByRole('link',{name:/查看完整主题/}).click();
    await expect(phone).toHaveURL(/\/me\/literature/);
    await checkCarpetMap(phone);
    await clickLine(phone,'xinjiang-citation',true);
    await expect(phone.getByTestId('literature-evidence').getByRole('heading',{level:3})).toHaveText(citation.label);
    const fits = await phoneGraph.evaluate(el => el.scrollWidth <= el.clientWidth + 1);
    expect(fits).toBe(true);
    await phone.getByRole('link',{name:'返回搜索结果',exact:true}).click();
    await expect(phone).toHaveURL(/search\/results/);
    await expect.poll(()=>graphIds(phoneGraph,'data-paper-id')).toEqual(phoneMatches);
    await expect(mapEdge(phone,'tianjin-carpets')).toHaveAttribute('aria-pressed','true');
    await phone.goto(base + searchPath + '&view=relations');
    await courseGroup(phone);
    await clickLine(phone,'object',true);
    await checkEvidence(phone,comparisons[1]);
    await addToProject(phone,['A01','A02']);
    await phone.getByTestId('global-nav').getByRole('link',{name:'研究空间',exact:true}).click();
    await phone.getByRole('link',{name:'对读验收',exact:true}).click();
    const newProjectId=phone.url().split('/projects/')[1].split('/')[0];
    await boardViewLink(phone,'项目关系网').tap();
    await checkBoardView(phone,newProjectId,'对读验收','network');
    const newProject = phone.getByTestId('context-network');
    await expect.poll(() => graphIds(newProject,'data-paper-id')).toEqual(['A01','A02']);
    await clickLine(phone,'object',true);
    await expect(phone.getByTestId('network-evidence').getByRole('article')).toHaveCount(2);
    await boardViewLink(phone,'画布').tap();
    await checkBoardView(phone,newProjectId,'对读验收','board');
    await phone.goto(base+'/me/projects/project-demo-01/archive?view=network');
    await clickLine(phone,'relation-demo-01',true);
    const phoneSource=phone.getByTestId('network-evidence').locator('a[href*="anchor-text-01"]');
    await phoneSource.tap();
    await phone.getByRole('link',{name:/返回来源页面|返回原位置/}).tap();
    await checkBoardView(phone,'project-demo-01','日用品广告研究','network');
    await expect(mapEdge(phone,'relation-demo-01')).toHaveAttribute('aria-pressed','true');
    await expect(phoneSource).toBeInViewport();
    await phone.goto(base + '/search/results?' + new URLSearchParams({q:'天津地毯'}));
    await clickLine(phone,'hit:'+tianjin.evidence[0].paperId,true);
    await expect(phone.getByTestId('network-evidence')).toContainText('天津地毯');

    await phone.goto(base+'/search/results?source=craft_folder&view=network&networkRelation=collection-jacket-contents');
    await expect.poll(()=>graphIds(phone.getByTestId('context-network'),'data-paper-id')).toEqual([book.id,'search-query']);
    await phone.getByRole('link',{name:/查看《匠韵渲彩》书内对读/}).tap();
    const bookReading=phone.getByTestId('literature-evidence');
    await expect(bookReading.getByRole('heading',{level:3})).toHaveText('封面与分篇目录');
    await expect(bookReading.getByRole('link',{name:'查看原图：画集封面'})).toHaveAttribute('href',/LI-1e631a7c441a\/read/);
    await expect(bookReading.getByRole('link',{name:/查看原页/})).toHaveAttribute('href',/LP-craft-book\/read\?view=pdf&page=2(?:&|$)/);
    await phone.getByRole('combobox',{name:'书内对读'}).selectOption('collection-designer-27');
    await expect(bookReading.getByRole('heading',{level:3})).toHaveText('王健勇 · 西北采风');
    expect(pageQuery(phone).get('bookRelation')).toBe('collection-designer-27');
    await expect(bookReading.getByRole('link',{name:/查看原页：西北之行/})).toHaveAttribute('href',/LP-craft-book\/read\?view=pdf&page=12(?:&|$)/);
    expect(await phone.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
    expect(errors).toEqual([]);
  } finally {
    await Promise.all([desktop.close(),mobile.close()]);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const browser = await chromium.launch({channel:'chrome',headless:true});
  try {
    await literatureGraphJourney(browser,process.env.APP_BASE_URL || 'http://127.0.0.1:5191');
    console.log('PASS 白板内切换项目关系网、保留画布与子白板位置、两侧原文返回、检索与项目范围隔离、公共主题图及手机触控');
  } finally {
    await browser.close();
  }
}
