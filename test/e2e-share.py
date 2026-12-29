"""Picking the runs to plan for, and two drivers sharing one (decision 0114). Dispatch with a stand-in database (phone and
laptop size), then the shared run on the phone in demo mode (needs an empty config.js).
  python3 -m http.server 8777 &   then   python3 test/e2e-share.py [screenshot folder]"""
import sys, json, datetime
from playwright.sync_api import sync_playwright
BASE = 'http://localhost:8777'; shots = sys.argv[1] if len(sys.argv) > 1 else None
fails = []
def check(name, ok, detail=''):
    print(('✓' if ok else '✗'), name, '' if ok else detail)
    if not ok: fails.append(name)
with sync_playwright() as p:
    b = p.chromium.launch(); plan = None
    for size, vp in (('phone', {'width': 412, 'height': 839}), ('laptop', {'width': 1366, 'height': 800})):
        ctx = b.new_context(viewport=vp, has_touch=size == 'phone', is_mobile=size == 'phone')
        ctx.route('**/test/vendor/**', lambda r: r.continue_(url=r.request.url.replace('/test/vendor/', '/vendor/')))
        # Run 8 is finished; Run 6 is still to do
        ctx.route('**/dispatch-mock.html*', lambda r: r.fulfill(body=r.fetch().text().replace("{ run_id: 'r8', done: 1,", "{ run_id: 'r8', done: 66,"), content_type='text/html'))
        pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.clock.set_fixed_time(datetime.datetime.fromisoformat('2026-11-09T03:00:00+13:00'))
        pg.goto(f'{BASE}/test/dispatch-mock.html#plan'); pg.wait_for_function('window.ready === true'); pg.wait_for_timeout(500)
        row = lambda n: pg.locator('.dp-run', has_text=n)
        check(f'{size}: the finished run starts unticked, the one to do ticked', row('Run 6').locator('input').is_checked() and not row('Run 8').locator('input').is_checked(), pg.inner_text('.dp'))
        row('Run 11').locator('input').click()   # not in this plan
        for n in ('Mike', 'Lisa'): pg.locator('.dp-crew:not(.dp-run) .dp-name', has_text=n).locator('input').click(); pg.wait_for_timeout(100)
        pg.get_by_role('button', name='Work out the plan').click(); pg.wait_for_selector('.dp-card'); 
        check(f'{size}: one run, two drivers: Stan suggests sharing it', pg.locator('.dp-card').count() == 2 and 'sharing with' in pg.inner_text('.dp-plan'), pg.inner_text('.dp'))
        row('Run 6').get_by_label('Who', exact=True).select_option('Mike+Lisa'); row('Run 6').get_by_label('Whose order').select_option('Lisa')
        pg.get_by_role('button', name='Work out the plan').click(); pg.wait_for_selector('.dp-card')
        txt = pg.inner_text('.dp-plan')
        check(f'{size}: on Lisa’s order, Lisa from the top and Mike from the bottom', 'sharing with Lisa on Lisa’s order: Mike starts at the bottom' in txt and 'Lisa starts at the top' in txt, txt)
        check(f'{size}: nothing runs off the side', pg.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        if shots: pg.screenshot(path=f'{shots}/plan-{size}.png', full_page=True)
        pg.get_by_role('button', name='Send to the phones').click(); pg.wait_for_timeout(400)
        plan = pg.evaluate('T.day_plans[0].plan')
        check(f'{size}: the plan carries the shared order, and only Run 6', plan['orders']['HOWICK06']['keys'] == ['a', 'b'] and all([r['route'] for r in c['runs']] == ['HOWICK06'] for c in plan['crews']), plan)
        check(f'{size}: no page errors', not errs, errs); ctx.close()
    # ---- the phones ----
    today = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=13))).date()
    key = lambda n: f'HOWICK|COOK STREET|{n}'
    lines = [{'run_id': 'a', 'line_key': key(n), 'address_key': key(n), 'seq': i, 'block': i, 'street': 'COOK STREET', 'number': str(n), 'side': None, 'note': None, 'flags': [], 'sources': [], 'parts': [{'pub': 'NZH', 'qty': 1, 'lines': 1}], 'pub': 'NZH', 'qty': 1} for i, n in enumerate([1, 3, 5, 7, 9])]
    run = {'id': 'a', 'route': 'HOWICK06', 'delivery_date': str(today), 'summary': {'byPub': {'NZH': 5}, 'lines': 5, 'copies': 5, 'dockets': 0}, 'checks': [], 'warnings': [], 'source': 'upload', 'created_at': '2026-12-16T00:00:00Z', 'updated_at': '2026-12-16T00:00:00Z'}
    lisa = [7, 9, 3, 1]   # her order has never seen number 5
    def phone(end, ticked=False, helper=False):
        now = datetime.datetime.now().timestamp() * 1000
        mk = lambda who, w, e, hs=[]: {'driver': who, 'helpers': hs, 'prepMin': 5, 'roadMin': 30, 'travelMin': 1, 'shiftMin': 36, 'depotAt': now, 'leaveDepotAt': now, 'firstPaperAt': now, 'finishAt': now + 18e5, 'runs': [{'route': 'HOWICK06', 'name': 'Run 6', 'startAt': now, 'finishAt': now + 18e5, 'minutes': 30, 'stops': 3, 'share': {'with': w, 'end': e, 'order': 'Lisa’s order'}}]}
        pl = {'date': str(today), 'deadline': now + 24e5, 'crews': [mk('Mum' if helper else 'Me', 'Lisa', end, ['Me'] if helper else []), mk('Lisa', 'Me', 'top')], 'assumptions': [], 'orders': {'HOWICK06': {'by': 'Lisa', 'keys': [key(n) for n in lisa]}}}
        seed = {'stb.demo.runs': [run], 'stb.run.a': {'run': run, 'lines': lines}, 'stb-stan': 'off', 'stb.hint.move': '1', 'stb-da-offered-HOWICK06': '1',
                'stb.seq.HOWICK06': {'keys': [key(n) for n in [3, 1, 5, 7, 9]], 'by': 'Me', 'at': '2026-12-20T00:00:00Z', 'mine': True}, 'stb.dayplans': [{'delivery_date': str(today), 'plan': pl, 'note': None, 'updated_by': 'Mike', 'updated_at': '2026-12-29T16:00:00Z'}]}
        if ticked: seed['stb.events.a'] = [{'id': 'e1', 'run_id': 'a', 'line_key': key(3), 'address_key': key(3), 'done': True, 'outcome': 'delivered', 'user_name': 'Me', 'device_time': '2026-12-29T16:00:00Z'}]
        ctx = b.new_context(**p.devices['Pixel 7']); pg = ctx.new_page(); pg.errs = []; pg.on('pageerror', lambda e: pg.errs.append(str(e)))
        pg.goto(BASE); pg.evaluate("(s) => { localStorage.clear(); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); }", seed)
        pg.goto(f'{BASE}/#/r/a'); pg.reload(); pg.wait_for_selector('.splash', state='detached', timeout=8000); pg.wait_for_selector('.tile'); pg.wait_for_timeout(700); return pg
    order = lambda pg: [int(k.split('|')[-1]) for k in pg.eval_on_selector_all('.tile', 'ts => ts.map(t => t.dataset.addr)')]
    pg = phone('top'); top = order(pg)
    pg2 = phone('bottom'); bottom = order(pg2)
    check('both phones have the very same order, one from each end, even with an address her order doesn’t know', bottom == top[::-1] and sorted(top) == [1, 3, 5, 7, 9] and [n for n in top if n != 5] == lisa, (top, bottom))
    say = pg2.inner_text('.share-card')
    check('the card says who, whose order, which end and how many are left', 'sharing Run 6 with Lisa, on Lisa’s order' in say and 'You start at the bottom, Lisa at the top. 5 left between you' in say, say)
    check('Next is at my end', pg2.locator('.tile.next').get_attribute('data-addr') == key(bottom[0]))
    if shots: pg2.screenshot(path=f'{shots}/share-run.png')
    pg2.locator('.tile').first.click(); pg2.wait_for_timeout(300); check('ticking counts down', '4 left between you' in pg2.inner_text('.share-card'))
    pg2.click('.order-seg [data-v=mine]'); pg2.wait_for_timeout(300)
    check('My order goes back, and the card warns and offers the shared one', order(pg2) == [3, 1, 5, 7, 9] and pg2.locator('text=Use the shared order').is_visible(), order(pg2))
    pg2.reload(); pg2.wait_for_selector('.splash', state='detached', timeout=8000); pg2.wait_for_selector('.tile'); pg2.wait_for_timeout(700)
    check('it isn’t forced back on after that', order(pg2) == [3, 1, 5, 7, 9], order(pg2))
    pg2.click('text=Use the shared order'); pg2.wait_for_timeout(300); check('one tap puts it back', order(pg2) == bottom)
    pg3 = phone('bottom', ticked=True); check('a run already started doesn’t jump', order(pg3) == [3, 1, 5, 7, 9] and pg3.locator('text=Use the shared order').is_visible(), order(pg3))
    pg4 = phone('bottom', helper=True); check('a helper sees their driver’s end', 'Mum starts at the bottom' in pg4.inner_text('.share-card') and order(pg4) == bottom, pg4.inner_text('.share-card'))
    pg = phone('bottom'); pg.goto(f'{BASE}/#/'); pg.reload(); pg.wait_for_selector('.sheet .plan-pop', timeout=9000)
    check('Stan’s pop-up says it too', 'with Lisa, from the bottom' in pg.inner_text('.plan-pop') and 'opens in Lisa’s order on both phones' in pg.inner_text('.plan-pop'), pg.inner_text('.plan-pop'))
    if shots: pg.screenshot(path=f'{shots}/share-pop.png')
    check('no page errors', not any(x.errs for x in (pg, pg2, pg3, pg4)), [x.errs for x in (pg, pg2, pg3, pg4)])
print('ALL PASSED' if not fails else f'{len(fails)} FAILED'); sys.exit(1 if fails else 0)
