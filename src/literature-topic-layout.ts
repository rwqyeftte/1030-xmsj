import type {ContextEdge, ContextGraph, ContextNode} from './context-network';
import {nodeCaption} from './context-network';

interface Point {x:number; y:number}
export interface TopicNode extends Point {paper:ContextNode; width:number; height:number; lines:string[]}
export interface TopicLine<E extends ContextEdge> {edge:E; path:string}
const column = 206;
const row = 107;
const inset = 18;

function titleLines(title:string) {
  const lines:string[] = [];
  let line = '', units = 0;
  for (const character of title) {
    const advance = /[\x20-\x7e]/.test(character) ? 0.55 : 1;
    if (units + advance > 11) {
      lines.push(line);
      line = '';
      units = 0;
    }
    line += character;
    units += advance;
  }
  if (line) lines.push(line);
  return lines.length > 3 ? [...lines.slice(0,2), lines[2].slice(0,-1) + '…'] : lines;
}

function unitWidth(text:string) {
  return Array.from(text).reduce((sum, ch) => sum + (/[\x20-\x7e]/.test(ch) ? 0.55 : 1), 0);
}

function cross(a:Point, b:Point, c:Point) {
  return (b.x-a.x)*(c.y-a.y) - (b.y-a.y)*(c.x-a.x);
}

function intersect(a:Point, b:Point, c:Point, d:Point) {
  return cross(a,b,c)*cross(a,b,d) < 0 && cross(c,d,a)*cross(c,d,b) < 0;
}

// Pack connected papers into nearby slots. Penalizing links that cross a third
// slot also leaves space to click the line between the two actual endpoints.
function placeComponent(papers:ContextNode[], edges:ContextEdge[], columns:number) {
  const rows = Math.ceil(papers.length / columns);
  const slots:Point[] = Array.from({length:rows*columns}, (_,i) => ({
    x:i%columns + (Math.floor(i/columns)%2 === 0 ? 0 : 0.07), y:Math.floor(i/columns)
  }));
  const indices = new Map(papers.map((paper,i) => [paper.id,i]));
  const links = edges.map(edge => [indices.get(edge.from)!, indices.get(edge.to)!]);
  let best=slots.map((_,i)=>i);
  if (links.length > 1 && papers.length <= 32 && links.length <= 46) {
    const cost = slots.map(a => slots.map(b => {
      const dx=b.x-a.x, dy=b.y-a.y, length=dx*dx+dy*dy;
      let value=length;
      for (const other of slots) {
        if (other===a || other===b || length===0) continue;
        const t=((other.x-a.x)*dx+(other.y-a.y)*dy)/length;
        if (t<=0 || t>=1) continue;
        if (Math.abs(other.x-a.x-t*dx)<0.42 && Math.abs(other.y-a.y-t*dy)<0.39) value+=18;
      }
      return value;
    }));
    function score(order:number[]) {
      let total=0;
      for (let i=0;i<links.length;i++) {
        const [a,b]=links[i].map(index=>order[index]);
        total+=cost[a][b];
        for (let j=0;j<i;j++) {
          const [c,d]=links[j].map(index=>order[index]);
          if (intersect(slots[a],slots[b],slots[c],slots[d])) total+=12;
        }
      }
      return total;
    }
    let bestScore=Infinity;
    for (let seed=0;seed<3;seed++) {
      const order=slots.map((_,i)=>i);
      if (seed) {
        let state=seed;
        for (let i=order.length-1;i>0;i--) {
          state=(Math.imul(state,1664525)+1013904223)>>>0;
          const j=state%(i+1);
          [order[i],order[j]]=[order[j],order[i]];
        }
      }
      let value=score(order);
      for (let pass=0;pass<6;pass++) {
        const start=value;
        for (let i=0;i<papers.length;i++) {
          for (let j=i+1;j<order.length;j++) {
            [order[i],order[j]]=[order[j],order[i]];
            const next=score(order);
            if (next<value-0.001) value=next;
            else [order[i],order[j]]=[order[j],order[i]];
          }
        }
        if (value===start) break;
      }
      if (value<bestScore) {bestScore=value; best=order;}
    }
  }
  // With two search results, keep their relationship visible across the base
  // of a triangle; the query has its own links to both results.
  const queryIndex=papers.findIndex(p=>p.kind==='query');
  const triangle=queryIndex>=0 && papers.length===3 && columns===2;
  const results=triangle ? papers.filter(p=>p.kind!=='query') : [];
  const nodes=papers.map((paper,i)=>{
    let p=slots[best[i]];
    if (triangle) p=i===queryIndex ? {x:0.5,y:0} : {x:results.indexOf(paper),y:1};
    const lines=titleLines(paper.title);
    const author=nodeCaption(paper);
    const width=Math.min(174,Math.max(92,...lines.map(line=>unitWidth(line)*14+20),unitWidth(author)*11+20));
    return {paper,lines,width,height:22+lines.length*17+(author ? 15 : 0),x:p.x*column+column/2,y:p.y*row+row/2};
  });
  return {columns, rows, nodes};
}

