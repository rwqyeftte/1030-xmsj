import catalog from '../contracts/events.json';

export type EventFormat='online'|'offline';
export type EventStatus='upcoming'|'ongoing'|'ended';
export interface CenterEvent {
  id:string;
  title:string;
  format:EventFormat;
  category:string;
  startAt:string;
  endAt:string;
  location:string;
  summary:string;
  audience:string;
  preparation:string;
  agenda:{time:string;activity:string}[];
  participation:string;
  isDemo:boolean;
  registrationUrl?:string;
  registrationClosesAt?:string;
  recap?:{summary:string;highlights:string[];url?:string};
}

export const events:CenterEvent[]=catalog as CenterEvent[];
const oldTopicIds=new Map([['topic-demo-01','sign-walk'],['topic-demo-02','everyday-show-and-tell']]);

export function getEvent(id:string) {
  const currentId=oldTopicIds.get(id)??id;
  return events.find(event=>event.id===currentId);
}

export function eventStatus(event:CenterEvent,now=new Date()):EventStatus {
  if(now.getTime()<Date.parse(event.startAt))return 'upcoming';
  return now.getTime()<Date.parse(event.endAt)?'ongoing':'ended';
}

export function sortEvents(items:readonly CenterEvent[],now=new Date()) {
  const order={ongoing:0,upcoming:1,ended:2};
  return [...items].sort((a,b)=>{
    const status=eventStatus(a,now);
    const difference=order[status]-order[eventStatus(b,now)];
    if(difference)return difference;
    if(status==='ended')return Date.parse(b.endAt)-Date.parse(a.endAt);
    return Date.parse(a.startAt)-Date.parse(b.startAt);
  });
}

const timezone='Asia/Shanghai';
const yearLabel=new Intl.DateTimeFormat('zh-CN',{timeZone:timezone,year:'numeric'});
const dateLabel=new Intl.DateTimeFormat('zh-CN',{timeZone:timezone,month:'long',day:'numeric'});
const weekday=new Intl.DateTimeFormat('zh-CN',{timeZone:timezone,weekday:'short'});
const clock=new Intl.DateTimeFormat('zh-CN',{timeZone:timezone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});

export function eventDateLabel(event:CenterEvent) {
  const start=new Date(event.startAt);
  return dateLabel.format(start)+' '+weekday.format(start);
}

export function eventTimeLabel(event:CenterEvent) {
  const start=new Date(event.startAt),end=new Date(event.endAt);
  const endYear=yearLabel.format(end);
  let endDate='';
  if(yearLabel.format(start)!==endYear)endDate=endYear+dateLabel.format(end)+' ';
  else if(dateLabel.format(start)!==dateLabel.format(end))endDate=dateLabel.format(end)+' ';
  return clock.format(start)+'–'+endDate+clock.format(end);
}

export function eventRegistrationUrl(event:CenterEvent,now=new Date()) {
  const deadline=Date.parse(event.registrationClosesAt??event.startAt);
  if(event.isDemo||!event.registrationUrl||!Number.isFinite(deadline)||now.getTime()>=deadline||eventStatus(event,now)==='ended')return;
  try {
    const url=new URL(event.registrationUrl);
    if(url.protocol==='https:')return url.href;
  } catch { /* An incomplete registration link is omitted. */ }
}
