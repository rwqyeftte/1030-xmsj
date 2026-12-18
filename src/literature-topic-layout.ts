import type {ContextEdge, ContextGraph, ContextNode} from './context-network';

interface Point {x:number; y:number}
export interface TopicNode extends Point {paper:ContextNode; width:number; height:number; lines:string[]}
export interface TopicLine<E extends ContextEdge> {edge:E; path:string}
// The coordinates of a node denote its icon centre. Labels sit below it.
export const iconSize=44;
const row=150;
const column=204;
const phoneColumn=172;
const inset=14;

function unitWidth(text:string) {
  return Array.from(text).reduce((sum, ch) => sum + (/[ -~]/.test(ch) ? 0.58 : 1), 0);
}

function titleLines(title:string,limit:number) {
  const chars=Array.from(title.trim().replace(/\s+/g,' '));
  const width=unitWidth(chars.join(''));
  if (width<=limit) return [chars.join('')];
  // Balance two lines and avoid dangling punctuation in Chinese titles.
  const target=Math.min(limit,width/2);
  let split=1, used=0, score=Infinity;
  for (let i=1;i<chars.length;i++) {
    used+=unitWidth(chars[i-1]);
    if (used>limit) break;
    const penalty=Math.abs(target-used)+Math.max(0,Math.min(width,limit*2)-used-limit)*2
      + (/^[，。；：！？、）”》]/.test(chars[i]) || /[（“《]$/.test(chars[i-1]) ? 3 : 0)
      + (/^[a-zA-Z0-9]{2}$/.test(chars[i-1]+chars[i]) ? 2 : 0);
    if (penalty<score) {score=penalty;split=i;}
  }
  const tail=chars.slice(split,split+limit*2);
  if (split+tail.length<chars.length || unitWidth(tail.join(''))>limit) {
    while (unitWidth(tail.join(''))>limit-1) tail.pop();
    tail.push('…');
  }
  return [chars.slice(0,split).join('').trim(),tail.join('').trim()];
}

function cross(a:Point, b:Point, c:Point) {
  return (b.x-a.x)*(c.y-a.y) - (b.y-a.y)*(c.x-a.x);
}

function intersect(a:Point, b:Point, c:Point, d:Point) {
  return cross(a,b,c)*cross(a,b,d) < 0 && cross(c,d,a)*cross(c,d,b) < 0;
}

function makeNode(paper:ContextNode, point:Point, narrow:boolean):TopicNode {
  const limit=narrow ? 9 : 11;
  const lines=titleLines(paper.title,limit);
  return {...point,paper,lines,width:Math.max(64,...lines.map(line=>unitWidth(line)*16+12)),height:iconSize+7+lines.length*21};
}

// Place a small network around the query (or the most connected item). Keep
// isolated items together in the remaining space and never invent links.
function orbit(count:number,center:boolean):Point[] {
  if (count===1) return [{x:0,y:0}];
  if (count===2) return [{x:-146,y:0},{x:146,y:0}];
  if (count===3) return [{x:0,y:-86},{x:-181,y:84},{x:181,y:84}];
  const outer=count-Number(center);
  const rx=Math.max(229,outer*35+22), ry=Math.max(153,outer*20+46);
  const points:Point[]=center ? [{x:0,y:0}] : [];
  for (let i=0;i<outer;i++) {
    const angle=(i+0.04)*2*Math.PI/outer;
    points.push({x:Math.sin(angle)*rx,y:-Math.cos(angle)*ry});
  }
  return points;
}

