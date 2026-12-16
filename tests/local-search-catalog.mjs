import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,expect} from '@playwright/test';

const contracts=new URL('../contracts/',import.meta.url);
const sourceRoot=fileURLToPath(new URL('../../',import.meta.url));
const json=async name=>JSON.parse(await readFile(new URL(name,contracts),'utf8'));
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
const storageKey='literature-center:v1:data';
const paperId='LP-9645c50e1693';
const paperPhrase='如何吸收日本图案教育体系为我所用';
const photoFile='p25.jpg';
const base=process.env.APP_BASE_URL||'http://127.0.0.1:5191';

async function filenames(root,extensions,folder='') {
  const files=[];
  for(const entry of await readdir(join(root,folder),{withFileTypes:true})) {
    const path=join(folder,entry.name);
    if(entry.isDirectory())files.push(...await filenames(root,extensions,path));
    else if(entry.isFile()&&extensions.test(entry.name))files.push(path);
  }
  return files.sort();
}

async function inventory() {
  const papers=await json('local-paper-catalog.json');
  const [paperFiles,photos]=await Promise.all([
    filenames(join(sourceRoot,'论文'),/\.(pdf|caj)$/i),filenames(join(sourceRoot,'图片'),/\.jpe?g$/i)
  ]);
  assert.deepEqual(papers.flatMap(record=>[record.filename,...record.aliases]).sort(),paperFiles);
  const images=new Map();
  for(const name of photos){
    const hash=sha256(await readFile(join(sourceRoot,'图片',name)));
    images.set(name,{id:'LI-'+hash.slice(0,12),hash});
  }
  const album=[...await json('craft-paper-catalog.json'),...await json('craft-image-catalog.json')];
  assert.deepEqual(album.map(item=>item.filename).sort(),await filenames(join(sourceRoot,'匠韵炫彩'),/\.(pdf|jpg)$/i));
  return {papers,images,album:[await json('craft-book.json')]};
}

async function previousSession(paper) {
  const data=await json('fixtures.json');
  const ownerId=data.session.userId;
  data.resources.push({...data.resources.find(r=>r.id==='A01'),id:paper.id,
    versionId:paper.version,title:'旧目录标题（用来验证浏览器升级）',catalogOrigin:'local_catalog'});
  data.projects.push({...data.projects[0],id:'catalog-qa-project',title:'原有研究项目',isDemo:false});
  data.projectMembers.push({...data.projectMembers[0],id:'catalog-qa-member',
    projectId:'catalog-qa-project',ref:{kind:'resource',id:paper.id}});
  data.collections.push({...data.collections[0],id:'catalog-qa-collection',title:'原有收藏夹',
    members:[{kind:'resource',id:paper.id}]});
  data.personalSaves.push({userId:ownerId,resourceId:paper.id,savedAt:'2026-10-01T00:00:00Z'});
  return data;
}

async function submit(page,query) {
  await page.getByTestId('search-input').fill(query);
  await page.getByTestId('search-submit').click();
  await expect.poll(()=>new URL(page.url()).searchParams.get('q')).toBe(query);
}

