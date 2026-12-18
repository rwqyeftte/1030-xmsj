import {ArticleIcon} from '@phosphor-icons/react/Article';
import {BookOpenIcon} from '@phosphor-icons/react/BookOpen';
import {FileTextIcon} from '@phosphor-icons/react/FileText';
import {FilmStripIcon} from '@phosphor-icons/react/FilmStrip';
import {GraphIcon} from '@phosphor-icons/react/Graph';
import {ImageIcon} from '@phosphor-icons/react/Image';
import {LightbulbIcon} from '@phosphor-icons/react/Lightbulb';
import {MagnifyingGlassIcon} from '@phosphor-icons/react/MagnifyingGlass';
import {NotePencilIcon} from '@phosphor-icons/react/NotePencil';
import {TagIcon} from '@phosphor-icons/react/Tag';
import {UserIcon} from '@phosphor-icons/react/User';
import type {ContextNode} from './context-network';
import {mediaLabels} from './presentation';

export const nodeTypes = {
  query:   {label:'检索', icon:MagnifyingGlassIcon, color:'var(--site-text)'},
  paper:   {label:mediaLabels.paper, icon:FileTextIcon, color:'#3976ce'},
  book:    {label:mediaLabels.book, icon:BookOpenIcon, color:'#8951ce'},
  article: {label:mediaLabels.article, icon:ArticleIcon, color:'#3e6cba'},
  image:   {label:mediaLabels.image, icon:ImageIcon, color:'#158780'},
  video:   {label:mediaLabels.video, icon:FilmStripIcon, color:'#ca536a'},
  note:    {label:'笔记', icon:NotePencilIcon, color:'#b97119'},
  idea:    {label:'研究卡片', icon:LightbulbIcon, color:'#8454bb'},
  authors: {label:'作者', icon:UserIcon, color:'#1882b1'},
  subjects:{label:'主题', icon:TagIcon, color:'#258451'},
};

export function nodeType(node:ContextNode) {
  if (node.kind==='facet') return node.facet ?? 'subjects';
  if (node.kind && node.kind!=='resource') return node.kind;
  return node.mediaType ?? 'paper';
}

export function TypeIcon({type, size=17}:{type:keyof typeof nodeTypes; size?:number}) {
  const {icon:Icon,color}=nodeTypes[type];
  return <Icon size={size} color={color} aria-hidden="true"/>;
}

export function NetworkIcon() {
  return <span className="lit-network-icon" aria-hidden="true"><GraphIcon size={25} weight="light"/></span>;
}
