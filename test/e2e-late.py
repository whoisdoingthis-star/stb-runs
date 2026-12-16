# Browser test of late magazines (decision 0104), demo mode (empty config.js), phone-sized screen.
# No sheet needed: two runs for today and one for tomorrow are put on the phone directly.
#   python3 -m http.server 8765 &   then   python3 test/e2e-late.py [path to chrome]
import sys, json, datetime, zoneinfo
from playwright.sync_api import sync_playwright
fails = []
def check(name, ok, detail=''):
    print(('✓' if ok else '✗'), name, detail)
    if not ok: fails.append(name)
today = datetime.datetime.now(zoneinfo.ZoneInfo('Pacific/Auckland')).date()
tom = today + datetime.timedelta(days=1)
def line(run, street, num, seq, *parts):
    k = f'HOWICK|{street}|{num}'
    return {'run_id': run, 'line_key': k, 'address_key': k, 'seq': seq, 'block': seq, 'street': street, 'number': str(num), 'side': None, 'note': None, 'flags': [], 'sources': [],
            'parts': [{'pub': p, 'qty': q, 'lines': 1} for p, q in parts], 'pub': '+'.join(p for p, _ in parts), 'qty': sum(q for _, q in parts)}
def run(rid, route, day, lines):
    by = {}
    for l in lines:
        for pt in l['parts']: by[pt['pub']] = by.get(pt['pub'], 0) + pt['qty']
    return {'id': rid, 'route': route, 'delivery_date': str(day), 'weekday_name': None, 'summary': {'byPub': by, 'lines': len(lines), 'copies': sum(by.values()), 'dockets': 0},
            'checks': [], 'warnings': [], 'key_report': None, 'source': 'upload', 'created_at': '2026-12-16T00:00:00Z', 'updated_at': '2026-12-16T00:00:00Z', 'last_changes': None}
