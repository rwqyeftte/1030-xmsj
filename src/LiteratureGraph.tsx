import {useEffect, useId, useMemo, useRef, useState} from 'react';
import type {ObjectRef, Resource} from '../contracts/domain';
import {bookReadingsUrl, buildLiteratureGraph, type LiteratureEdge} from './literature-relations';
import {
  graphScope, groupOf, indexNetwork, literatureCount, literatureReadUrl, matchingPapers, paperGroupFor, resolveLiteratureView, unlinkedGroup,
  type LiteratureSource
} from './literature-network';
import LiteratureGroups from './LiteratureGroups';
import LiteratureTopicMap from './LiteratureTopicMap';
import NetworkEvidencePanel from './NetworkEvidencePanel';
import NetworkRelationPicker from './NetworkRelationPicker';
import {NetworkIcon} from './NetworkIcons';
import {useApp} from './store';
import {Link, nav, useLocation} from './ui';
import {localPaper} from './local-papers';
import {literatureGraphUrl} from './workbench-navigation';
import './LiteratureGraph.css';

interface Props {
  resources: Resource[];
  source?: LiteratureSource;
  onAddToProject?: (refs: ObjectRef[]) => void;
}

const nameGroup = (key: string) => key === unlinkedGroup ? '暂无已核对的关联' : key;

function paperLabel(paper: Resource) {
  const credit = [paper.authors?.join('、'), paper.sourceDate].filter(Boolean).join(' · ');
  return <><strong>{paper.title}</strong>{credit && <small>{credit}</small>}</>;
}