function perimeter(node:TopicNode, toward:Point) {
  const dx=toward.x-node.x, dy=toward.y-node.y;
  const t=1/Math.max(Math.abs(dx)/(node.width/2+2),Math.abs(dy)/(node.height/2+2),0.0001);
  return {x:node.x+dx*t,y:node.y+dy*t};
}

function linePath(a:TopicNode,b:TopicNode,nodes:TopicNode[],offset:number) {
  const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy) || 1;
  let bestPath='', fewest=Infinity;
  // When a direct line would pass through another title, bend it into the gap.
  for (const bend of [offset,offset+35,offset-35,offset+72,offset-72,offset+118,offset-118]) {
    const c={x:(a.x+b.x)/2-dy*bend/length,y:(a.y+b.y)/2+dx*bend/length};
    const start=perimeter(a,c), end=perimeter(b,c);
    let hits=0;
    for (let i=1;i<28;i++) {
      const t=i/28,u=1-t;
      const x=u*u*start.x+2*u*t*c.x+t*t*end.x, y=u*u*start.y+2*u*t*c.y+t*t*end.y;
      if (nodes.some(p=>p!==a && p!==b && Math.abs(x-p.x)<p.width/2+4 && Math.abs(y-p.y)<p.height/2+4)) hits++;
    }
    if (hits<fewest) {
      fewest=hits;
      bestPath='M '+start.x+' '+start.y+' Q '+c.x+' '+c.y+' '+end.x+' '+end.y;
    }
    if (hits===0) break;
  }
  return bestPath;
}

export function layoutTopicGraph<E extends ContextEdge>(graph:ContextGraph<E>,narrow:boolean) {
  const papers = new Map(graph.nodes.map(p=>[p.id,p]));
  const neighbors = new Map(graph.nodes.map(p=>[p.id,new Set<string>()]));
  for (const edge of graph.edges) {
    neighbors.get(edge.from)?.add(edge.to);
    neighbors.get(edge.to)?.add(edge.from);
  }
  const remaining=new Set(papers.keys());
  const clusters:ContextNode[][]=[];
  for (const id of papers.keys()) {
    if (!remaining.delete(id)) continue;
    const queue=[id];
    for (let i=0;i<queue.length;i++) {
      for (const next of neighbors.get(queue[i])!) {
        if (remaining.delete(next)) queue.push(next);
      }
    }
    clusters.push(queue.map(key=>papers.get(key)!));
  }
  // Largest components first; separate components never share a link.
  clusters.sort((a,b)=>b.length-a.length);
  const phoneColumns=graph.nodes.length <= 18 ? 2 : Math.ceil(Math.sqrt(graph.nodes.length*0.34));
  const limit=narrow ? phoneColumns : Math.max(2,Math.ceil(Math.sqrt(graph.nodes.length)*1.17));
  const nodes:TopicNode[]=[];
  let left=0,top=0,shelf=0,used=0;
  for (const cluster of clusters) {
    const ids=new Set(cluster.map(p=>p.id));
    const edges=graph.edges.filter(edge=>ids.has(edge.from));
    const columns=Math.min(cluster.length,limit,Math.ceil(Math.sqrt(cluster.length)));
    const component=placeComponent(cluster,edges,columns);
    if (left && left+columns>limit) {top+=shelf+0.25; left=0; shelf=0;}
    for (const node of component.nodes) {
      nodes.push({...node,x:inset+left*column+node.x,y:inset+top*row+node.y});
    }
    used=Math.max(used,left+columns);
    left+=columns;
    shelf=Math.max(shelf,component.rows);
  }
  const byId=new Map(nodes.map(node=>[node.paper.id,node]));
  const pairs=new Map<string,E[]>();
  for (const edge of graph.edges) {
    const key=JSON.stringify([edge.from,edge.to].sort());
    if (!pairs.has(key)) pairs.set(key,[]);
    pairs.get(key)!.push(edge);
  }
  const lines:TopicLine<E>[]=[];
  for (const pair of pairs.values()) {
    pair.forEach((edge,index)=>{
      const a=byId.get(edge.from)!, b=byId.get(edge.to)!;
      const offset=(index-(pair.length-1)/2)*40*(edge.from<edge.to ? 1 : -1);
      lines.push({edge,path:linePath(a,b,nodes,offset)});
    });
  }
  return {nodes,lines,width:Math.max(1,used)*column+inset*2+column*0.07,height:Math.max(1,top+shelf)*row+inset*2};
}