r6 = [line('r6', 'COOK STREET', 5, 1, ('NZH', 1)), line('r6', 'COOK STREET', 9, 2, ('NZH', 1), ('WD', 1)), line('r6', 'COOK STREET', 13, 3, ('WD', 1)), line('r6', 'ARK ROAD', 2, 4, ('NZH', 1))]
r10 = [line('r10', 'BEACH ROAD', 1, 1, ('NZH', 1), ('WD', 1)), line('r10', 'BEACH ROAD', 3, 2, ('WD', 2))]
t6 = [line('t6', 'COOK STREET', 5, 1, ('NZH', 1)), line('t6', 'COOK STREET', 9, 2, ('NZH', 1)), line('t6', 'ARK ROAD', 2, 3, ('NZH', 1))]
runs = [run('r6', 'HOWICK06', today, r6), run('r10', 'HOWICK10', today, r10), run('t6', 'HOWICK06', tom, t6)]
seed = {'stb.demo.runs': runs, 'stb.run.r6': {'run': runs[0], 'lines': r6}, 'stb.run.r10': {'run': runs[1], 'lines': r10}, 'stb.run.t6': {'run': runs[2], 'lines': t6},
        'stb.update.seen': [], 'stb-stan': 'off', 'stb.crew': [{'name': 'Gagan', 'crew': 'driver'}]}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=sys.argv[1] if len(sys.argv) > 1 else None); ctx = b.new_context(**p.devices['Pixel 7']); page = ctx.new_page()
    errors = []; page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto('http://localhost:8765/')
    page.evaluate("(s) => { localStorage.clear(); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); }", seed)
    page.reload(); page.wait_for_selector('.splash', state='detached', timeout=8000)
    for _ in range(4):   # What's new and other first-open sheets
        if page.locator('.sheet-backdrop').count(): page.keyboard.press('Escape'); page.wait_for_timeout(300)
    page.wait_for_selector('text=Late mags', timeout=8000)
    check('a dispatcher sees Late mags… by each day still to come', page.locator('button:has-text("Late mags")').count() == 2)
    page.locator('button:has-text("Late mags")').first.click(); page.wait_for_selector('.late-form')
    txt = page.inner_text('.sheet')
    check('the sheet lists the magazine with copies and stops per run', 'WD' in txt and 'Run 6: 2 copies, 2 stops' in txt and 'Run 10: 3 copies, 2 stops' in txt, txt[:300])
    page.screenshot(path='/tmp/late-sheet.png')
    page.click('.sheet >> text=Deliver tomorrow'); page.wait_for_timeout(600)
    check('rolled: the day shows where it went', 'rolled to' in page.inner_text('.date-group >> nth=0'), page.inner_text('.date-group >> nth=0')[:200])
    page.goto('http://localhost:8765/#/r/r6'); page.wait_for_selector('.tile'); page.wait_for_timeout(400)
    nums = page.eval_on_selector_all('.tile .num', 'els => els.map(e => e.firstChild.textContent.trim())')
    check('today: the tile with only the magazine is gone, the others stay', nums == ['5', '9', '2'], str(nums))
    check('today: the mixed tile says the magazine is late and where it goes', 'WD is late: it goes tomorrow' in page.inner_text('body'))
    page.screenshot(path='/tmp/late-today.png')
    page.goto('http://localhost:8765/#/r/t6'); page.wait_for_selector('.tile'); page.wait_for_timeout(400)
    nums = page.eval_on_selector_all('.tile .num', 'els => els.map(e => e.firstChild.textContent.trim())')
    body = page.inner_text('body')
    check('tomorrow: the magazine drops into the same run with its street, and onto the tile already there', nums == ['5', '9', '13', '2'] and body.count('held over from') == 2, str(nums))
    page.screenshot(path='/tmp/late-tomorrow.png')
    # Undo, then a Special run from both runs.
    page.goto('http://localhost:8765/'); page.wait_for_selector('text=Late mags')
    page.locator('button:has-text("Late mags")').first.click(); page.wait_for_selector('.late-done')
    page.once('dialog', lambda d: d.accept()); page.click('.late-done >> text=Undo'); page.wait_for_timeout(600)
    page.goto('http://localhost:8765/#/r/r6'); page.wait_for_selector('.tile'); page.wait_for_timeout(300)
    check('undo puts the magazine back on today’s run', page.locator('.tile').count() == 4)
    page.goto('http://localhost:8765/'); page.wait_for_selector('text=Late mags')
    page.locator('button:has-text("Late mags")').first.click(); page.wait_for_selector('.late-form')
    page.click('.sheet >> text=Special run later today'); page.wait_for_timeout(800)
    check('special: a Special run is on the Runs page', page.locator('.rt-name:has-text("Special run")').count() == 1)
    page.screenshot(path='/tmp/late-home.png', full_page=True)
    page.locator('.run-tile:has-text("Special run")').click(); page.wait_for_selector('.tile'); page.wait_for_timeout(400)
    nums = page.eval_on_selector_all('.tile .num', 'els => els.map(e => e.firstChild.textContent.trim())')
    check('special: all the magazine’s addresses from both runs, run by run', nums == ['9', '13', '1', '3'], str(nums))
    check('special: each tile says which run it came from', 'Late WD from Run 6' in page.inner_text('body') and 'Late WD from Run 10' in page.inner_text('body'))
    page.screenshot(path='/tmp/late-special.png')
    page.locator('.tile').first.click(); page.wait_for_timeout(400)
    check('special: its tiles tick like any run', 'done' in page.locator('.tile').first.get_attribute('class'))
    # A driver, from the run: just one stop, with a reason code (Mike, 16 Dec 2026).
    page.goto('http://localhost:8765/#/r/r10'); page.wait_for_selector('.tile'); page.wait_for_timeout(300)
    check('a run with no magazine left today has no Late mag button', page.locator('.ab-btn:has-text("Late mag")').is_hidden())
    page.goto('http://localhost:8765/'); page.wait_for_selector('text=Late mags')
    page.locator('button:has-text("Late mags")').first.click(); page.wait_for_selector('.late-done')
    page.once('dialog', lambda d: d.accept()); page.click('.late-done >> text=Undo'); page.wait_for_timeout(600)
    page.goto('http://localhost:8765/#/r/r6'); page.wait_for_selector('.tile'); page.wait_for_timeout(400)
    check('a run with a magazine on it has its own Late mag button', page.locator('.ab-btn:has-text("Late mag")').is_visible())
    page.locator('.tile[data-label="13 Cook Street"]').click(); page.wait_for_timeout(300)
    page.locator('.ab-btn:has-text("Problem")').click(); page.wait_for_selector('.sheet')
    if page.locator('.sheet >> text=(just done)').count(): page.click('.sheet >> text=(just done)'); page.wait_for_timeout(300)
    check('Problem on a stop with a magazine offers Magazine late', page.locator('.sheet >> text=Magazine late').count() == 1, page.inner_text('.sheet')[:200])
    page.click('.sheet >> text=Deliver it tomorrow or on a Special run'); page.wait_for_selector('.late-form')
    txt = page.inner_text('.sheet')
    check('it starts on just this stop, with reason codes', '13 Cook Street' in txt and 'Not enough copies' in txt and 'Not at the depot' in txt, txt[:300])
    page.screenshot(path='/tmp/late-driver.png')
    page.click('.sheet >> text=Deliver tomorrow'); page.wait_for_timeout(900)
    nums = page.eval_on_selector_all('.tile .num', 'els => els.map(e => e.firstChild.textContent.trim())')
    check('just that stop is rolled; the other WD stop keeps its copy', nums == ['5', '9', '2'] and page.locator('.tile[data-label="9 Cook Street"] >> text=WD').count() >= 1, str(nums))
    late = page.evaluate("JSON.parse(localStorage.getItem('stb.late'))")
    check('the reason code is saved with it', late[-1]['reason'] == 'short' and len(late[-1]['lines']) == 1, str(late[-1].get('reason')))
    # Part of a stop delivered (Mike, 17 Dec 2026): NZH in, WD to another driver today; the tick's time stays.
    page.goto('http://localhost:8765/#/r/r10'); page.wait_for_selector('.tile'); page.wait_for_timeout(300)
    page.locator('.tile[data-label="1 Beach Road"]').click(); page.wait_for_timeout(300)
    ev = lambda: [e for e in page.evaluate("JSON.parse(localStorage.getItem('stb.pending') || '[]').concat(...Object.keys(localStorage).filter(k => k.startsWith('stb.events.')).map(k => JSON.parse(localStorage.getItem(k))))") if e['line_key'] == 'HOWICK|BEACH ROAD|1']
    tick_at = max(e['device_time'] for e in ev())
    page.locator('.ab-btn:has-text("Problem")').click(); page.wait_for_selector('.sheet')
    if page.locator('.sheet >> text=(just done)').count(): page.click('.sheet >> text=(just done)'); page.wait_for_timeout(300)
    check('a stop with two papers offers Pick what was delivered (not just a number)', page.locator('.sheet >> text=Pick what was delivered').count() == 1 and page.locator('.sheet >> text=Delivered fewer than').count() == 0)
    page.click('.sheet >> text=Pick what was delivered'); page.wait_for_selector('.part-form')
    page.locator('.part-form label:has-text("NZH") input').check(); page.wait_for_timeout(200)
    check('Save waits for a reason for the paper not delivered', page.locator('.part-form button:has-text("Save")').is_disabled() and 'Why wasn' in page.inner_text('.part-form'))
    page.click('.part-miss >> text=Not at the depot'); page.click('.part-miss >> text=Another driver today'); page.click('.part-miss >> text=Gagan')
    page.screenshot(path='/tmp/late-part.png')
    page.click('.part-form button:has-text("Save")'); page.wait_for_timeout(1500); page.wait_for_selector('.tile')
    last = sorted(ev(), key=lambda e: e['device_time'])[-1]
    check('the stop keeps the time it was ticked, and is delivered with the reason', last['outcome'] == 'delivered' and last['device_time'] > tick_at and last['device_time'][:19] == tick_at[:19] and 'WD not delivered' in (last['reason'] or ''), f"{last['device_time']} vs {tick_at} {last['outcome']}")
    check('the tile says the WD went to Gagan', 'WD is late: it goes to Gagan today' in page.inner_text('body'))
    notes = page.evaluate("JSON.parse(localStorage.getItem('stb.notices') || '[]')")
    check('Gagan gets a note on the board', any(n.get('to_names') == ['Gagan'] and 'WD' in n['body'] for n in notes), str(notes)[:200])
    page.goto('http://localhost:8765/'); page.wait_for_selector('.run-tile'); page.wait_for_timeout(500)
    check('the Special run on the Runs page says who it is for', page.locator('.run-tile:has-text("for Gagan")').count() == 1)
    check('no page errors', not errors, str(errors))
    b.close()
print('ALL PASSED' if not fails else f'FAILED: {fails}'); sys.exit(1 if fails else 0)
