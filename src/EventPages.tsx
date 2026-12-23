/// <reference types="vite/client" />
import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  events, getEvent, eventDateLabel, eventTimeLabel, eventStatus, eventRegistration, eventDateTimeLabel, sortEvents,
  type CenterEvent, type EventArticleBlock, type EventFormat, type EventRegistration, type EventStatus,
} from './events';
import { Link, nav, useLocation } from './ui';
import { useApp } from './store';
import {ArrowLeftIcon} from '@phosphor-icons/react/ArrowLeft';
import {ArrowRightIcon} from '@phosphor-icons/react/ArrowRight';
import {ArrowUpRightIcon} from '@phosphor-icons/react/ArrowUpRight';
import {ClockIcon} from '@phosphor-icons/react/Clock';
import {UsersIcon} from '@phosphor-icons/react/Users';
import {MapPinIcon} from '@phosphor-icons/react/MapPin';
import {VideoCameraIcon} from '@phosphor-icons/react/VideoCamera';
import {EnvelopeSimpleIcon} from '@phosphor-icons/react/EnvelopeSimple';
import {PhoneIcon} from '@phosphor-icons/react/Phone';
import {CheckIcon} from '@phosphor-icons/react/Check';
import {PlusIcon} from '@phosphor-icons/react/Plus';
import './EventPages.css';

type FormatFilter = 'all' | EventFormat;
const formats: Record<FormatFilter, string> = { all: '全部', online: '线上', offline: '线下' };
const statuses: Record<EventStatus, string> = { planning: '筹备中', upcoming: '即将举行', ongoing: '进行中', ended: '已结束' };
const dateParts = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short',
});
const walkPhoto = new URL('./assets/events/sign-walk.jpg', import.meta.url).href;
const articlePhotos = import.meta.glob<string>('./assets/events/**/*.{jpg,jpeg,png,webp,avif,gif}', {
  eager: true, import: 'default', query: '?url',
});
function photoUrl(file: string) { return articlePhotos['./assets/events/' + file]; }
const publishedDate = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: 'long', day: 'numeric',
});

function readFormat(search: string): FormatFilter {
  const format = new URLSearchParams(search).get('format');
  return format === 'online' || format === 'offline' ? format : 'all';
}

function eventPath(format: FormatFilter, event?: CenterEvent) {
  const path = event ? '/topics/' + encodeURIComponent(event.id) : '/topics';
  return format === 'all' ? path : path + '?format=' + format;
}

export function useEventTime() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => setNow(new Date());
    // Refresh at the next change even if the visitor leaves an event page open.
    const boundaries = events.flatMap(event => [
      event.registrationOpensAt, event.registrationClosesAt, event.startAt, event.endAt,
    ]).map(value => Date.parse(value ?? '')).filter(value => value > now.getTime());
    const next = Math.min(...boundaries);
    const timer = window.setTimeout(refresh, Math.min(3_600_000, Math.max(0, next - Date.now())));
    window.addEventListener('focus', refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [now]);
  return now;
}

const interestChange = 'literature-center:event-interest-changed';

function subscribeToInterest(onChange: () => void) {
  window.addEventListener('storage', onChange);
  window.addEventListener(interestChange, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(interestChange, onChange);
  };
}

function useEventInterest(eventId: string) {
  const { data, review } = useApp();
  const key = 'literature-center:event-interest:' + JSON.stringify([review, data.session.userId || null, eventId]);
  const storage = () => review ? sessionStorage : localStorage;
  const marked = useSyncExternalStore(subscribeToInterest, () => {
    try { return storage().getItem(key) === '1'; }
    catch { return false; }
  });
  function toggle() {
    const store = storage();
    if (store.getItem(key) === '1') store.removeItem(key);
    else store.setItem(key, '1');
    window.dispatchEvent(new Event(interestChange));
  }
  return { marked, toggle };
}

function CalendarDate({ event }: { event: CenterEvent }) {
  const date = event.startAt || event.recap?.publishedAt;
  if (!date) return null;
  const values = Object.fromEntries(dateParts.formatToParts(new Date(date)).map(part => [part.type, part.value]));
  return <time className="event-calendar-date" dateTime={date} aria-label={eventDateLabel(event, true)}>
    <span>{values.year}.{values.month}</span>
    <strong>{values.day}</strong>
    <span>{event.startAt ? values.weekday : '文章发布'}</span>
  </time>;
}

function EventTags({ event, status }: { event: CenterEvent; status?: EventStatus }) {
  return <div className="event-tags">
    {event.format && <span className="event-format" data-format={event.format}>{formats[event.format]}</span>}
    <span>{event.category}</span>{status && <span className={status === 'ongoing' ? 'event-live' : undefined}>{statuses[status]}</span>}
  </div>;
}

