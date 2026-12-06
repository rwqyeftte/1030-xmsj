"""Build the local catalog and its searchable PDF-page transcriptions. Requires pypdfium2.
Use --ocr on macOS for pages without an embedded text layer.
"""
import argparse
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
import re
import subprocess
import tempfile
import unicodedata

import pypdfium2 as pdf

PROJECT = Path(__file__).resolve().parents[1]
SOURCE_TYPES = {'.pdf', '.caj'}


def digest(data):
    return hashlib.sha256(data).hexdigest()


def cover_for(source, destination):
    """Render the physical first page, retaining the page margins and aspect ratio."""
    with pdf.PdfDocument(source) as doc:
        page = doc[0]
        bitmap = page.render(scale=640 / max(page.get_size()))
        try:
            with tempfile.NamedTemporaryFile(dir=destination.parent, delete=False) as output:
                bitmap.to_pil().convert('RGB').save(output, format='JPEG', quality=85, optimize=True)
        finally:
            bitmap.close()
            page.close()
    path = Path(output.name)
    version = digest(path.read_bytes())
    path.replace(destination)
    return version


def save_json(path, value, compact=False):
    with tempfile.NamedTemporaryFile(mode='w', dir=path.parent, encoding='utf-8', delete=False) as out:
        json.dump(value, out, ensure_ascii=False, indent=None if compact else 2,
                  separators=(',', ':') if compact else None)
        out.write('\n')
    Path(out.name).replace(path)


def clean(text):
    text = unicodedata.normalize('NFC', text).replace('\x00', '').replace('\r\n', '\n').replace('\r', '\n')
    lines = [re.sub(r'[^\S\n]+', ' ', line).strip() for line in text.split('\n')]
    return ''.join(c for c in '\n'.join(lines) if c in '\n ' or unicodedata.category(c) != 'Cc').strip()


HAN = r'\u3400-\u9fff\uf900-\ufaff'
HAN_GAP = re.compile(r'(?<=[' + HAN + r']) (?=[' + HAN + r'])')
HAN_END = re.compile(r'[' + HAN + r']$')
HAN_START = re.compile(r'^[' + HAN + r']')
SEARCH_WIDTHS = {i: chr(i - 0xfee0) for a, b in (('０', '９'), ('Ａ', 'Ｚ'), ('ａ', 'ｚ'))
                 for i in range(ord(a), ord(b) + 1)}
SEARCH_WIDTHS[0x3000] = ' '


def line_text(text):
    # Remove single typographic spaces inside Chinese words. Keep larger gaps
    # and original punctuation separating independent labels or columns.
    return clean(HAN_GAP.sub('', text.translate(SEARCH_WIDTHS)))


def searchable_page(textpage, text):
    raw = textpage.get_text_range()
    if not raw or len(raw) != textpage.count_chars():
        return '\n'.join(line_text(line) for line in text.splitlines())
    result = []
    previous = None
    for match in re.finditer(r'[^\r\n]+', raw):
        line = match.group()
        words = line_text(line)
        if not words:
            previous = None
            continue
        first = match.start() + len(line) - len(line.lstrip())
        last = match.end() - (len(line) - len(line.rstrip())) - 1
        left, bottom, _, top = textpage.get_charbox(first)
        _, _, right, _ = textpage.get_charbox(last)
        height = top - bottom
        # Only join Chinese continuations down the same aligned column.
        # A new column re-starts higher on the page or changes its left edge.
        joined = False
        if previous and HAN_END.search(result[-1]) and HAN_START.search(words):
            old_left, old_bottom, old_right, old_height = previous
            size = max(old_height, height)
            joined = (size > 0 and abs(left - old_left) <= size * .85
                      and size * .55 < old_bottom - bottom <= size * 3
                      and old_right - old_left > size * 7)
        if joined:
            result[-1] += words
        else:
            result.append(words)
        previous = (left, bottom, right, height)
    return '\n'.join(result)


