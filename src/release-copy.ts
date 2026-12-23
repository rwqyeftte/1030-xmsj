import type {AppData, ResearchPlan} from '../contracts/domain';
import seed from '../contracts/fixtures.json';
import {resolveTextAnchor} from './text-anchors';

const defaults = seed as AppData;

// Only replace the exact previous values of built-in records. The IDs are
// permanent references in boards, notes, saved searches and shared links.
const oldTitles: Record<string, string> = {
  'DEMO-TEXT': '保温瓶研究准备｜合成阅读测试文本',
  'DEMO-IMAGE': '保温瓶版面｜合成选区测试图',
  'DEMO-VIDEO': '资料观察过程｜合成时间轴',
  'DEMO-RESTRICTED': '受限资料｜权限演示记录',
  'PRIVATE-DEMO': '私人上传｜隐私隔离测试记录',
  'project-demo-01': '日用品广告研究（演示项目）',
  'project-empty': '新课题（空白演示）',
  'project-archived': '已归档课题（只读演示）',
  'collection-demo-01': '广告研究参考（演示收藏夹）',
  'collection-empty': '待整理（空收藏夹）',
  'note-demo-01': '阅读位置能否准确恢复（演示笔记）',
  'note-demo-02': '版面区域观察（演示笔记）',
  'note-demo-03': '两个合成材料的比较记录（演示）',
};
const oldBodies: Record<string, string> = {
  'note-demo-01': '这是针对合成文本的摘录练习，不是史料结论。',
  'note-demo-02': '合成示意图中有一个标为“模拟商品区域”的矩形，用来测试选区回溯。',
  'note-demo-03': '文字锚点与图像锚点采用不同定位方式。本条仅演示比较笔记的数据结构。',
};
const oldQuestion = '拟比较产品图像与文字如何表达信息；当前材料仅用于流程测试。';

function updateTitle(record: {id:string; title:string}, entries: {id:string; title:string}[]) {
  const current = entries.find(item => item.id === record.id);
  if (current && record.title === oldTitles[record.id]) record.title = current.title;
}
function updateBody(id: string, revision: {body:string}) {
  const note = defaults.notes.find(item => item.id === id);
  if (note && revision.body === oldBodies[id]) revision.body = note.revisions[0].body;
}
function updatePlan(plan: ResearchPlan) {
  if (plan.projectId !== 'project-demo-01') return;
  const fresh = defaults.researchPlans.find(item => item.projectId === plan.projectId)!.sections;
  const {topic,question,method,feasibility} = plan.sections;
  if (topic.body === oldTitles[plan.projectId]) topic.body = fresh.topic.body;
  if (question.body === oldQuestion) question.body = fresh.question.body;
  if (method.body === '演示性材料比较；实际方法仍待研究者确定。') method.body = fresh.method.body;
  if (feasibility.body === '真实目录条目缺少原件，尚不能形成历史结论。') feasibility.body = fresh.feasibility.body;
}

const originalParagraphs: Record<string, string> = {
  "para-1": "这是一段用于低保真交互测试的合成文本，不是历史文献原文。研究者可以选中这句话，创建笔记，并在下一次打开时返回同一段落。",
  "para-2": "演示问题：当用户把资料加入项目后，是否能够在工作版与文件列表中找到同一份资料？这里描述的是产品测试任务，不是研究结论。",
  "para-3": "演示检查：记录一个观察时，应保留材料编号、版本和位置。此段文字由任务包编写，不能被引用为历史事实。",
  "para-12": "这是本篇演示长文的最后一段。前面的内容围绕观察、整理、摘录、笔记和对照构造了一次虚拟的研究准备过程，没有使用真实文献的结论，也不能作为历史事实引用。现在可以回到左侧目录，点击前面的段落，检查页面是否准确跳转；也可以在这一段选取一句话，写下对阅读体验的感受，再保存并返回原文。为了测试较长范围的选择，还可以同时选中上一段的结尾和本段的开头，比较笔记中的摘录是否与实际选择一致。完成这些操作以后，文章仍然留在原来的资料记录中，笔记则保存自己的观察和来源位置，方便下次继续阅读。"
};

function matchesOriginal(p: {id:string; text:string}, current: string) {
  switch (p.id) {
    case 'para-4': return p.text === current.replace('长文阅读时', '这里的一切场景都是为阅读测试编写的假设，不对应某件真实藏品。长文阅读时');
    case 'para-5': return p.text === current + '这段文字仍是虚构的研究练习，重点在于演示如何从可见信息形成待核查的问题。';
    case 'para-8': return p.text === current.replace('比如，你注意到', '比如，在这个虚构案例中，你注意到');
    default: return p.text === originalParagraphs[p.id];
  }
}