const registrationLabels = {
  planning: '筹备中', pending: '报名未开始', open: '报名中', full: '名额已满',
  closed: '报名已截止', ended: '已结束', unavailable: '报名方式待公布',
};

function RegistrationStatus({ state }: { state: EventRegistration['state'] }) {
  return <span className="registration-status" data-state={state}>{registrationLabels[state]}</span>;
}

export function RegistrationSummary({ event, now }: { event: CenterEvent; now: Date }) {
  const { state, capacityLabel, opensAt, closesAt } = eventRegistration(event, now);
  if (state === 'planning' || state === 'ended') return null;
  const date = state === 'pending' ? opensAt : state === 'open' ? closesAt : undefined;
  return <div className="event-signup-summary">
    <RegistrationStatus state={state} />
    {capacityLabel && <span><UsersIcon size={16} aria-hidden="true"/>{capacityLabel}</span>}
    {event.fee && <span>{event.fee}</span>}
    {date && <time dateTime={date}>{eventDateTimeLabel(date)} {state === 'pending' ? '开放' : '截止'}</time>}
  </div>;
}

function EventEntry({ event, format, now, past }: { event: CenterEvent; format: FormatFilter; now: Date; past: boolean }) {
  const cover = event.recap?.blocks?.find(block => block.type === 'image');
  const isStory = !!event.recap?.blocks?.length;
  const photo = cover?.type === 'image' ? photoUrl(cover.file) : event.id === 'sign-walk' && !past ? walkPhoto : undefined;
  const photoAlt = cover?.type === 'image' ? cover.alt : '摄影者举起相机，记录街旁店铺的招牌。主题配图。';
  const timeLabel = eventTimeLabel(event);
  const LocationIcon = event.format === 'online' ? VideoCameraIcon : MapPinIcon;
  const status = eventStatus(event, now);
  const planning = status === 'planning';
  const { marked } = useEventInterest(event.id);
  const showInterest = event.isDemo && marked && !past;
  return <article className={'event-entry' + (planning ? ' event-entry-planning' : '') + (photo ? ' event-entry-with-photo' : '') + (isStory ? ' event-entry-story' : '')}>
    {!planning && <CalendarDate event={event} />}
    <div className="event-entry-body">
      <EventTags event={event} status={planning || status === 'ongoing' ? status : undefined} />
      <h3><Link to={eventPath(format, event)}>{event.title}<ArrowRightIcon className="event-entry-arrow" size={17} aria-hidden="true"/></Link></h3>
      <p className="event-entry-summary">{(past && event.recap?.summary) || event.summary}</p>
      {!planning && (timeLabel || event.location || showInterest) && <div className="event-entry-logistics">
        {timeLabel && <span>{!past && <ClockIcon size={16} aria-hidden="true"/>}{timeLabel}</span>}
        {event.location && <span>{!past && <LocationIcon size={16} aria-hidden="true"/>}{event.location}</span>}
        {showInterest && <span className="event-marked">已标记想参加</span>}
      </div>}
      {!planning && !past && <RegistrationSummary event={event} now={now} />}
    </div>
    {photo && <img className="event-entry-photo" src={photo} alt={photoAlt} loading="lazy" />}
  </article>;
}

export function EventList() {
  const { search } = useLocation();
  const format = readFormat(search);
  const now = useEventTime();
  const visible = sortEvents(events.filter(event => format === 'all' || event.format === format), now);
  const sections = [
    { name: '活动预告', past: false, entries: visible.filter(event => eventStatus(event, now) !== 'ended') },
    { name: '往期回顾', past: true, entries: visible.filter(event => eventStatus(event, now) === 'ended') },
  ];
  return <div className="page event-workspace event-directory" data-page-id="P05">
    <header className="event-directory-head">
      <h1>活动专题</h1>
      <p>查看活动招募信息，回顾往期活动。</p>
    </header>
    <div className="event-directory-controls">
      <div role="group" aria-label="活动形式" className="event-formats">
        {(Object.keys(formats) as FormatFilter[]).map(value =>
          <button key={value} type="button" aria-pressed={format === value}
            onClick={() => value !== format && nav(eventPath(value), { preserveScroll: true })}>{formats[value]}</button>)}
      </div>
    </div>
    {sections.map(({ name, past, entries }) => <section className={'event-directory-section' + (past ? ' event-past' : '')}
      key={name} aria-label={name}>
      <h2>{name}<span aria-hidden="true">{entries.length} 场</span></h2>
      <div className="event-entries">
        {entries.map(event => <EventEntry event={event} format={format} now={now} past={past} key={event.id} />)}
      </div>
      {entries.length === 0 && <p className="event-no-items">{past ? '暂时没有往期活动记录。' : '暂时没有即将举行的活动。'}</p>}
    </section>)}
  </div>;
}