const {papers,images,album}=await inventory();
const paper=papers.find(p=>p.id===paperId),photo=images.get(photoFile);
assert.ok(paper&&photo);
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
  const context=await browser.newContext({viewport:{width:1280,height:900}});
  const page=await context.newPage(),errors=[];
  page.setDefaultTimeout(20000);
  page.on('pageerror',err=>errors.push(err.message));
  await context.addInitScript(({key,snapshot})=>{
    if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(snapshot));
  },{key:storageKey,snapshot:await previousSession(paper)});
  await page.goto(base+'/search/results?view=list&loaded=10000');
  const records=page.locator('article[data-resource-id]');
  const expectedLocal=[...new Set([...papers.map(p=>p.id),...album.map(item=>item.id),...[...images.values()].map(i=>i.id)])].sort();
  await expect.poll(()=>records.evaluateAll(els=>els.map(e=>e.dataset.resourceId).filter(id=>/^(LP|LI)-/.test(id)).sort()),
    {timeout:30000}).toEqual(expectedLocal);
  await expect(page.getByTestId('resource-card-PRIVATE-DEMO')).toHaveCount(0);
  await expect(page.getByTestId('resource-card-'+paperId).getByRole('heading')).toHaveText(paper.title);
  for(const [folder,ids] of [
    ['craft_folder',album.map(item=>item.id)],['paper_folder',papers.map(p=>p.id)],['image_folder',[...new Set([...images.values()].map(p=>p.id))]]
  ]){
    await page.getByRole('combobox',{name:'资料来源'}).selectOption(folder);
    await expect(page.getByTestId('results-count').locator('strong')).toHaveText(String(ids.length));
    const more=page.getByRole('button',{name:/^加载更多/});
    while(await more.count())await more.click();
    await expect.poll(()=>records.evaluateAll(rows=>rows.map(row=>row.dataset.resourceId).sort())).toEqual(ids.sort());
  }

  await page.goto(base+'/search');
  await submit(page,paperPhrase);
  const graph=page.getByTestId('context-network');
  const paperHit=graph.locator('[data-edge-id="hit:'+paperId+'"]');
  await expect(paperHit).toHaveCount(1,{timeout:30000});
  await paperHit.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('network-evidence')).toContainText(paperPhrase);
  const hit=page.getByTestId('resource-card-'+paperId);
  await expect(hit).toContainText(paperPhrase);
  await hit.getByTestId('search-hit-source').click();
  await expect(page.locator('.pdf-page-number')).toHaveText('第 3 / '+paper.pageCount+' 页',{timeout:30000});

  await page.goto(base+'/search');
  await submit(page,'自行车');
  await page.getByRole('combobox',{name:'资料来源'}).selectOption('image_folder');
  await expect(page.getByTestId('resource-card-'+photo.id)).toBeVisible();
  await page.goto(base+'/search');
  await submit(page,photoFile);
  const image=page.getByTestId('resource-card-'+photo.id);
  await expect(graph.locator('[data-edge-id="hit:'+photo.id+'"]')).toHaveCount(1);
  await page.getByRole('group',{name:'资料类型'}).getByRole('checkbox',{name:/图片/}).check();
  await page.getByRole('group',{name:'结果视图'}).getByRole('button',{name:'列表',exact:true}).click();
  await expect(image).toBeVisible();
  await image.getByRole('link',{name:'进入精读'}).click();
  const artwork=page.getByTestId('image-note-canvas').locator('image');
  await expect(artwork).toHaveAttribute('href',new RegExp(photo.id));
  const response=await page.request.get(new URL(await artwork.getAttribute('href'),page.url()).href);
  assert.equal(response.status(),200);
  assert.equal(sha256(await response.body()),photo.hash);
  await page.goto(base+'/resources/'+photo.id);
  await page.getByTestId('save-resource-'+photo.id).click();
  await expect(page.getByTestId('save-resource-'+photo.id)).toContainText('已保存');
  await page.reload();
  await expect(page.getByTestId('save-resource-'+photo.id)).toContainText('已保存');
  const stored=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),storageKey);
  for(const id of [paperId,photo.id])assert.ok(stored.personalSaves.some(s=>s.resourceId===id));
  assert.equal(stored.collections.find(c=>c.id==='catalog-qa-collection').members[0].id,paperId);
  await page.goto(base+'/me/projects/catalog-qa-project/archive?view=network');
  await expect(graph.locator('[data-paper-id="'+paperId+'"]')).toContainText(paper.title);
  assert.deepEqual(errors,[]);
  console.log('PASS 三个原始文件夹的目录覆盖、旧项目/收藏、PDF 正文物理页、图片原件哈希、图片筛选和检索关系网');
} finally {
  await browser.close();
}
