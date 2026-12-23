import test from 'node:test';
import assert from 'node:assert/strict';
import {browserHref,routeLocation} from '../src/routing';
import {deploymentBase} from '../vite.config';

test('组织站与项目站分别从根目录和仓库子目录打开同一篇文献',()=>{
  const path='/resources/LP-craft-book/read?page=17&anchorId=a1';
  for(const [repository,origin,base] of [
    ['litera-center/litera-center.github.io','https://litera-center.github.io','/'],
    ['rwqyeftte/1030-xmsj','https://rwqyeftte.github.io','/1030-xmsj/'],
  ]){
    const prefix=deploymentBase('pages',repository);
    assert.equal(prefix,base);
    const url=new URL(browserHref(path,true,prefix),origin);
    assert.equal(url.href,origin+base+'#'+path);
    const route=routeLocation(url,true);
    assert.equal(route.pathname+route.search,path);
  }
  assert.equal(deploymentBase('pages'),'/1030-xmsj/');
  assert.equal(deploymentBase('development','rwqyeftte/1030-xmsj'),'/');
});

test('Pages route keeps query and context within hash, including encoded Chinese',()=>{
  const route='/search/results?q=%E4%BF%9D%E6%B8%A9%E7%93%B6&targetProjectId=project-empty&ctx=ctx-1';
  const href=browserHref(route,true,'/1030-xmsj/');
  assert.equal(href,'/1030-xmsj/#'+route);
  const parsed=routeLocation(new URL(href,'https://rwqyeftte.github.io'),true);
  assert.equal(parsed.pathname+parsed.search,route);
  assert.equal(new URLSearchParams(parsed.search).get('q'),'保温瓶');
});

test('Pages bare root resolves to homepage; local paths remain unchanged',()=>{
  assert.deepEqual(routeLocation(new URL('https://rwqyeftte.github.io/1030-xmsj/'),true),{pathname:'/',search:''});
  const local=new URL('http://127.0.0.1:5173/resources/DEMO-TEXT/read?anchorId=a1');
  assert.deepEqual(routeLocation(local,false),{pathname:'/resources/DEMO-TEXT/read',search:'?anchorId=a1'});
  assert.equal(browserHref('/search?q=x',false),'/search?q=x');
});

test('URL conversion leaves download and external destinations intact',()=>{
  for(const value of ['blob:https://example.com/id','https://example.com/path','mailto:test@example.com','//example.com'])assert.equal(browserHref(value,true,'/1030-xmsj/'),value);
});

test('分享地址中的公开编号可解析，原始地址和摘录参数继续生效',()=>{
  for (const useHash of [true,false]) {
    for (const [code,id] of [['R01','DEMO-TEXT'],['R02','DEMO-IMAGE'],['R03','DEMO-VIDEO'],['R04','DEMO-RESTRICTED'],['R012','R012']]) {
      for (const suffix of ['', '/read?anchorId=a1']) {
        const resolve=(value:string)=>routeLocation(new URL(browserHref('/resources/'+value+suffix,useHash,'/1030-xmsj/'),'https://example.org'),useHash);
        assert.deepEqual(resolve(code),resolve(id));
        assert.equal(resolve(code).pathname+resolve(code).search,'/resources/'+id+suffix);
      }
    }
  }
});