function InterestButton({ eventId }: { eventId: string }) {
  const { marked, toggle } = useEventInterest(eventId);
  const [error, setError] = useState('');
  function changeInterest() {
    try {
      toggle();
      setError('');
    } catch {
      setError('当前浏览器无法保存参与意向，请检查浏览器存储设置。');
    }
  }
  return <>
    <button className="event-action" type="button" aria-pressed={marked} onClick={changeInterest}>
      {marked ? <CheckIcon size={17} aria-hidden="true"/> : <PlusIcon size={17} aria-hidden="true"/>}
      {marked ? '已标记想参加' : '想参加'}
    </button>
    <p className="event-action-note">仅在本机记录参与意向，不占用报名名额。</p>
    {error && <p className="event-action-error" role="status">{error}</p>}
  </>;
}

function EventOverview({event}: {event: CenterEvent}) {
  return <section className="event-overview">
    <h2>参与方式</h2>
    <dl className="event-attributes">
      {event.startAt && <>
        <dt>活动时间</dt>
        <dd><time dateTime={event.startAt}>{eventDateLabel(event, true)}</time>{' '}
          <span>{eventTimeLabel(event)}</span></dd>
      </>}
      {event.location && <><dt>{event.format === 'online' ? '线上形式' : '活动地点'}</dt><dd>{event.location}</dd></>}
      {event.organizer && <><dt>主办方</dt><dd>{event.organizer}</dd></>}
      {event.audience && <><dt>招募对象</dt><dd>{event.audience}</dd></>}
      {event.participation && <><dt>参与形式</dt><dd>{event.participation}</dd></>}
      {event.preparation && <><dt>活动准备</dt><dd>{event.preparation}</dd></>}
    </dl>
  </section>;
}

