import test from 'node:test';
import {statSync} from 'node:fs';
import assert from 'node:assert/strict';
import {events,eventDateLabel,eventRegistrationUrl,eventStatus,eventTimeLabel,getEvent,sortEvents,type CenterEvent} from '../src/events';

const walk=getEvent('sign-walk')!;
const launch=new Date('2026-12-04T10:00:00+08:00');

test('活动旧网址定位到已发布的活动，未知及未发布的条目不出现',()=>{
  assert.equal(getEvent('topic-demo-01'),walk);
  assert.equal(getEvent('topic-demo-02'),getEvent('everyday-show-and-tell'));
  assert.equal(getEvent('topic-planned'),undefined);
  assert.equal(getEvent('constructor'),undefined);
  assert.equal(new Set(events.map(e=>e.id)).size,events.length);
  for(const event of events.filter(e=>e.isDemo)){
    assert.ok(event.startAt && event.endAt && Date.parse(event.endAt)>Date.parse(event.startAt));
    assert.ok(event.agenda?.length);
    if(eventStatus(event,launch)==='ended')assert.ok(event.recap?.highlights?.length);
    assert.equal(eventRegistrationUrl(event,launch),undefined);
  }
});

test('两篇设计史活动回顾对应各自微信原文，正文与图注配有本地图片',()=>{
  const sources=[
    ['factory-craft-writing-camp','52VWa8KI3UgsiuEA5r6kVg','2026-03-28','2026-03-31'],
    ['design-history-writing-workshop','uEvFSubWNUBznATyQb75Zw','2024-01-19','2024-01-23'],
  ];
  for(const [id,slug,start,published] of sources){
    const event=getEvent(id);
    assert.ok(event?.recap?.blocks);
    assert.equal(event.isDemo,false);
    assert.equal(eventStatus(event,launch),'ended');
    assert.equal(event.recap.url,'https://mp.weixin.qq.com/s/'+slug);
    assert.equal(event.recap.publishedAt,published);
    assert.equal(event.startAt,start);
    assert.equal(event.recap.publisher,'华东师范大学设计学院');
    assert.ok(event.recap.blocks.some(block=>block.type==='paragraph' && block.text.trim()));
    const photos=event.recap.blocks.filter(block=>block.type==='image');
    assert.ok(photos.length>0);
    assert.ok(photos.some(photo=>photo.caption?.trim()));
    for(const photo of photos){
      assert.ok(photo.alt.trim());
      assert.ok(statSync(new URL('../src/assets/events/'+photo.file,import.meta.url)).isFile());
    }
  }
  const camp=getEvent('factory-craft-writing-camp')!;
  assert.equal(eventDateLabel(camp),'3月28日至3月29日');
  assert.equal(eventDateLabel(camp,true),'2026年3月28日至3月29日');
  assert.ok(events.every(event=>!['package-collage','city-sound-map'].includes(event.id)));
});

test('活动在开始瞬间进入进行中，在结束瞬间转为已结束，展示时间始终使用北京时间',()=>{
  const start=Date.parse(walk.startAt!),end=Date.parse(walk.endAt!);
  assert.equal(eventStatus(walk,new Date(start-1)),'upcoming');
  assert.equal(eventStatus(walk,new Date(start)),'ongoing');
  assert.equal(eventStatus(walk,new Date(end-1)),'ongoing');
  assert.equal(eventStatus(walk,new Date(end)),'ended');
  const afterMidnight={...walk,startAt:'2026-12-11T16:10:00Z',endAt:'2026-12-11T17:15:00Z'};
  assert.equal(eventDateLabel(afterMidnight),'12月12日 周六');
  assert.equal(eventTimeLabel(afterMidnight),'00:10–01:15');
});

test('跨日活动标明结束月日，跨年标明年份，日期判断使用北京时间',()=>{
  assert.equal(eventTimeLabel({...walk,startAt:'2026-12-12T15:30:00Z',endAt:'2026-12-12T16:30:00Z'}),'23:30–12月13日 00:30');
  assert.equal(eventTimeLabel({...walk,startAt:'2026-12-31T15:30:00Z',endAt:'2026-12-31T16:30:00Z'}),'23:30–2027年1月1日 00:30');
});

test('活动按进行中、即将开始、最近结束排列，筛选不会调整原目录',()=>{
  const reverse=[
    {...walk,id:'earlier',startAt:'2026-12-01T10:00:00+08:00',endAt:'2026-12-01T12:00:00+08:00'},
    getEvent('everyday-show-and-tell')!,
    {...walk,id:'recent',startAt:'2026-12-02T10:00:00+08:00',endAt:'2026-12-02T12:00:00+08:00'},
    walk,
  ];
  const before=reverse.map(e=>e.id);
  assert.deepEqual(sortEvents(reverse,new Date(walk.startAt!)).map(e=>e.id),
    ['sign-walk','everyday-show-and-tell','recent','earlier']);
  assert.deepEqual(reverse.map(e=>e.id),before);
  assert.deepEqual(sortEvents([],launch),[]);
});

test('正式活动可用报名链接与截止时间，示例活动及失效链接不提供报名',()=>{
  const real={...walk,isDemo:false,registrationUrl:'https://example.org/signup'};
  assert.equal(eventRegistrationUrl(real,launch),real.registrationUrl);
  assert.equal(eventRegistrationUrl(real,new Date(walk.startAt!)),undefined);
  assert.equal(eventRegistrationUrl({...real,registrationClosesAt:'2026-12-03T20:00:00+08:00'},launch),undefined);
  assert.equal(eventRegistrationUrl({...real,registrationClosesAt:'invalid'},launch),undefined);
  assert.equal(eventRegistrationUrl({...real,registrationUrl:'invalid'},launch),undefined);
  assert.equal(eventRegistrationUrl({...real,registrationUrl:'javascript:void(0)'},launch),undefined);
  assert.equal(eventRegistrationUrl({...real,isDemo:true},launch),undefined);
});

test('图文回顾以实际活动日或报道发布日期排序，未知时间不补为午夜',()=>{
  const article:CenterEvent={
    id:'recap-test',title:'测试活动',category:'活动记录',summary:'测试摘要',isDemo:false,
    recap:{url:'https://example.org/recap',publishedAt:'2026-11-21',blocks:[
      {type:'paragraph',text:'测试正文'}, {type:'image',file:'sign-walk.jpg',alt:'测试配图'},
    ]},
  };
  const dated={...article,id:'dated',startAt:'2026-11-20'};
  const undated={...article,id:'undated',recap:{...article.recap!,publishedAt:undefined}};
  assert.equal(eventStatus(article,launch),'ended');
  assert.equal(eventRegistrationUrl({...article,registrationUrl:'https://example.org/signup'},launch),undefined);
  assert.match(eventDateLabel(article),/发布.*11月21日/);
  assert.match(eventDateLabel(dated),/^11月20日/);
  assert.equal(eventDateLabel(undated),'');
  assert.equal(eventTimeLabel(dated),'');
  assert.equal(eventTimeLabel(article),'');
  assert.deepEqual(sortEvents([dated,undated,article],launch).map(e=>e.id),[article.id,dated.id,undated.id]);
});