function updateCatalogue(data: AppData) {
  for (const item of data.resources) {
    const fresh = defaults.resources.find(r => r.id === item.id && r.versionId === item.versionId && r.catalogOrigin === item.catalogOrigin);
    if (!fresh) continue;
    if (item.catalogOrigin === 'center_preview') {
      if (item.description === '课程资料预览目录条目；本原型未附原件，不据此推断全文内容。') item.description = fresh.description;
      if (item.availabilityNote === '课程中有预览；本Codex任务包仅提供目录信息。') item.availabilityNote = fresh.availabilityNote;
      if (item.dateNote === '未详；不得从示例导入日期推断原始年代。' || item.dateNote === '题名含1975；本任务包未核查其出版日期。') item.dateNote = fresh.dateNote;
      if (item.provenance.note === '题名和类别来自课程预览；不附原件，不新增作者/年代/授权结论。') item.provenance.note = fresh.provenance.note;
    } else if (item.catalogOrigin === 'synthetic' && item.isDemo) {
      updateTitle(item, defaults.resources);
      item.subjects = item.subjects.filter(label => label !== '演示');
      if (item.description === '仅为低保真交互测试制作，不是史料、论文或机构真实服务。') item.description = fresh.description;
      if (item.availabilityNote === '可操作的合成演示内容。' || item.availabilityNote === '此记录用于权限或隐私状态演示。') item.availabilityNote = fresh.availabilityNote;
      if (item.dateNote === '合成测试材料，无历史年代。') item.dateNote = fresh.dateNote;
      if (item.provenance.sourceLabel === '本任务包合成测试内容') item.provenance.sourceLabel = fresh.provenance.sourceLabel;
      if (item.provenance.note === '与真实馆藏全文隔离；不得作为历史证据。') item.provenance.note = fresh.provenance.note;
    }
  }
  // Built-in reading materials are read-only. Preserve entire paragraphs when
  // updating them would invalidate a user's selection, including across paragraphs.
  for (const content of data.contents) {
    const current = defaults.contents.find(c => c.id === content.id && c.versionId === content.versionId && c.resourceId === content.resourceId);
    if (!current || current.kind !== content.kind) continue;
    if (content.kind === 'text' && current.kind === 'text') {
      if (content.warning !== '合成文本，仅测试阅读、摘录和原文定位。') continue;
      const updated = content.paragraphs.map(p => {
        const fresh = current.paragraphs.find(row => row.id === p.id);
        return fresh && matchesOriginal(p, fresh.text) ? fresh : p;
      });
      for (const anchor of data.anchors) {
        if (anchor.kind !== 'text' || anchor.resourceId !== content.resourceId || anchor.resourceVersionId !== content.versionId) continue;
        if (resolveTextAnchor(updated, anchor)) continue;
        for (const slice of resolveTextAnchor(content.paragraphs, anchor) ?? []) {
          const i = content.paragraphs.findIndex(p => p.id === slice.paragraphId);
          updated[i] = content.paragraphs[i];
        }
      }
      content.paragraphs = structuredClone(updated);
      content.warning = current.warning;
    } else if (content.kind === 'image' && current.kind === 'image' && content.label === '合成版面测试图｜不是史料原图') {
      content.label = current.label;
      content.warning = current.warning;
      for (const shape of content.shapes) if (current.shapes.some(s => '模拟' + s.label === shape.label)) shape.label = shape.label.slice(2);
    } else if (content.kind === 'video_timeline' && current.kind === 'video_timeline' && content.warning === '模拟时间轴，不是实际视频播放。可选择起止时间以测试锚点。') {
      content.warning = current.warning;
      for (const s of content.segments) s.text = s.text.replace(/^合成片段[^：]*：/, '');
    }
  }
}

const previousImportTexts = new Set([
  '合成演示导入材料。此句只用于验证本地导入和来源定位，不是历史史料。',
  '合成演示导入文件。\n用于验证本地保存、校对、来源锚点和重复处理，不是历史史料。',
]);
const importText = '请核对题名、作者和资料日期，确认无误后再入库。';

