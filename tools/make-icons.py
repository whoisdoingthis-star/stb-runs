# Makes the home-screen icons from Stan's official app icon (decision 0084; before that, 0033 drew them from js/stan.js).
#   python3 tools/make-icons.py
# The source is assets/stan/icons/app-512.png from the Fellowship asset suite: Stan on yellow. He sits well inside
# the maskable safe zone (the middle 80%), so the same picture serves round and squircle crops.
from PIL import Image
src = Image.open('assets/stan/icons/app-512.png').convert('RGB')
for name, size in [('icon-512.png', 512), ('icon-512-maskable.png', 512), ('icon-192.png', 192), ('icon-180.png', 180)]:
    (src if size == 512 else src.resize((size, size), Image.LANCZOS)).save(f'icons/{name}', optimize=True)
    print('made', name)
