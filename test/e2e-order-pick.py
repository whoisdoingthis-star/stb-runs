# Browser test of using another driver's order (decision 0113), demo mode (empty config.js), phone-sized screen.
#   python3 -m http.server 8765 &   then   python3 test/e2e-order-pick.py [screenshot folder]
import sys, json, datetime, zoneinfo
from playwright.sync_api import sync_playwright
fails = []
def check(name, ok, detail=''):
    print(('✓' if ok else '✗'), name, detail)
    if not ok: fails.append(name)
shots = sys.argv[1] if len(sys.argv) > 1 else None
today = datetime.datetime.now(zoneinfo.ZoneInfo('Pacific/Auckland')).date()
def key(n): return f'HOWICK|COOK STREET|{n}'
def line(run, n, seq):
    return {'run_id': run, 'line_key': key(n), 'address_key': key(n), 'seq': seq, 'block': seq, 'street': 'COOK STREET', 'number': str(n), 'side': None, 'note': None, 'flags': [], 'sources': [],
            'parts': [{'pub': 'NZH', 'qty': 1, 'lines': 1}], 'pub': 'NZH', 'qty': 1}
def run(rid, day, lines):
    return {'id': rid, 'route': 'HOWICK06', 'delivery_date': str(day), 'weekday_name': None, 'summary': {'byPub': {'NZH': len(lines)}, 'lines': len(lines), 'copies': len(lines), 'dockets': 0},
            'checks': [], 'warnings': [], 'key_report': None, 'source': 'upload', 'created_at': '2026-12-16T00:00:00Z', 'updated_at': '2026-12-16T00:00:00Z', 'last_changes': None}
sheet = [1, 3, 5, 7]; mine = [3, 1, 5, 7]; lisa = [7, 5, 3, 1]
la = [line('a', n, i) for i, n in enumerate(sheet)]; lb = [line('b', n, i) for i, n in enumerate(sheet)]
runs = [run('a', today, la), run('b', today + datetime.timedelta(days=1), lb)]
own = {'keys': [key(n) for n in mine], 'by': 'Me', 'at': '2026-12-20T00:00:00Z', 'mine': True}
seed = {'stb.demo.runs': runs, 'stb.run.a': {'run': runs[0], 'lines': la}, 'stb.run.b': {'run': runs[1], 'lines': lb}, 'stb.seq.HOWICK06': own,
        'stb.otherorders.HOWICK06': [{'id': 'u-lisa', 'by': 'Lisa', 'keys': [key(n) for n in lisa], 'at': '2026-12-28T00:00:00Z'}], 'stb-stan': 'off', 'stb.hint.move': '1', 'stb-da-offered-HOWICK06': '1'}
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(**p.devices['Pixel 7']); page = ctx.new_page()
    errors = []; page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto('http://localhost:8765/')
    page.evaluate("(s) => { localStorage.clear(); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); }", seed)
    def open_run(r):
        page.goto('http://localhost:8765/#/'); page.goto(f'http://localhost:8765/#/r/{r}'); page.reload()
        page.wait_for_selector('.splash', state='detached', timeout=8000); page.wait_for_selector('.tile', timeout=8000); page.wait_for_timeout(500)
        for _ in range(4):
            if page.locator('.sheet-backdrop').count(): page.keyboard.press('Escape'); page.wait_for_timeout(300)
    order = lambda: [int(k.split('|')[-1]) for k in page.eval_on_selector_all('.tile', 'ts => ts.map(t => t.dataset.addr)')]
    pressed = lambda: page.inner_text('.order-seg button[aria-pressed=true]')
    def pick(keep=False):
        page.click('.order-seg [data-v=other]'); page.wait_for_selector('.sheet')
        if keep: page.click('.sheet >> text=Until I change it')
        if shots: page.screenshot(path=f'{shots}/sheet.png')
        page.click('.sheet >> text=Lisa’s order'); page.wait_for_timeout(400)
    open_run('a')
    check('starts in my own order', order() == mine and 'My order' in pressed(), (order(), pressed()))
    check('the whole order switch fits on the phone', page.evaluate("(() => { const e = document.querySelector('.order-seg'); return e.scrollWidth <= e.clientWidth; })()"))
    if shots: page.screenshot(path=f'{shots}/before.png')
    pick()
    check('the run is in Lisa’s order', order() == lisa and 'Lisa’s order' in pressed(), (order(), pressed()))
    if shots: page.screenshot(path=f'{shots}/after.png')
    fits = page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    check('nothing runs off the side', fits)
    bx = page.locator('.tile').nth(0).bounding_box(); to = page.locator('.tile').nth(3).bounding_box()
    page.mouse.move(bx['x'] + 20, bx['y'] + 20); page.mouse.down(); page.wait_for_timeout(600); page.mouse.move(to['x'] + 20, to['y'] + 20, steps=5); page.mouse.up(); page.wait_for_timeout(300)
    check('tiles stay put on her order, and mine is untouched', order() == lisa and json.loads(page.evaluate("localStorage.getItem('stb.seq.HOWICK06')")) == own)
    page.wait_for_timeout(400); page.locator('.tile').nth(0).click(); page.wait_for_timeout(300)
    check('ticking works, and the next stop follows her order', page.locator('.tile.done').count() == 1 and page.locator('.tile.next').get_attribute('data-addr') == key(5))
    open_run('a')
    check('still her order when the run is opened again', order() == lisa, order())
    open_run('b')
    check('the next run is back in my own order', order() == mine, order())
    pick(keep=True); open_run('a'); page.click('.order-seg [data-v=mine]'); page.wait_for_timeout(300)
    check('My order goes back', order() == mine and 'My order' in pressed(), order())
    open_run('b'); pick(keep=True)
    page.evaluate("() => { const p = Object.keys(localStorage).find((k) => k.startsWith('stb.orderpicks')); const v = JSON.parse(localStorage.getItem(p)); v.runs = {}; localStorage.setItem(p, JSON.stringify(v)); }")
    open_run('a')
    check('kept: another run on the route opens in her order', order() == lisa, order())
    page.click('.order-seg [data-v=sheet]'); page.wait_for_timeout(300)
    check('Sheet order works from there', order() == sheet and 'Sheet order' in pressed(), order())
    # The same with the slim header on (lesson L-024: only Mike had it, and his runs would not open).
    page.evaluate("localStorage.setItem('stb-slim-header', 'on')")
    try:
        open_run('b'); page.click('.rh-slim'); page.wait_for_timeout(300); pick()
        check('slim header: the run opens, and her order can be picked', order() == lisa and 'Lisa’s order' in page.inner_text('.rh-slim'), page.inner_text('.rh-slim'))
    except Exception as e: check('slim header: the run opens, and her order can be picked', False, str(e)[:120])
    check('no page errors', not errors, errors)
sys.exit(1 if fails else 0)
