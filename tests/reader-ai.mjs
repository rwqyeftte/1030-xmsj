import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {selectText} from './text-selection.mjs';

// Opt in to one paid AI search request. Default uses a controlled model response.
const live=process.argv.includes('--live');
const waterQuestion='我想知道和水有关的论文';
const buyerQuestion='外国买家怎样改变毯面花样？只看实物研究，排除文学比喻和算法。';
const originalFetch=globalThis.fetch;
if(!live) {
  process.env.DEEPSEEK_API_KEY='test-only';
  globalThis.fetch=async(url,options)=>{
    if(String(url)!=='https://api.deepseek.com/responses')return originalFetch(url,options);
    const sent=JSON.parse(options.body);
    assert.equal(sent.model,'deepseek-flash');
    const {input}=sent;
    if(sent.text.format.name==='catalog_query'){
      const {question,publicCatalog}=JSON.parse(input);
      assert.ok([waterQuestion,buyerQuestion,'请找有关保温瓶的图像资料'].includes(question));
      assert.equal(publicCatalog.length,29);
      assert.ok(publicCatalog.some(r=>r.id==='V02'&&r.title==='南京路夜景'&&r.subjects.includes('商业街景')));
      assert.ok(publicCatalog.every(r=>Object.keys(r).every(k=>['id','type','title','subjects'].includes(k))));
      const text=JSON.stringify({kind:'research',...(
        question===buyerQuestion?{intent:'买家如何影响地毯纹样设计，排除小说和算法',keywords:['海外指定','洋行'],types:['paper']}:
        question===waterQuestion?{intent:'水相关的研究',keywords:['水','海浪','水纹','水流'],types:['paper']}:
        {intent:'保温瓶图像资料',keywords:['保温瓶'],types:['image']})});
      return Response.json({status:'completed',output:[{content:[{type:'output_text',text}]}]});
    }
    if(sent.text.format.name==='paper_review'){
      const {question,papers}=JSON.parse(input);
      const matches=[];
      const choose=(id,quote,reason)=>{
        const item=papers.find(p=>p.id===id);
        if(!item)return;
        const selected=item.passages.find(p=>p.text.includes(quote));
        assert.ok(selected,id);
        matches.push({passageId:selected.id,quote,reason,relevance:'passage'});
      };
      if(question===buyerQuestion){
        choose('LP-4233becae539','一部分花样是海外指定的','海外订单直接指定了部分地毯花样，另一些由洋行或工厂请设计师设计。');
      }else{
        choose('LP-4420e2e07b21','加强了海浪的流动感与韵律感','以海浪为原形，通过色块和重叠线条表现动势。');
        choose('LP-a8487ca17c0e','简化的变形使水纹形象更趋于条理化和规律化','分析水纹经过简化变形后如何呈现规律性。');
      }
      const text=JSON.stringify({matches});
      return Response.json({status:'completed',output:[{content:[{type:'output_text',text}]}]});
    }
    throw Error('Unexpected model request');
  };
}
const running=process.argv.includes('--running')&&live;
const server=running?null:await createServer({cacheDir:'node_modules/.vite-reader-tests',server:{host:'127.0.0.1',port:0},logLevel:'error'});
let browser;
try {
  await server?.listen();
  const base=running?'http://127.0.0.1:5188/':server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true});
  const page=await browser.newPage();
  await page.goto(base+'search');
  await page.getByRole('button',{name:'AI 辅助检索',exact:true}).click();
  await page.getByTestId('search-input').fill('请找有关保温瓶的图像资料');
  await page.getByTestId('search-submit').click();
  await expect(page.getByTestId('gpt-search-plan')).toContainText('保温瓶',{timeout:55000});
  await expect(page.getByTestId('gpt-search-plan')).toContainText(/图像|图片/);
  const hits=page.locator('[data-testid^="resource-card-"]');
  await expect(hits.first()).toBeVisible();
  console.log((live?'Live':'Controlled')+' DeepSeek search: '+await page.getByTestId('gpt-search-plan').textContent()+' / '+await page.getByTestId('results-count').textContent());
  const first=await hits.first().getAttribute('data-testid');
  await page.reload();
  await expect(page.getByTestId(first)).toBeVisible();
  console.log('PASS DeepSeek search and results reload');
  if(!live)await verifyPaperSearch(page,base);
  if(!live)await verifyReaderQuestions(page,base);
} finally {
  await browser?.close();
  await server?.close();
  globalThis.fetch=originalFetch;
}