def caj_pdf(data):
    """Reassemble the local CAJ variant that stores ordinary generation-0 PDF objects."""
    if data[:4] != b'CAJ\x00':
        raise ValueError('Unsupported CAJ format')
    expected = int.from_bytes(data[16:20], 'little')
    first = re.search(rb'\d+ 0 obj\b', data)
    if not first:
        raise ValueError('Embedded PDF objects missing')
    raw = data[first.start():]
    markers = list(re.finditer(rb'(?m)(?<![^\r\n])(\d+)\s+0\s+obj\b', raw))
    objects = {}
    # Page groups appear in reading order in the container. Each stored group
    # keeps its own PDF /Kids array, including its original internal order.
    groups = defaultdict(list)
    counts = {}
    for i, marker in enumerate(markers):
        num = int(marker[1])
        end = markers[i + 1].start() if i + 1 < len(markers) else len(raw)
        block = raw[marker.start():end].rstrip()
        if num in objects or not block.endswith(b'endobj'):
            raise ValueError('Unexpected PDF object boundaries')
        objects[num] = block
        header = block.split(b'stream', 1)[0]
        kind = re.search(rb'/Type\s*/(Pages?)\b', header)
        parent = re.search(rb'/Parent\s+(\d+)\s+0\s+R', header)
        if kind and parent:
            groups[int(parent[1])].append(num)
            count = re.search(rb'/Count\s+(\d+)', header)
            counts[num] = int(count[1]) if kind[1] == b'Pages' and count else 1
    missing = [num for num in groups if num not in objects]
    if not missing:
        raise ValueError('Expected an omitted page-tree root')
    next_id = max(*objects, *missing) + 1
    root = missing[0] if len(missing) == 1 else next_id

    def add(num, content):
        objects[num] = f'{num} 0 obj\n{content}\nendobj'.encode()

    def add_pages(num, children, parent=None):
        count = sum(counts[child] for child in children)
        counts[num] = count
        refs = ' '.join(f'{child} 0 R' for child in children)
        back = f' /Parent {parent} 0 R' if parent is not None else ''
        add(num, f'<< /Type /Pages /Count {count} /Kids [{refs}]{back} >>')

    for num in missing:
        add_pages(num, groups[num], root if num != root else None)
    if root not in missing:
        add_pages(root, missing)
    if counts[root] != expected:
        raise ValueError(f'Page tree has {counts[root]} pages, header specifies {expected}')
    catalog = max(objects) + 1
    add(catalog, f'<< /Type /Catalog /Pages {root} 0 R >>')
    result = bytearray(b'%PDF-1.5\n%\xe2\xe3\xcf\xd3\n')
    offsets = {}
    for num, block in objects.items():
        offsets[num] = len(result)
        result.extend(block + b'\n')
    xref = len(result)
    result.extend(f'xref\n0 {catalog+1}\n'.encode())
    for num in range(catalog + 1):
        result.extend((f'{offsets[num]:010d} 00000 n \n'.encode() if num in offsets else b'0000000000 65535 f \n'))
    result.extend(f'trailer\n<< /Size {catalog+1} /Root {catalog} 0 R >>\nstartxref\n{xref}\n%%EOF\n'.encode())
    return bytes(result)


def page_texts(path, paper_id):
    # This journal spread interleaves three columns in its text layer. The upper
    # half of its second PDF page belongs to another article. Read the visible
    # regions of the requested work in order, using PDF coordinates.
    alashan_regions = [
        [(90, 710, 540, 802), (30, 52, 198, 657), (198, 52, 370, 657), (370, 52, 538, 657)],
        [(30, 52, 198, 456), (198, 52, 377, 456), (377, 52, 541, 456)],
    ]
    result = []
    with pdf.PdfDocument(path) as doc:
        for index, page in enumerate(doc):
            textpage = page.get_textpage()
            if paper_id == 'LP-433f25ba7977':
                regions = alashan_regions[index]
                text = clean('\n'.join(textpage.get_text_bounded(*bounds) for bounds in regions))
                searchable = '\n'.join(line_text(line) for line in text.splitlines())
            else:
                text = clean(textpage.get_text_bounded())
                searchable = searchable_page(textpage, text) if text else ''
            textpage.close()
            page.close()
            result.append({'page': index + 1, 'text': text, 'searchText': searchable,
                           'method': 'text' if text else 'unavailable'})
    return result


def previous_ocr(catalog_path, index_path):
    if not catalog_path.exists() or not index_path.exists():
        return {}
    previous = json.loads(index_path.read_text(encoding='utf-8'))
    recognized = {}
    for paper in json.loads(catalog_path.read_text(encoding='utf-8')):
        entry = previous.get(paper['id'])
        if entry and entry['version'] == paper['version'] and len(entry['pages']) == paper['pageCount']:
            recognized[paper['version']] = {n: entry['pages'][n-1] for n in paper.get('ocrPages', [])
                                             if 1 <= n <= paper['pageCount'] and entry['pages'][n-1]}
    return recognized


def recognize_scan(doc_path, pages, paper_id, work, ocr, previous):
    # Some illustrated pages have a native folio but no other selectable text.
    selected = [p['page'] for p in pages if not p['text'] or re.fullmatch(r'[\s\d–—-]+', p['text'])]
    helper = work / 'ocr'
    images = work / 'images'
    images.mkdir(exist_ok=True)
    missing = [n for n in selected if n not in previous and not (images / f'{paper_id}_{n:04}.png.txt').is_file()]
    if ocr and missing:
        if not helper.exists():
            subprocess.run(['swiftc', '-module-cache-path', str(work / 'swift-cache'), '-o', str(helper),
                            str(PROJECT / 'scripts/local-paper-ocr.swift')], check=True)
        def recognize(batch):
            subprocess.run([str(helper), *map(str, batch)], check=True)
        jobs = []
        # PDFium operations stay in one thread. Vision workers run in separate processes.
        with pdf.PdfDocument(doc_path) as doc, ThreadPoolExecutor(max_workers=4) as workers:
            batch = []
            for number in missing:
                image = images / f'{paper_id}_{number:04}.png'
                if not image.is_file():
                    page = doc[number - 1]
                    bitmap = page.render(scale=min(2.4, 2350 / max(page.get_size())))
                    bitmap.to_pil().save(image)
                    bitmap.close()
                    page.close()
                batch.append(image)
                if len(batch) == 6:
                    jobs.append(workers.submit(recognize, batch))
                    batch = []
            if batch:
                jobs.append(workers.submit(recognize, batch))
            for job in jobs:
                job.result()
    for number in selected:
        result = images / f'{paper_id}_{number:04}.png.txt'
        text = clean(result.read_text(encoding='utf-8')) if result.is_file() else previous.get(number, '')
        if text and len(text) > len(pages[number - 1]['text']):
            pages[number - 1].update(text=text, method='ocr',
                                     searchText='\n'.join(line_text(line) for line in text.splitlines()))