export default function LiteratureGraph({resources, source = 'workbench', onAddToProject}: Props) {
  const {data} = useApp();
  const {pathname, search} = useLocation();
  const graph = useMemo(() => buildLiteratureGraph(resources, data.contents), [resources, data.contents]);
  const {papers, members} = useMemo(() => indexNetwork(graph), [graph]);
  const query = new URLSearchParams(search);
  const {group, overview, selection} = resolveLiteratureView(graph, members, query, source);
  const scope = useMemo(() => graphScope(graph, members, group), [graph, members, group]);
  const shown = overview ? graph : scope;
  const readingsUrl = bookReadingsUrl(shown.nodes,query.get('paperRelation'));
  const focusId = query.get('paperFocus') || '';
  const highlightPaperId = !selection && scope.nodes.some(p => p.id === focusId) ? focusId : undefined;
  const hasImages = shown.nodes.some(resource=>resource.mediaType==='image');
  const topicGroups = Array.from(members.keys()).filter(key => key !== unlinkedGroup);
  const fullTopic = group || (selection && groupOf(selection)) || (topicGroups.length === 1 ? topicGroups[0] : '');
  const showFullTopic = source === 'search' && !overview && fullTopic && fullTopic !== unlinkedGroup;
  const title = overview ? (hasImages?'按主题浏览馆藏':'按主题浏览文献') : group ? nameGroup(group) : '搜索结果关联图';
  const [find, setFind] = useState('');
  const directory = useRef<HTMLDetailsElement>(null);
  const details = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const section = useRef<HTMLElement>(null);
  const id = useId();

  useEffect(()=>{
    if (!selection) return;
    const frame = requestAnimationFrame(()=>{
      details.current?.focus({preventScroll:true});
      details.current?.scrollIntoView({block:'nearest'});
    });
    return ()=>cancelAnimationFrame(frame);
  },[selection?.id]);

  function update(changes: Record<string,string | null>, replace = true) {
    const next = new URLSearchParams(search);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value); else next.delete(key);
    }
    const suffix = next.toString();
    nav(pathname + (suffix ? '?' + suffix : ''), {preserveScroll:true, replace});
  }

  function closeDirectory() {
    if (directory.current) directory.current.open = false;
    setFind('');
  }

  function chooseGroup(nextGroup: string) {
    closeDirectory();
    update({paperGroup:nextGroup, paperView:null, paperFocus:null, paperRelation:null}, false);
    heading.current?.focus();
  }

  function locatePaper(paperId: string) {
    const topic = source === 'workbench' && (overview || !group) ? paperGroupFor(members, paperId) : group;
    closeDirectory();
    update({paperGroup:topic, paperFocus:paperId, paperRelation:null, paperView:null});
    heading.current?.focus({preventScroll:true});
  }

  function select(edge: LiteratureEdge) {
    update({paperGroup:group, paperRelation:edge.id, paperFocus:null, paperView:null});
  }

  function closeEvidence() {
    if (!selection) return;
    const previous = section.current?.querySelector<SVGElement | HTMLElement>(
      '[data-edge-id="' + CSS.escape(selection.id) + '"]'
    );
    update({paperGroup:group, paperRelation:null});
    requestAnimationFrame(() => (previous || heading.current)?.focus());
  }

  return <section ref={section} className="lit-graph" aria-labelledby={id + '-title'} data-testid="literature-graph">
    <header className="lit-header">
      <div className="lit-title">
        <NetworkIcon/>
        <div><h2 ref={heading} tabIndex={-1} id={id + '-title'}>{title}</h2>
          <p>{literatureCount(shown.nodes)}<span aria-hidden="true"> / </span>{shown.edges.length} 条内容关联</p>
        </div>
      </div>
      {!overview && <NetworkRelationPicker edges={scope.edges} selectedId={selection?.id}
        titleOf={id=>papers.get(id)?.title || ''} onSelect={edge=>edge ? select(edge) : closeEvidence()}/>}
    </header>
    {readingsUrl && <p className="lit-empty"><Link to={readingsUrl}>查看《匠韵渲彩》书内对读 ↗</Link></p>}
    {shown.nodes.length > 0 && <div className="lit-controls">
      {!overview && source === 'workbench' &&
        <button type="button" className="lit-view-toggle" onClick={() => chooseGroup('')}>主题总览</button>}
      {!overview && members.size > 0 && <label>主题范围
        <select value={group} onChange={e => chooseGroup(e.target.value)}>
          {source === 'search' && <option value="">全部搜索结果</option>}
          {Array.from(members, ([key, ids]) => <option key={key} value={key}>{nameGroup(key)}（{ids.size}）</option>)}
        </select>
      </label>}
      {overview && source === 'search' && <button type="button" className="lit-view-toggle" onClick={() => chooseGroup('')}>返回结果图</button>}
      {showFullTopic && <Link className="lit-full-topic" to={literatureGraphUrl + '?' + new URLSearchParams({paperGroup:fullTopic})}>
        查看完整主题<span aria-hidden="true"> ↗</span>
      </Link>}
      <details ref={directory} className="lit-directory">
        <summary>{hasImages?'查找资料':'查找文献'}</summary>
        <div className="lit-directory-body">
          <label>题名、作者或主题<input type="search" value={find} onChange={e => setFind(e.target.value)} placeholder="在当前范围查找"/></label>
          <PaperMatches papers={shown.nodes} find={find} members={members} locate={locatePaper}/>
        </div>
      </details>
    </div>}
    {overview ? <LiteratureGroups graph={graph} members={members} choose={chooseGroup}/> :
      scope.edges.length > 0 ? <LiteratureTopicMap key={group || 'results'} graph={scope}
        selectedId={selection?.id} highlightPaperId={highlightPaperId} onSelect={select}/> :
      scope.nodes.length > 0 ? <section className="lit-isolates">
        {group !== unlinkedGroup && !readingsUrl && <p>当前范围内暂无已核对的关联。</p>}
        <ul>{scope.nodes.map(paper => <li key={paper.id} data-active={paper.id === highlightPaperId}>
          <Link to={literatureReadUrl(paper.id)}>{paperLabel(paper)}</Link>
        </li>)}</ul>
      </section> : <p className="lit-empty">当前范围没有关联图收录的文献。</p>}
    {selection && <NetworkEvidencePanel literature edge={selection} panelRef={details} onClose={closeEvidence}
      readingId={query.get('paperRelation')} onSelectReading={id=>update({paperRelation:id})}
      nodeOf={paperId=>papers.get(paperId)}
      addLabel={selection.evidence.some(e=>papers.get(e.paperId)?.mediaType==='image' || localPaper(e.paperId)?.documentType==='book')?'将这两项加入项目':'将这两篇加入项目'}
      onAdd={onAddToProject && (()=>onAddToProject(selection.evidence.map(e=>({kind:'resource',id:e.paperId}))))}/>}
  </section>;
}

function PaperMatches({papers, find, members, locate}: {
  papers: Resource[]; find: string; members: Map<string, Set<string>>; locate: (id: string) => void;
}) {
  const matches = matchingPapers(papers, find, members);
  return matches.length > 0 ? <ul aria-label="文献目录">{matches.map(paper => <li key={paper.id}>
    <button type="button" onClick={() => locate(paper.id)}>{paperLabel(paper)}</button>
  </li>)}</ul> : <p role="status">没有匹配的文献。</p>;
}