function EventContact({event}: {event: CenterEvent}) {
  const {contact, isDemo} = event;
  if (!contact || (!contact.email && !contact.phone)) return null;
  const {email, phone, name, hours} = contact;
  const dial = phone?.replace(/[\s()-]/g, '');
  return <section className="event-contact" aria-labelledby="event-contact-title">
    <h3 id="event-contact-title">活动咨询</h3>
    {name && <p>{name}</p>}
    {email && <div><EnvelopeSimpleIcon size={17} aria-hidden="true"/>
      {!isDemo && /^[^\s@?#]+@[^\s@?#]+\.[^\s@?#]+$/.test(email)
        ? <a href={'mailto:' + email}>{email}</a> : <span>{email}</span>}
    </div>}
    {phone && <div><PhoneIcon size={17} aria-hidden="true"/>
      {!isDemo && dial && /^\+?[0-9]+$/.test(dial)
        ? <a href={'tel:' + dial}>{phone}</a> : <span>{phone}</span>}
    </div>}
    {hours && <div><ClockIcon size={17} aria-hidden="true"/>{hours}</div>}
  </section>;
}

function RegistrationPanel({ event, now }: { event: CenterEvent; now: Date }) {
  const {state, url, opensAt, closesAt, capacityLabel} = eventRegistration(event, now);
  return <aside className="event-registration" aria-label="活动信息">
    <section className="event-participation" aria-labelledby="event-signup-title">
      <div className="event-signup-head">
        <h2 id="event-signup-title">报名信息</h2>
        <span aria-live="polite"><RegistrationStatus state={state}/></span>
      </div>
      <dl className="event-attributes">
        {capacityLabel && <><dt>人数限制</dt><dd>{capacityLabel}</dd></>}
        {event.fee && <><dt>活动费用</dt><dd>{event.fee}</dd></>}
        {opensAt && <><dt>报名开始</dt><dd><time dateTime={opensAt}>{eventDateTimeLabel(opensAt)}</time></dd></>}
        {closesAt && <><dt>报名截止</dt><dd><time dateTime={closesAt}>{eventDateTimeLabel(closesAt)}</time></dd></>}
      </dl>
      <p className="event-zone">以上时间均为北京时间</p>
      {event.registrationNote && <p className="event-signup-note">{event.registrationNote}</p>}
      {url && <a className="event-action" href={url} target="_blank" rel="noopener noreferrer">前往报名 <ArrowUpRightIcon size={17} aria-hidden="true"/></a>}
      {event.isDemo && (state === 'open' || state === 'pending') && <InterestButton eventId={event.id}/>}
    </section>
    <EventContact event={event}/>
  </aside>;
}

function RecapBlock({ block }: { block: EventArticleBlock }) {
  if (block.type === 'image') {
    const url = photoUrl(block.file);
    if (!url) return null;
    return <figure className="recap-figure">
      <a href={url} target="_blank" rel="noopener noreferrer" aria-label={'查看大图：' + block.alt}>
        <img src={url} alt={block.alt} loading="lazy" decoding="async" />
      </a>
      {block.caption && <figcaption>{block.caption}</figcaption>}
    </figure>;
  }
  return block.type === 'heading' ? <h3>{block.text}</h3> : <p>{block.text}</p>;
}

function EventStory({event}: {event: CenterEvent}) {
  const { recap } = event;
  if (!recap) return null;
  return <section className="event-story" aria-labelledby="recap-title">
    <header className="recap-heading">
      <h2 id="recap-title">活动回顾</h2>
      <div className="recap-byline">
        {recap.publisher && <span>{recap.publisher}</span>}
        {recap.publishedAt && <time dateTime={recap.publishedAt}>发布于{publishedDate.format(new Date(recap.publishedAt))}</time>}
        {recap.url && <a href={recap.url} target="_blank" rel="noopener noreferrer">阅读微信原文 <ArrowUpRightIcon size={17} aria-hidden="true"/></a>}
      </div>
    </header>
    <div className="recap-copy">{recap.blocks?.map((block, index) => <RecapBlock block={block} key={index} />)}</div>
  </section>;
}

export function EventDetail() {
  const { pathname, search } = useLocation();
  const format = readFormat(search);
  const event = getEvent(pathname.split('/').filter(Boolean).at(-1) ?? '');
  const now = useEventTime();
  const back = <Link className="event-back" to={eventPath(format)}><ArrowLeftIcon size={17} aria-hidden="true"/> 返回活动专题</Link>;
  if (!event) return <div className="page event-workspace" data-page-id="P06">
    {back}<h1>找不到这场活动</h1><p>可以返回活动专题查看其他活动。</p>
  </div>;
  const status = eventStatus(event, now);
  const planning = status === 'planning';
  const past = status === 'ended';
  const scheduled = !planning && !past;
  const story = !!event.recap?.blocks?.length;
  const time = eventTimeLabel(event);
  const hasFacts = !!(event.startAt || event.location);
  return <article className="page event-workspace event-detail" data-page-id="P06">
    {back}
    <header className="event-detail-head">
      <EventTags event={event} status={status} />
      <h1>{event.title}</h1>
      <p>{event.summary}</p>
    </header>
    <div className={'event-detail-grid' + (scheduled ? ' event-recruitment' : story ? ' event-detail-story' : '') + (planning ? ' event-planning' : hasFacts ? '' : ' event-detail-single')}>
      {scheduled && <><EventOverview event={event}/><RegistrationPanel event={event} now={now}/></>}
      {past && hasFacts && <aside className="event-facts" aria-label="活动信息">
        <dl>
          {event.startAt && <>
            <dt>{story && !event.endAt ? '开始日期' : '活动时间'}</dt>
            <dd><time dateTime={event.startAt}>{eventDateLabel(event, true)}</time>{time && <><br />{time} <small>北京时间</small></>}</dd>
          </>}
          {event.location && <><dt>{event.format === 'online' ? '线上形式' : '活动地点'}</dt><dd>{event.location}</dd></>}
        </dl>
      </aside>}
      <div className="event-detail-main">
        {!past && event.introduction && <section className="event-detail-section event-introduction">
          <h2>活动介绍</h2>
          <p>{event.introduction}</p>
        </section>}
        {story ? <EventStory event={event} /> : past && <section className="event-detail-section event-recap">
          <h2>活动回顾</h2>
          {event.recap ? <>
            <p>{event.recap.summary}</p>
            {!!event.recap.highlights?.length && <ul>{event.recap.highlights.map(item => <li key={item}>{item}</li>)}</ul>}
            {event.recap.url && <a href={event.recap.url} target="_blank" rel="noopener noreferrer">查看完整回顾 ↗</a>}
          </> : <p>本场活动已结束，回顾尚未发布。</p>}
        </section>}
        {!planning && !!event.agenda?.length && <section className="event-detail-section">
          <h2>活动安排</h2>
          <ol className="event-agenda">{event.agenda.map(item =>
            <li key={item.time + item.activity}><span>{item.time}</span><span>{item.activity}</span></li>)}</ol>
        </section>}
        {past && (event.audience || event.preparation) && <section className="event-detail-section">
          <h2>参与准备</h2>
          <dl className="event-preparation">
            {event.audience && <><dt>适合谁</dt><dd>{event.audience}</dd></>}
            {event.preparation && <><dt>带些什么</dt><dd>{event.preparation}</dd></>}
          </dl>
        </section>}
        {event.id === 'sign-walk' && <figure className="event-detail-photo">
          <img src={walkPhoto} alt="摄影者举起相机，记录街旁店铺的招牌。" loading="lazy" />
          <figcaption>街区招牌摄影漫步 · 主题配图</figcaption>
        </figure>}
      </div>
    </div>
  </article>;
}
