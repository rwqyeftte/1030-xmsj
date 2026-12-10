import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {chromium,expect} from '@playwright/test';

const base=process.env.APP_BASE_URL||'http://127.0.0.1:5191';
const catalog=async filename=>JSON.parse(await readFile(new URL('../contracts/'+filename,import.meta.url),'utf8'));
const includeCraft=process.env.CRAFT_IN_BUILD!=='0';
const documents=[...await catalog('local-paper-catalog.json'),...(includeCraft?await catalog('craft-paper-catalog.json'):[])];
const images=[...await catalog('local-image-catalog.json'),...(includeCraft?await catalog('craft-image-catalog.json'):[])];
const relations=await catalog('local-paper-relations.json');
const records=new Map([...documents,...images].map(item=>[item.id,item]));
const cards=page=>page.locator('.resource-card[data-resource-id]');
const ids=page=>cards(page).evaluateAll(els=>els.map(el=>el.dataset.resourceId));
const allRecommendations=page=>page.getByRole('link',{name:/全部推荐/});

async function initial(page) {
  await page.goto(base+'/');
  await expect(page.getByRole('heading',{name:'发现资源',exact:true})).toBeVisible();
  const visible=await ids(page);
  assert.ok(visible.some(id=>id.startsWith('LP-')) && visible.some(id=>id.startsWith('LI-')));
  assert.equal(new Set(visible).size,visible.length);
  for(const id of visible){
    const record=records.get(id);
    assert.ok(record,'首页卡片应来自此次导入的目录：'+id);
    await expect(page.getByTestId('resource-card-'+id).getByRole('heading')).toHaveText(record.title);
  }
  return visible;
}

async function openOriginal(page,id) {
  const record=records.get(id);
  const card=page.getByTestId('resource-card-'+id);
  const preview=card.locator('img');
  await preview.scrollIntoViewIfNeeded();
  await expect.poll(()=>preview.evaluate(el=>el.naturalWidth)).toBeGreaterThan(0);
  if(record.coverVersion){
    const cover=await page.request.get(new URL(await preview.getAttribute('src'),page.url()).href);
    assert.equal(cover.status(),200);
    assert.equal(createHash('sha256').update(await cover.body()).digest('hex'),record.coverVersion);
  }
  await preview.click();
  await expect(page).toHaveURL(new RegExp('/resources/'+id+'(?:\\?|$)'));
  await page.locator('.detail-reader-entry').click();
  if(id.startsWith('LP-')){
    await expect(page.locator('.pdf-page-number')).toHaveText('第 1 / '+record.pageCount+' 页',{timeout:25000});
    await expect(page.locator('.pdf-viewport canvas')).toBeVisible();
  }else{
    const artwork=page.getByTestId('image-note-canvas').locator('image');
    await expect(artwork).toHaveAttribute('href',new RegExp(id));
    const original=await page.request.get(new URL(await artwork.getAttribute('href'),page.url()).href);
    assert.equal(original.status(),200);
    assert.equal(createHash('sha256').update(await original.body()).digest('hex'),record.version);
  }
}

async function searchAndReadEvidence(page) {
  const phrase='如何吸收日本图案教育体系为我所用';
  const paper=records.get('LP-9645c50e1693');
  await page.goto(base+'/search');
  await page.getByTestId('search-input').fill(phrase);
  await page.getByTestId('search-submit').click();
  const result=page.getByTestId('resource-card-'+paper.id);
  await expect(result).toContainText(phrase,{timeout:30000});
  await result.getByTestId('search-hit-source').click();
  await expect(page.locator('.pdf-page-number')).toHaveText('第 3 / '+paper.pageCount+' 页',{timeout:30000});

  const relation=relations.find(edge=>edge.id==='tianjin-carpets');
  await page.goto(base+'/search/results?'+new URLSearchParams({q:'天津地毯'}));
  const graph=page.getByTestId('context-network');
  const edge=graph.locator('[data-edge-id="'+relation.id+'"]');
  await edge.focus();
  await page.keyboard.press('Enter');
  const evidence=page.getByTestId('network-evidence');
  for(const item of relation.evidence){
    await expect(evidence).toContainText(item.quote);
    await evidence.locator('a[href*="/resources/'+item.paperId+'/read"]').click();
    await expect(page.locator('.pdf-page-number')).toHaveText('第 '+item.page+' / '+records.get(item.paperId).pageCount+' 页',{timeout:30000});
    await page.getByRole('link',{name:/返回来源页面|返回原位置/}).click();
    await expect(edge).toHaveAttribute('aria-pressed','true');
  }
}

