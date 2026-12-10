"""Index the 匠韵炫彩 album PDFs in place. Requires pypdfium2 and Pillow.

Editorial descriptions are keyed by the original file digest. They can be
searched as catalog descriptions but must never be quoted as page text.
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import runpy

import pypdfium2 as pdf

ROOT = Path(__file__).resolve().parents[1]
helpers = runpy.run_path(str(ROOT / 'scripts/index-local-papers.py'))
save_json = helpers['save_json']
cover_for = helpers['cover_for']
line_text = helpers['line_text']

COLLECTION = '匠韵炫彩'
EDITION = '匠韵渲彩'
SUBTITLE = '上海地毯研究所珍藏画集'


def paragraphs(raw):
    """In the two history spreads new paragraphs start with an indented line."""
    groups = []
    for line in raw.splitlines():
        if not line.strip():
            continue
        if not groups or line.startswith(' '):
            groups.append(line.strip())
        else:
            groups[-1] += line.strip()
    return '\n'.join(groups)


def profile_page(page, text_page):
    # The right-hand text column was written after the plates/captions in the
    # PDF content stream. Recover the visible column order from its page layout.
    width, height = page.get_size()

    def region(left, top, right, bottom):
        return text_page.get_text_bounded(
            left * width, (1 - bottom) * height, right * width, (1 - top) * height)

    return '\n'.join([
        '青龙篇', '张竹萍', '高级工艺美术师', '上海地毯研究所常务副所长',
        paragraphs(region(.265, .07, .47, .60)), paragraphs(region(.529, .07, .636, .60)),
        region(.115, .81, .463, .86), region(.60, .84, .946, .89),
    ])


def reviewed_text(page, text_page, number):
    raw = text_page.get_text_range().replace('\r\n', '\n')
    if number == 2:
        # The four vertical section labels and their captions are separate PDF
        # objects. Transcribe their pairings in the left-to-right printed order.
        raw = ('这里铭记着曾经的辉煌与荣耀\n这里铭刻着匠人的魂韵与智慧\n'
               '青龙篇︱研究所史料简介及所获荣誉\n白虎篇︱设计师出国考察及采风写生\n'
               '朱雀篇︱地毯图案设计作品集萃展示\n玄武篇︱研究所图案设计师相会重聚')
    elif number == 4:
        raw = paragraphs(raw.replace('龙篇青 【研究所发展概述】', '青龙篇\n 【研究所发展概述】'))
    elif number == 5:
        raw = profile_page(page, text_page)
    elif number == 7:
        raw = re.sub(r'\n +', '', raw)
    elif number == 12:
        raw = raw.replace('张爱\n娣', '张爱娣').replace('陕\n西', '陕西')
    elif number == 13:
        # The original draws 木 and 梁 as separate glyphs to compose 樑.
        raw = raw.replace('周国 、', '周国樑、').replace('\n木梁', '')
    elif 15 <= number <= 42:
        # This date appears in the PDF layer of unrelated designers' plates.
        # Only the printed time label is visible on each spread.
        raw = raw.replace('【1975年—1978年】\n', '').replace('“七二一“', '“七二一”')
        if number == 30:
            raw = raw.replace('周国\n', '周国樑\n').replace('\n木梁', '')
    elif number in (44, 47):
        age = '30' if number == 44 else '40'
        raw = re.sub(r'\s+' + age + r'\s*$', '', raw).replace('周年团聚', age + '周年团聚')

    raw = raw.replace('龙篇\n青', '青龙篇')
    return '\n'.join(line_text(line) for line in raw.splitlines() if line.strip())


def file_order(path):
    match = re.match(r'\d+', path.name)
    return int(match[0]) if match else 10**6


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=ROOT.parent / COLLECTION)
    args = parser.parse_args()
    sources = sorted((p for p in args.source.rglob('*') if p.is_file() and p.suffix.lower() == '.pdf'),
                     key=lambda p: (file_order(p), p.as_posix()))
    if not sources:
        parser.error(f'No PDF files found under {args.source}')
    notes = json.loads((ROOT / 'scripts/craft-plate-notes.json').read_text(encoding='utf-8'))
    cover_dir = ROOT / 'catalog-assets/craft-covers'
    cover_dir.mkdir(parents=True, exist_ok=True)
    catalog = []
    index = {}
    for source in sources:
        with source.open('rb') as original:
            version = hashlib.file_digest(original, 'sha256').hexdigest()
        paper_id = 'LP-' + version[:12]
        relative = source.relative_to(args.source).as_posix()
        if paper_id in index:
            next(row for row in catalog if row['id'] == paper_id)['aliases'].append(relative)
            continue
        number = file_order(source)
        meta = notes.get(paper_id)
        pages = []
        with pdf.PdfDocument(source) as doc:
            for page in doc:
                text_page = page.get_textpage()
                try:
                    # Source-specific corrections apply only to matching reviewed bytes.
                    if meta and len(doc) == 1:
                        text = reviewed_text(page, text_page, meta['order'])
                    else:
                        text = helpers['searchable_page'](text_page, helpers['clean'](text_page.get_text_bounded()))
                    pages.append(text)
                finally:
                    text_page.close()
                    page.close()

        section = meta['section'] if meta else ''
        cover_version = cover_for(source, cover_dir / (paper_id + '-cover.jpg'))
        catalog.append({
            'id': paper_id, 'title': meta['title'] if meta else source.stem, 'authors': [],
            'designers': meta.get('designers', []) if meta else [],
            'documentType': 'chapter', 'filename': relative, 'aliases': [],
            'pageCount': len(pages), 'version': version,
            'collection': COLLECTION, 'editionTitle': EDITION, 'editionSubtitle': SUBTITLE,
            'section': section, 'order': number, 'date': '2020',
            'subjects': [COLLECTION, EDITION, '上海地毯研究所', *([section] if section else []),
                         *(meta['subjects'] if meta else [])],
            'materialNote': meta['materialNote'] if meta else '',
            'textPageCount': sum(bool(p) for p in pages), 'ocrPages': [], 'coverVersion': cover_version,
        })
        index[paper_id] = {'version': version, 'pages': pages}

    save_json(ROOT / 'contracts/craft-paper-catalog.json', catalog)
    save_json(ROOT / 'contracts/craft-paper-pages.json', index, compact=True)
    print(f'{len(sources)} PDFs, {len(catalog)} distinct items, {sum(len(e["pages"]) for e in index.values())} pages')


if __name__ == '__main__':
    main()
