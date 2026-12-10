"""Prepare the album's portable reading PDFs. Requires pypdf and Pillow.

Keep the original PDF page content, fonts, text positions and optional-content
settings. Re-encode the large photographs for web viewing. The originals
remain separate and the catalog IDs continue to identify the original bytes.
"""
import hashlib
import io
import json
import shutil
from pathlib import Path

from PIL import Image
from pypdf import PdfReader, PdfWriter
from pypdf.generic import ArrayObject, NameObject, NumberObject

ROOT = Path(__file__).resolve().parents[1]
ORIGINALS = ROOT.parent / '匠韵炫彩'
DEST = ROOT / 'catalog-assets/craft-reading'


def digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def optimize_images(resources, visited):
    objects = resources.get('/XObject')
    if objects is None:
        return
    for ref in objects.get_object().values():
        obj = ref.get_object()
        if ref.idnum in visited:
            continue
        visited.add(ref.idnum)
        if obj.get('/Subtype') == '/Form':
            optimize_images(obj.get('/Resources', {}), visited)
            continue
        color_space = obj.get('/ColorSpace')
        if (obj.get('/Subtype') != '/Image' or color_space not in ('/DeviceRGB', '/DeviceCMYK') or
                obj.get('/BitsPerComponent') != 8 or obj.get('/Filter') != '/FlateDecode' or
                '/Decode' in obj or '/Mask' in obj):
            continue
        mode = 'CMYK' if color_space == '/DeviceCMYK' else 'RGB'
        image = Image.frombytes(mode, (obj['/Width'], obj['/Height']), obj.get_data())
        image.thumbnail((1600, 1600), Image.Resampling.LANCZOS)
        data = io.BytesIO()
        image.save(data, 'JPEG', quality=80, optimize=True)
        # Changing the stream filter requires replacing the encoded payload.
        obj._data = data.getvalue()
        obj[NameObject('/Filter')] = NameObject('/DCTDecode')
        obj.pop('/DecodeParms', None)
        obj[NameObject('/Width')] = NumberObject(image.width)
        obj[NameObject('/Height')] = NumberObject(image.height)
        if mode == 'CMYK':
            # Pillow's Adobe CMYK JPEG stores inverted sample values.
            obj[NameObject('/Decode')] = ArrayObject([NumberObject(v) for v in [1, 0] * 4])


def write_reading(source, output):
    reader = PdfReader(source)
    visited = set()
    for page in reader.pages:
        original_page = page.indirect_reference.get_object()
        original_page.pop('/PieceInfo', None)  # Application editing data, outside the page content.
        original_page.pop('/Thumb', None)
        optimize_images(page['/Resources'], visited)
    writer = PdfWriter(clone_from=reader)
    writer.compress_identical_objects()
    writer.write(output)


def main():
    DEST.mkdir(parents=True, exist_ok=True)
    manifest = {}
    for item in json.loads((ROOT / 'contracts/craft-paper-catalog.json').read_text()):
        source = ORIGINALS / item['filename']
        if digest(source) != item['version']:
            raise ValueError(f'Original PDF changed: {source}')
        output = DEST / (item['id'] + '.pdf')
        write_reading(source, output)
        manifest[item['id']] = {'original': item['version'], 'reading': digest(output)}
        print(item['id'], output.stat().st_size, flush=True)
    for item in json.loads((ROOT / 'contracts/craft-image-catalog.json').read_text()):
        source = ORIGINALS / item['filename']
        if digest(source) != item['version']:
            raise ValueError(f'Original image changed: {source}')
        shutil.copyfile(source, DEST / (item['id'] + '.jpg'))
    (DEST / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')


if __name__ == '__main__':
    main()