async function verifyPaperSearch(page,base){
  async function search(question){
    await page.goto(base+'search?mode=ai');
    await page.getByTestId('search-input').fill(question);
    await page.getByTestId('search-submit').click();
  }
  await search(waterQuestion);
  await expect(page.getByTestId('gpt-search-plan')).toContainText('正文线索 2 篇');
  await page.reload();
  await expect(page.getByTestId('results-count')).toContainText('2 篇论文');
  await page.locator('[data-edge-id="hit:LP-4420e2e07b21"]').press('Enter',{timeout:6000});
  const evidence=page.getByTestId('network-evidence');
  await expect(evidence).toContainText('通过色块和重叠线条表现动势');
  await expect(evidence.locator('blockquote')).toContainText('加强了海浪的流动感与韵律感');
  await expect(evidence.getByRole('link',{name:/查看命中原文/})).toHaveAttribute('href',/read\?page=50&view=pdf/);
  await page.getByRole('button',{name:'列表',exact:true}).click();
  const pattern=page.getByTestId('resource-card-LP-a8487ca17c0e');
  await expect(pattern).toContainText('分析水纹经过简化变形后如何呈现规律性');
  await pattern.getByTestId('search-hit-source').click();
  await expect(page.locator('.pdf-page-number').first()).toContainText('第 3 /',{timeout:15000});
  await page.goBack();
  await page.getByRole('link',{name:'按字面查找「水」'}).click();
  await expect(page.getByTestId('results-count')).toContainText('共 81 份公开资料');
  await search(buyerQuestion);
  await expect(page.getByTestId('gpt-search-plan')).toContainText('正文线索 1 篇');
  await page.getByRole('button',{name:'列表',exact:true}).click();
  const carpet=page.getByTestId('resource-card-LP-4233becae539');
  await expect(carpet).toContainText('海外订单直接指定');
  await expect(carpet.getByTestId('search-hit-source')).toHaveAttribute('href',/read\?page=2&view=pdf/);
  await page.screenshot({path:'test-results/ai-judgment-controlled.png'});
  const size=page.viewportSize();
  await page.setViewportSize({width:390,height:844});
  await expect(carpet).toBeVisible();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.route('**/api/reader',route=>route.fulfill({status:503,json:{error:'unavailable'}}));
  await search(waterQuestion);
  await expect(page.getByRole('alert')).toContainText('AI 检索未完成');
  await expect(page.getByTestId('gpt-search-plan')).toHaveCount(0);
  await expect(page.getByTestId('search-input')).toHaveValue(waterQuestion);
  await page.unroute('**/api/reader');
  await page.setViewportSize(size);
  console.log('PASS 模型审读、原文页、关系网、逐字检索和移动端服务中断');
}

async function verifyReaderQuestions(page,base){
  const requests=[];
  await page.route('**/api/reader',async route=>{
    const payload=route.request().postDataJSON();
    assert.equal(payload.task,'chat');
    requests.push(payload);
    const {resourceIds:[resourceId],page:pageNumber,paragraphId}=payload;
    const label=paragraphId?'所选段落':pageNumber?'节选第 '+pageNumber+' 页':'编目说明';
    await route.fulfill({json:{answer:'关于「'+payload.question+'」的回答',sources:[{
      id:resourceId+'-'+(paragraphId||pageNumber||'catalog'),resourceId,title:resourceId,label,page:pageNumber,paragraphId
    }]}});
  });
  const chat=page.getByTestId('research-chat');
  const aiTab=page.getByRole('button',{name:'AI 辅助',exact:true});
  async function send(question){
    await chat.getByRole('textbox').fill(question);
    await chat.getByRole('button',{name:'发送',exact:true}).click();
    await expect(chat.getByText('关于「'+question+'」的回答',{exact:true})).toBeVisible();
  }
  await page.goto(base+'resources/B01/read?projectId=project-empty');
  await page.getByLabel('我的观察与解释').fill('已有研究草稿');
  await aiTab.click();
  await send('第一页介绍什么？');
  assert.equal(requests.at(-1).page,1);
  await page.getByRole('button',{name:'下一页',exact:true}).click();
  await expect(chat.locator('header')).toContainText('节选第 2 页');
  await send('第二页补充了什么？');
  assert.equal(requests.at(-1).page,2);
  assert.deepEqual(requests.at(-1).history.map(item=>item.role),['user','assistant']);
  await chat.getByRole('link',{name:'B01 · 节选第 1 页'}).click();
  await expect(chat.locator('header')).toContainText('节选第 1 页');
  assert.equal(new URL(page.url()).searchParams.get('projectId'),'project-empty');
  await page.getByRole('button',{name:'下一页',exact:true}).click();
  await expect(chat.locator('header')).toContainText('节选第 2 页');
  await chat.getByRole('button',{name:'加入笔记草稿'}).first().click();
  await expect(page.getByLabel('我的观察与解释')).toHaveValue(/已有研究草稿[\s\S]*第一页介绍什么/);
  await expect(page.getByTestId('note-editor').locator('.source-block')).toContainText(/第\s*1\s*页/);
  await aiTab.click();
  await expect(chat.locator('.chat-turn')).toHaveCount(2);
  await page.goto(base+'resources/A02/read');
  await expect(page.locator('[data-text-paragraph]').first()).toBeVisible();
  const quote=await selectText(page.getByTestId('reader-content'),1,1,1,9);
  await page.getByRole('button',{name:'问 AI',exact:true}).click();
  await send('选中这句话是什么意思？');
  assert.equal(requests.at(-1).passage,quote);
  assert.ok(requests.at(-1).paragraphId);
  assert.equal(requests.at(-1).originAnchor,undefined);
  const secondQuote=await selectText(page.getByTestId('reader-content'),1,10,1,18);
  await page.getByRole('button',{name:'问 AI',exact:true}).click();
  await send('同段的另一句话呢？');
  assert.equal(requests.at(-1).passage,secondQuote);
  await page.reload();
  await aiTab.click();
  await chat.getByRole('button',{name:'加入笔记草稿'}).first().click();
  await expect(page.getByTestId('note-editor').locator('.selected-source-quote')).toHaveText(quote);
  for(const id of ['I01','V01']){
    await page.goto(base+'resources/'+id+'/read');
    await aiTab.click();
    await expect(chat.locator('header')).toContainText('馆藏编目说明');
    await send('记录了什么？');
    assert.deepEqual(requests.at(-1).resourceIds,[id]);
    assert.equal(requests.at(-1).passage,undefined);
    await chat.getByRole('button',{name:'加入笔记草稿'}).click();
    await expect(page.getByLabel('笔记内容')).toHaveValue(/关于「记录了什么？/);
  }
  console.log('PASS reader chat across pages, selected text, sources, note drafts and media');
}
