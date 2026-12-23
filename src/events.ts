import catalog from '../contracts/events.json';

export type EventFormat='online'|'offline';
export type EventStatus='planning'|'upcoming'|'ongoing'|'ended';
export type EventArticleBlock =
  | {type:'heading'|'paragraph';text:string}
  | {type:'image';file:string;alt:string;caption?:string};

export interface CenterEvent {
  id:string;
  title:string;
  format?:EventFormat;
  category:string;
  startAt?:string;
  endAt?:string;
  location?:string;
  summary:string;
  introduction?:string;
  audience?:string;
  preparation?:string;
  agenda?:{time:string;activity:string}[];
  participation?:string;
  /** This listing accepts local interest only. Never link to a form or contact. */
  isDemo?:boolean;
  organizer?:string;
  fee?:string;
  capacity?:number|'unlimited';
  registeredCount?:number;
  contact?:{name?:string;email?:string;phone?:string;hours?:string};
  registrationNote?:string;
  registrationUrl?:string;
  registrationOpensAt?:string;
  registrationClosesAt?:string;
  recap?:{
    summary?:string;
    highlights?:string[];
    url?:string;
    publisher?:string;
    publishedAt?:string;
    blocks?:EventArticleBlock[];
  };
}

export const events:CenterEvent[]=catalog as CenterEvent[];
const oldTopicIds=new Map([['topic-demo-01','sign-walk'],['topic-demo-02','everyday-show-and-tell']]);

export function getEvent(id:string) {
  const currentId=oldTopicIds.get(id)??id;
  return events.find(event=>event.id===currentId);
}

export function eventStatus(event:CenterEvent,now=new Date()):EventStatus {
  if(event.recap)return 'ended';
  if(!event.startAt)return 'planning';
  if(now.getTime()<Date.parse(event.startAt))return 'upcoming';
  return event.endAt && now.getTime()<Date.parse(event.endAt)?'ongoing':'ended';
}

export function sortEvents(items:readonly CenterEvent[],now=new Date()) {
  const order={ongoing:0,upcoming:1,planning:2,ended:3};
  return [...items].sort((a,b)=>{
    const status=eventStatus(a,now);
    const difference=order[status]-order[eventStatus(b,now)];
    if(difference)return difference;
    if(status==='planning')return 0;
    if(status==='ended'){
      const recorded=(event:CenterEvent)=>event.endAt||event.startAt||event.recap?.publishedAt;
      return (Date.parse(recorded(b)||'')||0)-(Date.parse(recorded(a)||'')||0);
    }
    return Date.parse(a.startAt!) - Date.parse(b.startAt!);
  });
}

const timezone='Asia/Shanghai';
const yearLabel=new Intl.DateTimeFormat('zh-CN',{timeZone:timezone,year:'numeric'});
const dateLabel=new Intl.DateTimeFormat('zh-CN',{timeZone:timezone,month:'long',day:'numeric'});
const weekday=new Intl.DateTimeFormat('zh-CN',{timeZone:timezone,weekday:'short'});
const clock=new Intl.DateTimeFormat('zh-CN',{timeZone:timezone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});

// Registration instants need an explicit offset so all visitors see the same window.
function registrationTime(iso:string) {
  if(!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(iso))return NaN;
  const time=Date.parse(iso);
  // Date.parse silently rolls dates such as February 30 into the next month.
  const day=iso.slice(0,10);
  return Number.isFinite(time) && new Date(day).toISOString().slice(0,10)===day ? time : NaN;
}

export function eventDateTimeLabel(iso:string,includeYear=true) {
  const time=registrationTime(iso);
  if(!Number.isFinite(time))return '';
  return (includeYear?yearLabel.format(time):'')+dateLabel.format(time)+' '+clock.format(time);
}

// Reports may give calendar dates without documenting any start or end time.
export function eventDateLabel(event:CenterEvent,includeYear=false) {
  const value=event.startAt || event.recap?.publishedAt;
  if(!value)return '';
  const start=new Date(value);
  const startLabel=(includeYear?yearLabel.format(start):'')+dateLabel.format(start);
  if(event.startAt && event.endAt && !event.startAt.includes('T') && !event.endAt.includes('T') && event.startAt!==event.endAt) {
    const end=new Date(event.endAt);
    const endYear=yearLabel.format(end);
    return startLabel+'至'+(endYear===yearLabel.format(start)?'':endYear)+dateLabel.format(end);
  }
  return (event.startAt?'':'发布于')+startLabel+(includeYear?'':' '+weekday.format(start));
}

export function eventTimeLabel(event:CenterEvent) {
  if(!event.startAt || !event.startAt.includes('T'))return '';
  const start=new Date(event.startAt);
  if(!event.endAt)return clock.format(start);
  const end=new Date(event.endAt);
  const endYear=yearLabel.format(end);
  let endDate='';
  if(yearLabel.format(start)!==endYear)endDate=endYear+dateLabel.format(end)+' ';
  else if(dateLabel.format(start)!==dateLabel.format(end))endDate=dateLabel.format(end)+' ';
  return clock.format(start)+'–'+endDate+clock.format(end);
}

export interface EventRegistration {
  state:'planning'|'pending'|'open'|'full'|'closed'|'ended'|'unavailable';
  url?:string;
  opensAt?:string;
  closesAt?:string;
  capacityLabel?:string;
}

function registrationLink(value?:string) {
  if(!value || !/^https:\/\/[^/\\\s]/i.test(value))return;
  try {
    const url=new URL(value);
    if(url.protocol==='https:' && !url.username && !url.password)return url.href;
  } catch { /* An incomplete registration link is omitted. */ }
}

export function eventRegistration(event:CenterEvent,now=new Date()):EventRegistration {
  if(event.recap)return {state:'ended'};
  if(event.startAt===undefined)return {state:'planning'};
  const {capacity,registeredCount,registrationOpensAt:opensAt}=event;
  const start=registrationTime(event.startAt);
  const end=event.endAt===undefined?start:registrationTime(event.endAt);
  const current=now.getTime();
  if(![current,start,end].every(Number.isFinite) || (event.endAt!==undefined && end<=start))return {state:'unavailable'};
  if(current>=end)return {state:'ended'};

  const opening=opensAt===undefined?-Infinity:registrationTime(opensAt);
  const cutoff=event.registrationClosesAt??event.startAt;
  const requested=registrationTime(cutoff);
  const deadline=Math.min(requested,end);
  if(!(opening<deadline))return {state:'unavailable'};

  const closesAt=requested>end?(event.endAt??event.startAt):cutoff;
  const info:EventRegistration={state:'unavailable',opensAt,closesAt};
  if(capacity==='unlimited')info.capacityLabel='不限人数';
  else if(capacity!==undefined){
    if(!Number.isSafeInteger(capacity) || capacity<=0)return info;
    info.capacityLabel='限 '+capacity+' 人';
  }
  if(registeredCount!==undefined && (!Number.isSafeInteger(registeredCount)||registeredCount<0))return info;
  if(current>=deadline)return {...info,state:'closed'};
  if(current<opening)return {...info,state:'pending'};
  if(typeof capacity==='number' && registeredCount!==undefined && registeredCount>=capacity)return {...info,state:'full'};
  if(event.isDemo)return {...info,state:'open'};
  const url=registrationLink(event.registrationUrl);
  return url?{...info,state:'open',url}:info;
}

export function eventRegistrationUrl(event:CenterEvent,now=new Date()) {
  return eventRegistration(event,now).url;
}
