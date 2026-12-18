import type {ObjectRef, Resource} from '../contracts/domain';
import {craftBookId} from './craft-book';

export interface ContextNode {
  id: string;
  title: string;
  authors?: string[] | null;
  subtitle?: string;
  href?: string;
  kind?: 'query' | 'resource' | 'note' | 'idea' | 'facet';
  mediaType?: Resource['mediaType'];
  facet?: 'authors' | 'subjects';
  ref?: ObjectRef;
}

export function nodeCaption(node: ContextNode) {
  return node.subtitle ?? (node.authors || []).join('、');
}

export interface ContextEvidence {
  paperId: string;
  pageTitle?: string;
  quote: string;
  heading: string;
  href?: string;
  page?: number;
  highlights?: string[];
  linkLabel?: string;
  image?: {src: string; alt: string};
  catalogNote?: boolean;
}

export interface ContextReading {
  id: string;
  category: string;
  label: string;
  summary: string;
  explanation: string;
  evidence: ContextEvidence[];
}

export interface ContextEdge extends ContextReading {
  group?: string;
  from: string;
  to: string;
  direction?: 'cites' | 'directed';
  alternatives?: ContextReading[];
}

export function findNetworkEdge<E extends ContextEdge>(edges: readonly E[], id: string | null) {
  if (!id) return;
  return edges.find(edge => edge.id === id || edge.alternatives?.some(pair => pair.id === id));
}

export interface ContextGraph<E extends ContextEdge = ContextEdge> {
  nodes: ContextNode[];
  edges: E[];
}

type Field = 'authors' | 'subjects';
const fields: Field[] = ['authors','subjects'];
const metadataLabels = {
  authors:{category:'共同作者', heading:'编目作者'},
  subjects:{category:'共同主题标签', heading:'编目主题'}
};

function catalogEvidence(resource: Resource, field: Field, values: string[]): ContextEvidence {
  return {
    paperId:resource.id, catalogNote:true, heading:metadataLabels[field].heading, quote:(resource[field] || []).join('、'),
    highlights:values, href:'/resources/' + encodeURIComponent(resource.id), linkLabel:'查看资料条目'
  };
}

// Material nodes are provided by the caller. A field shared by a larger group
// gets one labeled node so the graph does not imply dozens of pairwise readings.
export function catalogNetwork(resources: readonly Resource[], reviewed: readonly ContextEdge[] = []): ContextGraph {
  const nodes: ContextNode[] = [], edges: ContextEdge[] = [];
  const unique = [...new Map(resources.map(r => [r.id,r])).values()];
  for (const field of fields) {
    const index = new Map<string,Resource[]>();
    for (const resource of unique) {
      const values = new Set(resource[field]?.map(v => v.trim()).filter(Boolean));
      for (const value of values) {
        if (field === 'authors' && /^(佚名|不详|未知|匿名|未署名)$/.test(value)) continue;
        if (field === 'subjects' && value === '演示') continue;
        const matches = index.get(value) || [];
        matches.push(resource);
        index.set(value,matches);
      }
    }
    const groups = new Map<string,{values:string[]; matches:Resource[]}>();
    for (const [value, matches] of index) {
      if (matches.length < 2) continue;
      const memberKey = JSON.stringify(matches.map(r => r.id).sort());
      const group = groups.get(memberKey) || {values:[], matches};
      group.values.push(value);
      groups.set(memberKey,group);
    }
    for (const {values, matches} of groups.values()) {
      values.sort();
      const title = values.join('、');
      const facetId = 'catalog:' + field + ':' + values.map(encodeURIComponent).join('/');
      const {category, heading} = metadataLabels[field];
      if (matches.length === 2) {
        const [a,b] = matches;
        // Prefer the book's page-level comparison over a second line for generic tags.
        if (matches.some(item=>item.id===craftBookId) && reviewed.some(edge=>
          (edge.from===a.id && edge.to===b.id) || (edge.from===b.id && edge.to===a.id))) continue;
        const summary = '两份资料的' + heading + '均列有“' + title + '”。';
        edges.push({id:facetId + ':pair:' + [a.id,b.id].sort().map(encodeURIComponent).join('/'),
          from:a.id, to:b.id, category, label:title, summary, explanation:summary,
          evidence:matches.map(r => catalogEvidence(r,field,values))});
      } else {
        nodes.push({id:facetId, title, kind:'facet', facet:field, subtitle:category});
        for (const resource of matches) {
          const summary = '这份资料的' + heading + '中列有“' + title + '”。';
          edges.push({id:facetId + ':item:' + encodeURIComponent(resource.id), from:facetId, to:resource.id,
            category, label:title, summary, explanation:summary, evidence:[catalogEvidence(resource,field,values)]});
        }
      }
    }
  }
  return {nodes,edges};
}
