import test from 'node:test';
import {statSync} from 'node:fs';
import assert from 'node:assert/strict';
import {events,eventDateLabel,eventDateTimeLabel,eventRegistration,eventRegistrationUrl,eventStatus,eventTimeLabel,getEvent,sortEvents,type CenterEvent} from '../src/events';

// Exercise registration windows independently of the public event calendar.
const walk:CenterEvent={
  id:'walk',title:'街区漫步',category:'线下',summary:'测试活动',isDemo:false,
  startAt:'2026-12-12T14:00:00+08:00',endAt:'2026-12-12T16:00:00+08:00',
};
const launch=new Date('2026-12-04T10:00:00+08:00');
const recruitment:CenterEvent={
  ...walk,capacity:20,registrationUrl:'https://example.org/signup',
  registrationOpensAt:'2026-12-20T10:00:00+08:00',registrationClosesAt:'2027-01-06T18:00:00+08:00',
  startAt:'2027-01-09T14:00:00+08:00',endAt:'2027-01-09T16:00:00+08:00',
};
const opening=new Date(recruitment.registrationOpensAt!);
const deadline=new Date(recruitment.registrationClosesAt!);

test('活动旧网址定位到已发布的活动，未知及未发布的条目不出现',()=>{
  assert.equal(getEvent('topic-demo-01'),getEvent('sign-walk'));
  assert.equal(getEvent('topic-demo-02'),getEvent('everyday-show-and-tell'));
  assert.equal(getEvent('topic-planned'),undefined);
  assert.equal(getEvent('constructor'),undefined);
  assert.equal(new Set(events.map(e=>e.id)).size,events.length);
});

test('线上和线下场次的招募日程及咨询方式完整，开放期也不提供外部报名链接',()=>{
  const now=new Date('2026-12-23T10:00:00+08:00');
  const expected=[
    {
      id:'sign-walk',format:'offline',capacity:20,email:'walk@example.org',state:'open',
      date:'2027年1月9日',time:'14:00–16:00',opens:'2026年12月20日 10:00',closes:'2027年1月6日 18:00',
    },
    {
      id:'everyday-show-and-tell',format:'online',capacity:60,email:'sharing@example.org',state:'pending',
      date:'2027年1月16日',time:'19:30–20:30',opens:'2026年12月28日 10:00',closes:'2027年1月15日 12:00',
    },
  ];
  for(const {id,format,capacity,email,state,date,time,opens,closes} of expected){
    const event=getEvent(id)!;
    assert.equal(event.isDemo,true);
    assert.equal(event.format,format);
    assert.ok(event.title && event.summary && event.organizer && event.location);
    assert.ok(event.audience && event.participation && event.preparation && event.agenda?.length);
    assert.ok(event.registrationNote && event.contact?.name && event.contact.hours);
    assert.equal(event.contact.email,email);
    assert.equal(event.capacity,capacity);
    assert.equal(event.fee,'免费');
    assert.doesNotMatch(JSON.stringify(event),/演示|示例/);
    assert.equal(eventStatus(event,now),'upcoming');
    assert.equal(eventDateLabel(event,true),date);
    assert.equal(eventTimeLabel(event),time);
    const info=eventRegistration(event,now);
    assert.equal(info.state,state);
    assert.equal(info.capacityLabel,'限 '+capacity+' 人');
    assert.equal(eventDateTimeLabel(info.opensAt!),opens);
    assert.equal(eventDateTimeLabel(info.closesAt!),closes);
    const opened=new Date(info.opensAt!);
    assert.equal(eventRegistration(event,opened).state,'open');
    assert.equal(eventRegistration(event,new Date(info.closesAt!)).state,'closed');
    assert.equal(eventRegistration(event,new Date(event.endAt!)).state,'ended');
    assert.equal(event.registrationUrl,undefined);
    assert.equal(eventRegistrationUrl(event,opened),undefined);
    assert.equal(eventRegistrationUrl({...event,registrationUrl:recruitment.registrationUrl},opened),undefined);
  }
});

test('筹备中的场次即使预填了报名资料也不开放，正式公布日期后按报名时间开放',()=>{
  const draft={...recruitment,startAt:undefined};
  assert.equal(eventStatus(draft,opening),'planning');
  assert.equal(eventDateLabel(draft),'');
  assert.equal(eventTimeLabel(draft),'');
  assert.deepEqual(eventRegistration(draft,opening),{state:'planning'});
  assert.equal(eventRegistrationUrl(draft,opening),undefined);
  const scheduled={...draft,startAt:recruitment.startAt};
  assert.equal(eventStatus(scheduled,opening),'upcoming');
  assert.equal(eventRegistrationUrl(scheduled,opening),recruitment.registrationUrl);
});

