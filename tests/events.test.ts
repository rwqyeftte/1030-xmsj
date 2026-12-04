import test from 'node:test';
import assert from 'node:assert/strict';
import {events,eventDateLabel,eventRegistrationUrl,eventStatus,eventTimeLabel,getEvent,sortEvents} from '../src/events';

const walk=getEvent('sign-walk')!;
const launch=new Date('2026-12-04T10:00:00+08:00');

test('活动旧网址定位到已发布的活动，未知及未发布的条目不出现',()=>{
  assert.equal(getEvent('topic-demo-01'),walk);
  assert.equal(getEvent('topic-demo-02'),getEvent('everyday-show-and-tell'));
  assert.equal(getEvent('topic-planned'),undefined);
  assert.equal(getEvent('constructor'),undefined);
  assert.equal(new Set(events.map(e=>e.id)).size,events.length);
  for(const event of events){
    assert.ok(Date.parse(event.endAt)>Date.parse(event.startAt));
    assert.ok(event.agenda.length>0);
    assert.ok(event.isDemo);
    assert.equal(eventRegistrationUrl(event,launch),undefined);
  }
  const passed=events.filter(event=>eventStatus(event,launch)==='ended');
  assert.ok(passed.length>0);
  assert.ok(passed.every(event=>event.recap?.highlights.length));
});

test('活动在开始瞬间进入进行中，在结束瞬间转为已结束，展示时间始终使用北京时间',()=>{
  const start=Date.parse(walk.startAt),end=Date.parse(walk.endAt);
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
  const reverse=[...events].reverse();
  const before=reverse.map(e=>e.id);
  assert.deepEqual(sortEvents(reverse,new Date(walk.startAt)).map(e=>e.id),
    ['sign-walk','everyday-show-and-tell','package-collage','city-sound-map']);
  assert.deepEqual(reverse.map(e=>e.id),before);
  assert.deepEqual(sortEvents([],launch),[]);
});

test('正式活动可用报名链接与截止时间，示例活动及失效链接不提供报名',()=>{
  const real={...walk,isDemo:false,registrationUrl:'https://example.org/signup'};
  assert.equal(eventRegistrationUrl(real,launch),real.registrationUrl);
  assert.equal(eventRegistrationUrl(real,new Date(walk.startAt)),undefined);
  assert.equal(eventRegistrationUrl({...real,registrationClosesAt:'2026-12-03T20:00:00+08:00'},launch),undefined);
  assert.equal(eventRegistrationUrl({...real,registrationClosesAt:'invalid'},launch),undefined);
  assert.equal(eventRegistrationUrl({...real,registrationUrl:'invalid'},launch),undefined);
  assert.equal(eventRegistrationUrl({...real,registrationUrl:'javascript:void(0)'},launch),undefined);
  assert.equal(eventRegistrationUrl({...real,isDemo:true},launch),undefined);
});