const browser=await chromium.launch({channel:'chrome',headless:true});
try {
  const desktop=await browser.newPage({viewport:{width:1440,height:900}});
  const mobile=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const errors=[];
  for(const page of [desktop,mobile])page.on('pageerror',error=>errors.push(error.message));
  const featured=await initial(desktop);
  await allRecommendations(desktop).click();
  await expect(desktop).toHaveURL(/\/recommendations/);
  assert.deepEqual(await ids(desktop),featured);
  await openOriginal(desktop,featured.find(id=>id.startsWith('LP-')));

  await desktop.goto(base+'/');
  await desktop.getByRole('button',{name:'新入库',exact:true}).click();
  const types=desktop.getByRole('group',{name:'新入库资料类型'});
  await types.getByRole('button',{name:/^图片/}).click();
  const before=await ids(desktop);
  await desktop.getByRole('button',{name:/加载更多/}).click();
  const expanded=await ids(desktop);
  assert.ok(expanded.length>before.length);
  assert.deepEqual(expanded.slice(0,before.length),before);
  await allRecommendations(desktop).click();
  assert.deepEqual(await ids(desktop),expanded);
  await expect(types.getByRole('button',{name:/^图片/})).toHaveAttribute('aria-pressed','true');
  const moreImages=desktop.getByRole('button',{name:/加载更多/});
  while(await moreImages.count()){
    const count=await cards(desktop).count();
    assert.ok(count<images.length);
    await moreImages.click();
    await expect.poll(()=>cards(desktop).count()).toBeGreaterThan(count);
  }
  assert.deepEqual((await ids(desktop)).sort(),images.map(item=>item.id).sort());
  await types.getByRole('button',{name:/^文献/}).click();
  await expect(desktop.locator('.recommendation-filters [role="status"]')).toContainText(documents.length+' / '+records.size);
  assert.ok((await ids(desktop)).every(id=>id.startsWith('LP-')));
  await desktop.getByRole('button',{name:'兴趣推荐',exact:true}).click();
  await desktop.getByRole('button',{name:'调整兴趣',exact:true}).click();
  const settings=desktop.getByRole('dialog');
  await settings.getByRole('checkbox',{name:'月份牌',exact:true}).check();
  await settings.getByRole('button',{name:'确认保存偏好',exact:true}).click();
  await desktop.goto(base+'/?tab=interest');
  const matches=await ids(desktop);
  assert.ok(matches.length && matches.every(id=>records.get(id)?.subjects.includes('月份牌')));
  await allRecommendations(desktop).click();
  await desktop.getByRole('group',{name:'兴趣资料类型'}).getByRole('button',{name:/^文献/}).click();
  await desktop.reload();
  const interestedPapers=await ids(desktop);
  assert.ok(interestedPapers.length&&interestedPapers.every(id=>id.startsWith('LP-')&&records.get(id).subjects.includes('月份牌')));
  await desktop.getByRole('button',{name:'调整兴趣',exact:true}).click();
  await expect(settings.getByRole('checkbox',{name:'月份牌',exact:true})).toBeChecked();
  await settings.getByRole('button',{name:'取消',exact:true}).click();
  await searchAndReadEvidence(desktop);

  const phoneFeatured=await initial(mobile);
  assert.deepEqual(phoneFeatured,featured);
  await mobile.getByRole('group',{name:'精选资料类型'}).getByRole('button',{name:/^图片/}).tap();
  const phoneImages=await ids(mobile);
  assert.ok(phoneImages.length && phoneImages.every(id=>id.startsWith('LI-')));
  assert.ok(await mobile.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
  await openOriginal(mobile,phoneImages[0]);
  assert.deepEqual(errors,[]);
  console.log('PASS 首页混合发现、资料筛选、全文第 3 页、天津地毯关系两端原文、图片原件及手机点击');
}finally{
  await browser.close();
}
