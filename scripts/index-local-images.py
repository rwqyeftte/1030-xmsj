#!/usr/bin/env python3
"""Index local originals, refresh thumbnails, and retain reviewed metadata by source digest."""
import argparse
import hashlib
import json
from pathlib import Path
from tempfile import NamedTemporaryFile
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]


def build(image_root, catalog_file, thumb_root):
    existing = json.loads(catalog_file.read_text()) if catalog_file.exists() else []
    previous = {record['version']: record for record in existing}
    grouped = {}
    for path in sorted(image_root.rglob('*')):
        if not path.is_file() or path.suffix.lower() not in {'.jpg', '.jpeg', '.png', '.webp'}:
            continue
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        grouped.setdefault(digest, []).append(path.relative_to(image_root).as_posix())
    thumb_root.mkdir(parents=True, exist_ok=True)
    records = []
    for digest, filenames in grouped.items():
        old = previous.get(digest, {})
        filename = old.get('filename') if old.get('filename') in filenames else filenames[0]
        image_id = 'LI-' + digest[:12]
        with Image.open(image_root / filename) as original:
            mime = Image.MIME[original.format]
            image = ImageOps.exif_transpose(original)
            width, height = image.size
            image.thumbnail((480, 520), Image.Resampling.LANCZOS)
            thumb = thumb_root / (image_id + '.jpg')
            image.convert('RGB').save(thumb, quality=84, optimize=True)
        records.append(dict(
            id=image_id, version=digest, filename=filename, aliases=[n for n in filenames if n != filename],
            mime=mime, width=width, height=height, thumbVersion=hashlib.sha256(thumb.read_bytes()).hexdigest(),
            title=old.get('title', Path(filename).stem), description=old.get('description', ''),
            subjects=old.get('subjects', []), authors=old.get('authors', []), date=old.get('date'),
            caption=old.get('caption', ''),
        ))
    if len({item['id'] for item in records}) != len(records):
        raise ValueError('Local image ID collision')
    # The catalog also contains reviewed captions. Replace it only after a complete write.
    with NamedTemporaryFile(mode='w', encoding='utf-8', dir=catalog_file.parent, delete=False) as output:
        json.dump(records, output, ensure_ascii=False, indent=2)
        output.write('\n')
    Path(output.name).replace(catalog_file)
    print(f'{sum(map(len, grouped.values()))} image files, {len(records)} distinct originals.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--image-dir', type=Path, default=ROOT.parent / '图片')
    parser.add_argument('--catalog', type=Path, default=ROOT / 'contracts/local-image-catalog.json')
    parser.add_argument('--thumbs', type=Path, default=ROOT / '.local-image-cache')
    args = parser.parse_args()
    if not args.image_dir.is_dir():
        parser.error(f'Image folder missing: {args.image_dir}')
    build(args.image_dir, args.catalog, args.thumbs)