export function upgradeReleaseCopy(data: AppData): AppData {
  if ((data.releaseCopyVersion ?? 0) >= seed.releaseCopyVersion) return data;
  const next = structuredClone(data);
  next.releaseCopyVersion = seed.releaseCopyVersion;
  updateCatalogue(next);
  for (const project of next.projects) {
    updateTitle(project, defaults.projects);
    if (project.id === 'project-demo-01' && project.question === oldQuestion) project.question = defaults.projects[0].question;
    if (project.id === 'project-archived' && project.question === '测试归档项目的只读界面。') project.question = '';
  }
  for (const note of next.notes) {
    updateTitle(note, defaults.notes);
    if (note.id === 'note-demo-01' && note.title === '尚待核查的研究想法（演示）') note.title = '尚待核查的研究想法';
    const initial = note.revisions.find(r => r.revision === 1);
    if (initial) updateBody(note.id, initial);
  }
  for (const folder of next.collections) {
    updateTitle(folder, defaults.collections);
    if (folder.id === 'collection-demo-01' && folder.description === '用于测试收藏夹快照引用。') folder.description = defaults.collections[0].description;
    if (folder.id === 'collection-empty' && folder.description === '空状态演示。') folder.description = '';
  }
  for (const member of next.projectMembers) {
    if (member.projectId === 'project-demo-01' && defaults.projectMembers.some(m => m.id === member.id) && member.reason === '演示项目引用，不构成选材结论。') member.reason = '';
  }
  next.researchPlans.forEach(updatePlan);
  const idea = next.ideas.find(i => i.id === 'idea-demo-01');
  if (idea?.body === '演示问题：当前目录信息不能替代原件研读。') idea.body = defaults.ideas[0].body;
  const link = next.relations.find(r => r.id === 'relation-demo-01');
  if (link?.rationale === '用两个合成对象演示跨媒体比较，不代表历史关联。') link.rationale = defaults.relations[0].rationale;
  const candidate = next.aiCandidates.find(c => c.id === 'ai-demo-01');
  if (candidate?.scopeLabel === '当前合成测试材料，不包括真实馆藏全文') candidate.scopeLabel = defaults.aiCandidates[0].scopeLabel;
  if (candidate?.body === '模拟AI：测试文本说明可以创建笔记并返回同一段落。可将其保存为一条交互测试笔记；此回答不是学术分析。') candidate.body = defaults.aiCandidates[0].body;
  const query = next.savedQueries.find(q => q.id === 'query-demo-01');
  if (query && query.q === '保温瓶' && query.mode === 'standard' && !('name' in query) && query.rules.length === 2) {
    const [include,exclude] = query.rules;
    if (include.field === 'title' && include.operator === 'AND' && include.value === query.q && exclude.field === 'title' && exclude.operator === 'NOT' && exclude.value === '合成') exclude.value = defaults.savedQueries[0].rules[1].value;
  }
  for (const topic of next.topics) {
    const fresh = defaults.topics.find(t => t.id === topic.id);
    if (!fresh || !topic.isDemoCuration) continue;
    if (topic.title === fresh.title + '（演示专题）' || topic.title === fresh.title + '（状态演示）') topic.title = fresh.title;
    if (topic.intro === '演示策划材料，不是已经完成考证的学术专题；原始目录与合成示例分别标识。' || topic.intro === '仅提供目录线索；没有据此编造史料联系。') topic.intro = fresh.intro;
  }
  for (const job of next.importJobs) {
    if (!job.recognitionIsMock && job.id !== 'review-import-unsupported') continue;
    if (job.fileName === '演示不支持.pdf') job.fileName = '未支持格式.pdf';
    if (job.fileName === '演示导入材料.txt' || job.fileName === '合成演示导入.txt') job.fileName = '导入练习.txt';
    if (job.error === '本地原型没有 PDF 解析能力，请转换为 TXT，或手工记录元数据。') job.error = '暂不支持导入 PDF，请转换为 TXT 后重试。';
    const resource = next.resources.find(item => item.id === job.resourceId && item.isDemo && item.catalogOrigin === 'user_upload');
    if (!resource) continue;
    if (resource.title === '演示导入材料' || resource.title === '合成演示导入材料') resource.title = '导入练习';
    if (resource.provenance.sourceLabel === '任务评审合成材料') resource.provenance.sourceLabel = '练习材料';
    const content = next.contents.find(c => c.id === resource.contentId && c.resourceId === resource.id);
    if (content?.kind === 'text' && previousImportTexts.has(content.paragraphs.map(p => p.text).join('\n'))
      && !next.anchors.some(a => a.resourceId === resource.id)) {
      content.paragraphs = [{id:content.paragraphs[0].id, text:importText}];
    }
  }
  return next;
}

// Drafts live separately in session storage. Never replace the whole draft
// with saved data, since a title or one section may have unsaved edits.
export function readReleaseDraft<T>(key: string, raw: string): T {
  const value = JSON.parse(raw);
  if (key.startsWith('import-metadata-') && value) {
    for (const meta of Object.values(value) as {title:string; source:string; text?:string; digest?:string}[]) {
      if (!meta?.text || !previousImportTexts.has(meta.text)) continue;
      if (meta.digest !== 'synthetic-review' && meta.title !== '演示导入材料') continue;
      meta.text = importText;
      if (meta.title === '合成演示导入材料' || meta.title === '演示导入材料') meta.title = '导入练习';
      if (meta.source === '任务评审合成材料') meta.source = '练习材料';
    }
  }
  for (const note of defaults.notes) {
    if (!key.startsWith('note-' + note.id + '-') || !value) continue;
    if (value.title === oldTitles[note.id]) value.title = note.title;
    updateBody(note.id, value);
  }
  if (key.startsWith('plan-project-demo-01-') && value?.sections) updatePlan(value);
  for (const project of defaults.projects) {
    if (key.startsWith('plan-title-' + project.id + '-') && value === oldTitles[project.id]) return project.title as T;
  }
  return value;
}