// Order nearby nodes so the fewest connections cross another link or title.
function placeComponent(papers:ContextNode[], edges:ContextEdge[], columns:number, radial:boolean, narrow:boolean) {
  const rows = Math.ceil(papers.length / columns);
  const degree=new Map(papers.map(p=>[p.id,new Set<string>()]));
  for (const {from,to} of edges) {
    degree.get(from)!.add(to);
    degree.get(to)!.add(from);
  }
  const query=papers.find(p=>p.kind==='query');
  const hub=query ?? papers.reduce((a,b)=>degree.get(a.id)!.size>=degree.get(b.id)!.size?a:b);
  const pin=!!query || degree.get(hub.id)!.size>=3;
  const pitch=narrow ? phoneColumn : column;
  const slots=radial ? orbit(papers.length,pin) : Array.from({length:rows*columns},(_,i)=>{
    const r=Math.floor(i/columns), c=i%columns;
    return {x:(c+0.5+(r%2 ? 0.07 : 0))*pitch,y:(r+0.5+0.10*Math.sin(2.2*c+0.7*r))*row};
  });
  if (!radial && pin) {
    const mid=Math.floor((rows-1)/2)*columns+Math.floor(columns/2);
    [slots[0],slots[mid]]=[slots[mid],slots[0]];
  }
  if (pin) papers=[hub,...papers.filter(p=>p!==hub)];
  const indices = new Map(papers.map((paper,i) => [paper.id,i]));
  const links = edges.map(edge => [indices.get(edge.from)!, indices.get(edge.to)!]);
  const first=pin ? 1 : 0;
  let best=slots.map((_,i)=>i);
  if (links.length > 1 && papers.length <= 32 && links.length <= 46) {
    const cost = slots.map(a => slots.map(b => {
      const dx=b.x-a.x, dy=b.y-a.y, length=dx*dx+dy*dy;
      let value=length/(pitch*row);
      for (const other of slots) {
        if (other===a || other===b || length===0) continue;
        const t=((other.x-a.x)*dx+(other.y-a.y)*dy)/length;
        if (t<=0 || t>=1) continue;
        const x=Math.abs(other.x-a.x-t*dx),y=Math.abs(other.y-a.y-t*dy);
        if (x<78 && y<50) value+=x<32 && y<32 ? 50 : 18;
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
        for (let i=order.length-1;i>first;i--) {
          state=(Math.imul(state,1664525)+1013904223)>>>0;
          const j=first+state%(i+1-first);
          [order[i],order[j]]=[order[j],order[i]];
        }
      }
      let value=score(order);
      for (let pass=0;pass<6;pass++) {
        const start=value;
        for (let i=first;i<papers.length;i++) {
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
  return {rows,nodes:papers.map((paper,i)=>makeNode(paper,slots[best[i]],narrow))};
}

// Shift both endpoints by the same normal vector before trimming the segment.
// This keeps parallel relationships distinct, even when their directions differ.
function perimeter(node:TopicNode,dx:number,dy:number,shift:Point) {
  const radius=iconSize/2+4;
  const exitX=(halfWidth:number)=>dx ? (halfWidth-Math.sign(dx)*shift.x)/Math.abs(dx) : Infinity;
  const exitY=dy ? (radius-Math.sign(dy)*shift.y)/Math.abs(dy) : Infinity;
  let t=Math.min(exitX(radius),exitY);
  if (dy>0) {
    const side=exitX(node.width/2);
    if (shift.y+dy*side>=radius) t=Math.min(side,(node.height-iconSize/2+4-shift.y)/dy);
  }
  return {x:node.x+shift.x+dx*t,y:node.y+shift.y+dy*t};
}

// For a long link, compare straight paths from the centre and both sides
// of the icon. Prefer the centre unless another icon or title is in the way.
function clearOffset(a:TopicNode,b:TopicNode,nodes:TopicNode[]) {
  const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);
  let best=0, cost=Infinity;
  for (const offset of [0,18,-18]) {
    let score=0;
    for (const node of nodes) {
      if (node===a || node===b) continue;
      const along=(node.x-a.x)*dx+(node.y-a.y)*dy;
      if (along<=0 || along>=length*length) continue;
      const distance=cross(a,b,node)/length-offset;
      if (Math.abs(distance)<30) score+=60-Math.abs(distance);
      const textHeight=node.height-iconSize-7;
      const titleDistance=distance+(iconSize/2+7+textHeight/2)*dx/length;
      if (Math.abs(titleDistance)*length<(node.width*Math.abs(dy)+textHeight*Math.abs(dx))/2) score+=8;
    }
    if (score<cost) {best=offset;cost=score;}
    if (!cost) break;
  }
  return best;
}

function linePath(a:TopicNode,b:TopicNode,offset:number) {
  const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);
  const shift={x:-dy*offset/length,y:dx*offset/length};
  const start=perimeter(a,dx,dy,shift),end=perimeter(b,-dx,-dy,shift);
  return 'M '+start.x+' '+start.y+' L '+end.x+' '+end.y;
}

export function layoutTopicGraph<E extends ContextEdge>(graph:ContextGraph<E>,narrow:boolean,availableWidth=1200) {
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
  const columnsThatFit=Math.max(2,Math.floor(availableWidth/(column*.82)));
  const limit=narrow ? 2 : Math.min(columnsThatFit,Math.max(2,Math.ceil(Math.sqrt(graph.nodes.length)*1.17)));
  const nodes:TopicNode[]=[];
  const radial=!narrow && graph.nodes.length<=13 && graph.edges.length>0 &&
    availableWidth>=Math.min(860,graph.nodes.length*57+120);
  if (radial) {
    nodes.push(...placeComponent(graph.nodes,graph.edges,limit,true,false).nodes);
  } else {
    let left=0,top=0,shelf=0;
    for (const cluster of clusters) {
      const ids=new Set(cluster.map(p=>p.id));
      const edges=graph.edges.filter(edge=>ids.has(edge.from));
      const columns=Math.min(cluster.length,limit);
      const component=placeComponent(cluster,edges,columns,false,narrow);
      if (left && left+columns>limit) {top+=shelf; left=0; shelf=0;}
      for (const node of component.nodes) {
        nodes.push({...node,x:left*(narrow?phoneColumn:column)+node.x,y:top*row+node.y});
      }
      left+=columns;
      shelf=Math.max(shelf,component.rows);
    }
  }
  const minX=Math.min(...nodes.map(n=>n.x-n.width/2));
  const minY=Math.min(...nodes.map(n=>n.y-iconSize/2));
  for (const node of nodes) {
    node.x+=inset-minX;
    node.y+=inset-minY;
  }
  const width=Math.max(1,...nodes.map(n=>n.x+n.width/2))+inset;
  const height=Math.max(1,...nodes.map(n=>n.y+n.height-iconSize/2))+inset;
  const byId=new Map(nodes.map(node=>[node.paper.id,node]));
  const pairs=new Map<string,E[]>();
  for (const edge of graph.edges) {
    const key=JSON.stringify([edge.from,edge.to].sort());
    if (!pairs.has(key)) pairs.set(key,[]);
    pairs.get(key)!.push(edge);
  }
  const lines:TopicLine<E>[]=[];
  const length=(edge:E)=>{
    const a=byId.get(edge.from)!,b=byId.get(edge.to)!;
    return Math.hypot(a.x-b.x,a.y-b.y);
  };
  // Keep shorter links clickable where long connections run alongside them.
  for (const pair of [...pairs.values()].sort((a,b)=>length(b[0])-length(a[0]))) {
    const spacing=Math.min(22,(iconSize-8)/Math.max(1,pair.length-1));
    pair.forEach((edge,index)=>{
      const a=byId.get(edge.from)!, b=byId.get(edge.to)!;
      const offset=pair.length===1 ? clearOffset(a,b,nodes) : (index-(pair.length-1)/2)*spacing*(edge.from<edge.to ? 1 : -1);
      lines.push({edge,path:linePath(a,b,offset)});
    });
  }
  return {nodes,lines,width,height};
}
