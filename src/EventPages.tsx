import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  events, getEvent, eventDateLabel, eventTimeLabel, eventStatus, eventRegistrationUrl, sortEvents,
  type CenterEvent, type EventFormat, type EventStatus,
} from './events';
import { Link, nav, useLocation } from './ui';
import { useApp } from './store';
import './EventPages.css';

type FormatFilter = 'all' | EventFormat;
const formats: Record<FormatFilter, string> = { all: '全部', online: '线上', offline: '线下' };
const statuses: Record<EventStatus, string> = { upcoming: '即将举行', ongoing: '进行中', ended: '已结束' };
const dateParts = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short',
});
const walkPhoto = new URL('./assets/events/sign-walk.jpg', import.meta.url).href;
const allDemo = events.length > 0 && events.every(event => event.isDemo);

function readFormat(search: string): FormatFilter {
  const format = new URLSearchParams(search).get('format');
  return format === 'online' || format === 'offline' ? format : 'all';
}

function eventPath(format: FormatFilter, event?: CenterEvent) {
  const path = event ? '/topics/' + encodeURIComponent(event.id) : '/topics';
  return format === 'all' ? path : path + '?format=' + format;
}

function useEventTime() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, []);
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
  const values = Object.fromEntries(dateParts.formatToParts(new Date(event.startAt)).map(part => [part.type, part.value]));
  return <time className="event-calendar-date" dateTime={event.startAt} aria-label={values.year + '年' + eventDateLabel(event)}>
    <span>{values.year}.{values.month}</span>
    <strong>{values.day}</strong>
    <span>{values.weekday}</span>
  </time>;
}

function EventTags({ event, status, showDemo = false }: { event: CenterEvent; status?: EventStatus; showDemo?: boolean }) {
  return <div className="event-tags">
    <span className="event-format">{formats[event.format]}</span>
    <span>{event.category}</span>{status && <span className={status === 'ongoing' ? 'event-live' : undefined}>{statuses[status]}</span>}
    {event.isDemo && showDemo && <span>示例活动</span>}
  </div>;
}

function EventEntry({ event, format, now, past }: { event: CenterEvent; format: FormatFilter; now: Date; past: boolean }) {
  const photo = event.id === 'sign-walk' && !past;
  const ongoing = eventStatus(event, now) === 'ongoing';
  const { marked } = useEventInterest(event.id);
  return <article className={'event-entry' + (photo ? ' event-entry-with-photo' : '')}>
    <CalendarDate event={event} />
    <div className="event-entry-body">
      <EventTags event={event} status={ongoing ? 'ongoing' : undefined} showDemo={!allDemo} />
      <h3><Link to={eventPath(format, event)}>{event.title}<span className="event-entry-arrow" aria-hidden="true">→</span></Link></h3>
      <p className="event-entry-summary">{past && event.recap ? event.recap.summary : event.summary}</p>
      <div className="event-entry-logistics"><span>{eventTimeLabel(event)}</span><span>{event.location}</span>{marked && !past && <span className="event-marked">已标记想参加</span>}</div>
    </div>
    {photo && <img className="event-entry-photo" src={walkPhoto} alt="摄影者举起相机，记录街旁店铺的招牌。主题配图。" />}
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
      <p>发现街区漫步、动手工作坊和线上分享会，也可以翻看往期活动的记录。</p>
    </header>
    <div className="event-directory-controls">
      <div role="group" aria-label="活动形式" className="event-formats">
        {(Object.keys(formats) as FormatFilter[]).map(value =>
          <button key={value} type="button" aria-pressed={format === value}
            onClick={() => value !== format && nav(eventPath(value), { preserveScroll: true })}>{formats[value]}</button>)}
      </div>
      {allDemo && <span className="event-demo-note">以下为示例活动</span>}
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
      <span aria-hidden="true">{marked ? '✓' : '＋'}</span>{marked ? '已标记想参加' : '想参加'}
    </button>
    <p className="event-action-note">仅在本机记录意向，可随时取消。</p>
    {error && <p className="event-action-error" role="status">{error}</p>}
  </>;
}

function Participation({ event, now }: { event: CenterEvent; now: Date }) {
  const registration = eventRegistrationUrl(event, now);
  const closed = !!event.registrationUrl && now.getTime() >= Date.parse(event.registrationClosesAt ?? event.startAt);
  return <section className="event-participation">
    <h2>参与方式</h2>
    <p>{event.participation}</p>
    {registration ? <a className="event-action" href={registration} target="_blank" rel="noopener noreferrer">前往报名 <span aria-hidden="true">↗</span></a>
      : event.isDemo ? <InterestButton eventId={event.id} />
      : closed && <p className="event-action-note">报名已截止。</p>}
  </section>;
}

export function EventDetail() {
  const { pathname, search } = useLocation();
  const format = readFormat(search);
  const event = getEvent(pathname.split('/').filter(Boolean).at(-1) ?? '');
  const now = useEventTime();
  const back = <Link className="event-back" to={eventPath(format)}><span aria-hidden="true">←</span> 返回活动专题</Link>;
  if (!event) return <div className="page event-workspace" data-page-id="P06">
    {back}<h1>找不到这场活动</h1><p>可以返回活动专题查看其他活动。</p>
  </div>;
  const status = eventStatus(event, now);
  const past = status === 'ended';
  const year = dateParts.formatToParts(new Date(event.startAt)).find(part => part.type === 'year')?.value;
  return <article className="page event-workspace event-detail" data-page-id="P06">
    {back}
    <header className="event-detail-head">
      <EventTags event={event} status={status} showDemo />
      <h1>{event.title}</h1>
      <p>{event.summary}</p>
    </header>
    <div className="event-detail-grid">
      <aside className="event-facts" aria-label="活动信息">
        <dl>
          <dt>活动时间</dt>
          <dd><time dateTime={event.startAt}>{year}年{eventDateLabel(event)}</time><br />{eventTimeLabel(event)} <small>北京时间</small></dd>
          <dt>{event.format === 'online' ? '线上形式' : '活动地点'}</dt><dd>{event.location}</dd>
        </dl>
        {!past && <Participation event={event} now={now} />}
      </aside>
      <div className="event-detail-main">
        {past && <section className="event-detail-section event-recap">
          <h2>活动回顾</h2>
          {event.recap ? <>
            <p>{event.recap.summary}</p>
            <ul>{event.recap.highlights.map(item => <li key={item}>{item}</li>)}</ul>
            {event.recap.url && <a href={event.recap.url} target="_blank" rel="noopener noreferrer">查看完整回顾 ↗</a>}
          </> : <p>本场活动已结束，回顾尚未发布。</p>}
        </section>}
        <section className="event-detail-section">
          <h2>活动安排</h2>
          <ol className="event-agenda">{event.agenda.map(item =>
            <li key={item.time + item.activity}><span>{item.time}</span><span>{item.activity}</span></li>)}</ol>
        </section>
        <section className="event-detail-section">
          <h2>参与准备</h2>
          <dl className="event-preparation">
            <dt>适合谁</dt><dd>{event.audience}</dd>
            <dt>带些什么</dt><dd>{event.preparation}</dd>
          </dl>
        </section>
        {event.id === 'sign-walk' && <figure className="event-detail-photo">
          <img src={walkPhoto} alt="摄影者举起相机，记录街旁店铺的招牌。" loading="lazy" />
          <figcaption>街区招牌摄影漫步 · 主题配图</figcaption>
        </figure>}
      </div>
    </div>
  </article>;
}