test('两篇设计史活动回顾对应各自微信原文，正文与图注配有本地图片',()=>{
  const sources=[
    ['factory-craft-writing-camp','52VWa8KI3UgsiuEA5r6kVg','2026-03-28','2026-03-31'],
    ['design-history-writing-workshop','uEvFSubWNUBznATyQb75Zw','2024-01-19','2024-01-23'],
  ];
  for(const [id,slug,start,published] of sources){
    const event=getEvent(id);
    assert.ok(event?.recap?.blocks);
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

test('活动按进行中、即将开始、筹备中、最近结束排列，筛选不会调整原目录',()=>{
  const reverse=[
    {...walk,id:'draft-b',startAt:undefined,endAt:undefined},
    {...walk,id:'draft-a',startAt:undefined,endAt:undefined},
    {...walk,id:'earlier',startAt:'2026-12-01T10:00:00+08:00',endAt:'2026-12-01T12:00:00+08:00'},
    {...walk,id:'scheduled',startAt:'2026-12-19T19:30:00+08:00',endAt:'2026-12-19T20:30:00+08:00'},
    {...walk,id:'recent',startAt:'2026-12-02T10:00:00+08:00',endAt:'2026-12-02T12:00:00+08:00'},
    walk,
  ];
  const before=reverse.map(e=>e.id);
  assert.deepEqual(sortEvents(reverse,new Date(walk.startAt!)).map(e=>e.id),
    ['walk','scheduled','draft-b','draft-a','recent','earlier']);
  assert.deepEqual(reverse.map(e=>e.id),before);
  assert.deepEqual(sortEvents([],launch),[]);
});

test('正式活动按截止时间开放报名，失效链接不提供报名',()=>{
  const real={...walk,registrationUrl:'https://example.org/signup'};
  assert.equal(eventRegistrationUrl(real,launch),real.registrationUrl);
  assert.equal(eventRegistrationUrl(real,new Date(walk.startAt!)),undefined);
  assert.equal(eventRegistrationUrl({...real,registrationClosesAt:'2026-12-03T20:00:00+08:00'},launch),undefined);
  assert.equal(eventRegistrationUrl({...real,registrationClosesAt:'invalid'},launch),undefined);
  assert.equal(eventRegistrationUrl({...real,registrationUrl:'invalid'},launch),undefined);
  assert.equal(eventRegistrationUrl({...real,registrationUrl:'javascript:void(0)'},launch),undefined);
});

test('跨年招募按北京时间展示，开放瞬间可报名，截止瞬间关闭',()=>{
  const info=eventRegistration(recruitment,opening);
  assert.equal(info.state,'open');
  assert.equal(info.url,recruitment.registrationUrl);
  assert.equal(eventDateTimeLabel(info.opensAt!),'2026年12月20日 10:00');
  assert.equal(eventDateTimeLabel(info.closesAt!),'2027年1月6日 18:00');
  assert.equal(eventDateTimeLabel('2026-12-31T16:05:00Z',false),'1月1日 00:05');
  const early=eventRegistration(recruitment,new Date(opening.getTime()-1));
  assert.equal(early.state,'pending');
  assert.equal(early.url,undefined);
  assert.equal(eventRegistration(recruitment,new Date(deadline.getTime()-1)).state,'open');
  assert.equal(eventRegistration(recruitment,deadline).state,'closed');
  assert.equal(eventRegistrationUrl(recruitment,deadline),undefined);
});

test('人数限制、满额、无人数限制与未公告名额分别处理，截止优先于满额',()=>{
  assert.equal(eventRegistration(recruitment,opening).capacityLabel,'限 20 人');
  assert.equal(eventRegistration({...recruitment,registeredCount:19},opening).state,'open');
  for(const registeredCount of [20,21]){
    const full={...recruitment,registeredCount};
    assert.equal(eventRegistration(full,opening).state,'full');
    assert.equal(eventRegistrationUrl(full,opening),undefined);
    assert.equal(eventRegistration(full,deadline).state,'closed');
    assert.deepEqual(eventRegistration(full,new Date(full.endAt!)),{state:'ended'});
  }
  const unlimited=eventRegistration({...recruitment,capacity:'unlimited',registeredCount:100},opening);
  assert.equal(unlimited.capacityLabel,'不限人数');
  assert.equal(unlimited.state,'open');
  assert.equal(eventRegistration({...recruitment,capacity:undefined},opening).capacityLabel,undefined);
  for(const patch of [{capacity:0},{capacity:1.5},{registeredCount:-1},{registeredCount:NaN}]){
    assert.equal(eventRegistration({...recruitment,...patch},opening).state,'unavailable');
  }
});

test('默认开场截止，允许活动中报名时以活动结束为最晚期限',()=>{
  const start=new Date(recruitment.startAt!);
  const fallback=eventRegistration({...recruitment,registrationClosesAt:undefined},start);
  assert.equal(fallback.closesAt,recruitment.startAt);
  assert.equal(fallback.state,'closed');
  const extended={...recruitment,registrationClosesAt:'2027-01-10T12:00:00+08:00'};
  assert.equal(eventRegistration(extended,start).url,extended.registrationUrl);
  assert.equal(eventRegistration(extended,start).closesAt,extended.endAt);
  assert.equal(eventRegistration(extended,new Date(extended.endAt!)).state,'ended');
  assert.equal(eventRegistrationUrl(extended,new Date(extended.endAt!)),undefined);
});

test('失效时间段、无效日期或缺少有效报名地址时不提供报名入口',()=>{
  for(const invalid of ['','invalid','2026-02-30T13:00:00+08:00','2026-12-01T12:00:00']){
    assert.equal(eventDateTimeLabel(invalid),'');
    for(const field of ['registrationOpensAt','registrationClosesAt','startAt','endAt']){
      const event={...recruitment,[field]:invalid};
      assert.equal(eventRegistration(event,opening).state,'unavailable');
      assert.equal(eventRegistrationUrl(event,opening),undefined);
    }
  }
  for(const invalid of [
    {...recruitment,registrationOpensAt:recruitment.registrationClosesAt},
    {...recruitment,registrationClosesAt:'2026-12-19T19:00:00+08:00'},
    {...recruitment,endAt:recruitment.registrationClosesAt},
    {...recruitment,endAt:recruitment.startAt},
  ])assert.equal(eventRegistration(invalid,opening).state,'unavailable');
  for(const registrationUrl of [undefined,'https://','http://example.org','javascript:void(0)','https://user@example.org']){
    const absent=eventRegistration({...recruitment,registrationUrl},opening);
    assert.equal(absent.state,'unavailable');
    assert.equal(absent.url,undefined);
  }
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
