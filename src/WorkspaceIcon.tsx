import type {CSSProperties} from 'react';

const paths={
  relations:'M5.5 10.5 10 5 M13 5l5 5 M6 13l4.5 5 M14 18l4-5 M6 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M14 4a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M22 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M14 20a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
  workspace:'M4 4h16v16H4z M9 4v16 M13 9h4 M13 13h3',
  board:'m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2z M9 3v16 M15 5v16',
  library:'m3 8 9-5 9 5-9 5z M3 12l9 5 9-5 M3 16l9 5 9-5',
  journal:'M5 5h14a1 1 0 0 1 1 1v14H4V6a1 1 0 0 1 1-1z M8 3v4 M16 3v4 M4 10h16 M8 14h2 M13 14h2',
  tags:'m3 12 9-9h8v8l-9 10z M16.5 6.8h.1',
  highlights:'m3 16 10-10 5 5-10 10H4z M11 8l5 5 M15 19h6',
  inbox:'M5 4h14l3 11v5H2v-5z M2 15h6l2 3h4l2-3h6',
  chat:'M3 5h14v10h-6l-5 4v-4H3z M18 9h3v11l-4-2h-3',
  search:'M15.8 15.8 21 21 M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0',
  plus:'M12 5v14 M5 12h14',close:'M6 6l12 12 M18 6 6 18',left:'m14 6-6 6 6 6',right:'m9 6 6 6-6 6',down:'m6 9 6 6 6-6',
  sidebar:'M4 4h16v16H4z M9 4v16',file:'M6 3h8l4 4v14H6z M14 3v5h4 M9 12h6 M9 16h6',
  home:'m3 10 9-7 9 7 M5 9v12h14V9 M10 21v-7h4v7',pin:'m15 3 6 6-4 1-3 5v2l-7-7h2l5-3z M10 14l-6 6',
  expand:'M14 4h6v6 M20 4l-7 7 M10 20H4v-6 M4 20l7-7',
  list:'M8 6h13 M8 12h13 M8 18h13 M3 6h.3 M3 12h.3 M3 18h.3',
  grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  more:'M4 12h.1 M12 12h.1 M20 12h.1',check:'m4 12 5 5L20 6',
  folder:'M3 6h7l2 3h9v11H3z',import:'M12 3v12 M7 10l5 5 5-5 M4 16v5h16v-5',
  link:'M10 14l4-4 M9 15l-2 2a3 3 0 0 1-4-4l5-5a3 3 0 0 1 4 0 M15 9l2-2a3 3 0 0 1 4 4l-5 5a3 3 0 0 1-4 0',
  info:'M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18z M12 11v5 M12 7h.1',
} as const;
export type IconName=keyof typeof paths;
export default function WorkspaceIcon({name,size=18,style}:{name:IconName;size?:number;style?:CSSProperties}){
  return <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name==='more'?3:1.65} strokeLinecap="round" strokeLinejoin="round" style={style}><path d={paths[name]}/></svg>;
}
