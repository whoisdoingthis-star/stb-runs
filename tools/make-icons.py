# Makes the home-screen icons from Stan's app icon.
#   python3 tools/make-icons.py
# Since 16 Dec 2026 (decision 0103) the source is Codex's icon, assets/stan/codex/stan-icon-1024.png: Stan's head and
# map-pin antenna on a navy tile with a yellow ring (before that, 0084: assets/stan/icons/app-512.png, Stan on yellow).
# The tile has see-through rounded corners, so every icon is laid on the same navy: phones crop their own shape.
# The maskable one shrinks the tile to 80% so round and squircle crops keep the whole ring.
from PIL import Image
NAVY = (11, 27, 58, 255)
src = Image.open('assets/stan/codex/stan-icon-1024.png').convert('RGBA')
def on_navy(size, scale=1.0):
    out = Image.new('RGBA', (size, size), NAVY)
    s = round(size * scale)
    out.alpha_composite(src.resize((s, s), Image.LANCZOS), ((size - s) // 2, (size - s) // 2))
    return out.convert('RGB')
for name, size, scale in [('icon-512.png', 512, 1.0), ('icon-512-maskable.png', 512, 0.8), ('icon-192.png', 192, 1.0), ('icon-180.png', 180, 1.0)]:
    on_navy(size, scale).save(f'icons/{name}', optimize=True)
    print('made', name)