def catalog_entry(source, relative, version, n):
    stem = re.sub(r'^0[1-9](?=[\u4e00-\u9fff])', '', source.stem).strip('_')
    title, sep, author = stem.rpartition('_')
    if not sep or author.isnumeric() or len(author) > 10 or '中文译文' in stem or not author:
        title, author = stem, ''
    title = re.sub(r'_\d{6,}$', '', title).strip('《》').replace('__', '：').replace('_', ' ')
    kind = 'chapter' if '艺术的社会组织' in stem else 'book' if n > 200 else 'paper'
    return {'id': 'LP-' + version[:12], 'title': title, 'authors': [author] if author else [],
            'documentType': kind, 'filename': relative, 'aliases': [], 'pageCount': n, 'version': version}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=PROJECT.parent / '论文')
    parser.add_argument('--work', type=Path, required=True, help='Local temporary page extracts and OCR images')
    parser.add_argument('--catalog', type=Path, default=PROJECT / 'contracts/local-paper-catalog.json')
    parser.add_argument('--search-index', type=Path, default=PROJECT / 'contracts/local-paper-pages.json')
    parser.add_argument('--ocr', action='store_true')
    args = parser.parse_args()
    if not args.source.is_dir():
        parser.error(f'Source directory missing: {args.source}')
    pages_dir = args.work / 'pages'
    pages_dir.mkdir(parents=True, exist_ok=True)
    cache = PROJECT / '.local-paper-cache'
    cache.mkdir(exist_ok=True)
    overrides = json.loads((PROJECT / 'scripts/local-paper-metadata.json').read_text(encoding='utf-8'))
    # A matching text layer alone is insufficient for illustrated literature.
    # The three recorded alternate versions have been compared page by page:
    # their only raster differences are in the publisher's footer watermark.
    verified_aliases = {version: paper_id for paper_id, meta in overrides.items()
                        for version in meta.get('duplicateVersions', [])}
    records = []
    search_index = {}
    previous = previous_ocr(args.catalog, args.search_index)
    seen = {}
    sources = sorted((p for p in args.source.rglob('*') if p.is_file() and p.suffix.lower() in SOURCE_TYPES),
                     key=lambda p: (len(p.relative_to(args.source).parts), len(p.name), str(p)))
    if not sources:
        parser.error('No local PDF or CAJ sources found')
    for source in sources:
        data = source.read_bytes()
        version = digest(data)
        paper_id = 'LP-' + version[:12]
        path = source
        cache_info = {}
        if source.suffix.lower() == '.caj':
            path = cache / f'{paper_id}.pdf'
            derived = caj_pdf(data)
            with tempfile.NamedTemporaryFile(dir=cache, delete=False) as out:
                out.write(derived)
            Path(out.name).replace(path)
            cache_info = {'pdfCache': path.name, 'pdfVersion': digest(derived)}
        pages = page_texts(path, paper_id)
        # Include page boundaries in the fingerprint so evidence locations stay valid.
        compact = '|'.join(re.sub(r'\s', '', p['text']) for p in pages)
        key = (verified_aliases.get(version, paper_id), digest(compact.encode()))
        relative = source.relative_to(args.source).as_posix()
        if key in seen:
            seen[key]['aliases'].append(relative)
            continue
        recognize_scan(path, pages, paper_id, args.work, args.ocr, previous.get(version, {}))
        record = catalog_entry(source, relative, version, len(pages))
        record.update(overrides.get(paper_id, {}))
        record.update(cache_info)
        record['textPageCount'] = sum(p['method'] == 'text' for p in pages)
        record['ocrPages'] = [p['page'] for p in pages if p['method'] == 'ocr']
        record['coverVersion'] = cover_for(path, cache / (paper_id + '-cover.jpg'))
        records.append(record)
        search_index[paper_id] = {'version': record['version'], 'pages': [p['searchText'] for p in pages]}
        seen[key] = record
        save_json(pages_dir / f'{paper_id}.json', pages)
    save_json(args.work / 'index.json', records)
    if args.catalog.resolve() != (args.work / 'index.json').resolve():
        save_json(args.catalog, records)
    save_json(args.search_index, search_index, compact=True)
    print(f'{len(sources)} files, {len(records)} documents, {sum(r["pageCount"] for r in records)} unique pages')


if __name__ == '__main__':
    main()
