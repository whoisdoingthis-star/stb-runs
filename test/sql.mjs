import { EVENT_COLUMNS, DUTY_COLUMNS, SupabaseStore } from '../js/store.js';
import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
const db = new PGlite();
// Stand-ins for what Supabase provides.
await db.exec(`
create role authenticated; create schema auth;
create table auth.ctx(email text, uid uuid);
insert into auth.ctx values ('mike@example.com','11111111-1111-1111-1111-111111111111');
create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('email', email) from auth.ctx $$;
create function auth.uid() returns uuid language sql stable as $$ select uid from auth.ctx $$;
create function auth.role() returns text language sql stable as $$ select case when current_setting('role', true) = 'authenticated' then 'authenticated' end $$;
create publication supabase_realtime;
grant usage on schema auth to authenticated; grant select on auth.ctx to authenticated;
`);
const sql = fs.readFileSync('sql/schema.sql','utf8');
await db.exec(sql); await db.exec(sql); // must be re-runnable
await db.exec(`insert into members values ('mike@example.com','Mike');
grant all on all tables in schema public to authenticated;`);
await db.exec(`set role authenticated;`);
const ins = await db.query(`insert into runs(route, delivery_date) values ('HOWICK06','2026-11-06') returning id`);
const id = ins.rows[0].id; console.log('run id', id);
await db.query(`insert into run_lines(run_id,line_key,seq,block,street,number,pub,qty,address_key) values ($1,'K|A|1|NZH',1,1,'A','1','NZH',1,'K|A|1')`, [id]);
await db.query(`insert into tap_events(id,run_id,line_key,address_key,route,done,device_time,lat,lng,accuracy_m) values (gen_random_uuid(),$1,'K|A|1|NZH','K|A|1','HOWICK06',true,now(),-36.9,174.9,8)`, [id]);
console.log('status', (await db.query('select done, user_name from line_status')).rows);
console.log('positions', (await db.query('select * from address_positions')).rows);
try { await db.query(`update tap_events set done=false`); const r = await db.query('select done from tap_events'); console.log('update blocked:', r.rows[0].done === true); } catch(e){ console.log('update error', e.message); }
try { await db.query(`insert into tap_events(id,run_id,line_key,address_key,route,done,device_time,user_id) values (gen_random_uuid(),$1,'x','x','x',true,now(),'22222222-2222-2222-2222-222222222222')`, [id]); console.log('FAIL spoof allowed'); } catch(e){ console.log('spoofed user blocked:', e.message.slice(0,60)); }
try { await db.query(`delete from runs where id=$1`, [id]); console.log('FAIL run with taps deleted'); } catch(e){ console.log('run with taps protected:', e.message.slice(0,60)); }
await db.query(`insert into route_sequences(route, address_keys, updated_by) values ('HOWICK06','["a","b"]','Mike') on conflict (route) do update set address_keys = excluded.address_keys, updated_by = excluded.updated_by, updated_at = now()`);
await db.query(`insert into route_sequences(route, address_keys, updated_by) values ('HOWICK06','["b","a"]','Lisa') on conflict (route) do update set address_keys = excluded.address_keys, updated_by = excluded.updated_by, updated_at = now()`);
await db.query(`delete from route_sequences where route='HOWICK06'`);
console.log('sequence history:', (await db.query('select address_keys, updated_by from route_sequence_history order by id')).rows.map((r) => `${r.updated_by}:${JSON.stringify(r.address_keys)}`).join(' | '));
await db.query(`insert into access_codes(route, section_id, code, updated_by) values ('HOWICK08','MONACO','1234#','Mike') on conflict (route, section_id) do update set code = excluded.code, updated_by = excluded.updated_by`);
await db.query(`insert into access_codes(route, section_id, code, updated_by) values ('HOWICK08','MONACO','3793#','Mike') on conflict (route, section_id) do update set code = excluded.code, updated_by = excluded.updated_by`);
console.log('code now:', (await db.query(`select code from access_codes`)).rows[0].code, '| history:', (await db.query('select code from access_code_history order by id')).rows.map((r) => r.code).join(' -> '));
await db.exec(`reset role; update auth.ctx set email='stranger@example.com'; set role authenticated;`);
console.log('non-member sees sequences:', (await db.query('select count(*)::int n from route_sequence_history')).rows[0].n);
console.log('non-member sees codes:', (await db.query('select count(*)::int n from access_codes')).rows[0].n);
console.log('non-member sees runs:', (await db.query('select count(*)::int n from runs')).rows[0].n);
try { await db.query(`insert into runs(route, delivery_date) values ('X','2026-11-07')`); console.log('FAIL stranger insert'); } catch(e){ console.log('stranger insert blocked'); }

// ---- dispatch: roles, register, locations (assertions fail the run) ----
const check = (name, ok) => { console.log(ok ? '✓' : '✗', name); if (!ok) process.exitCode = 1; };
const as = async (email) => db.exec(`reset role; update auth.ctx set email='${email}', uid=md5('${email}')::uuid; set role authenticated;`);
await db.exec(`reset role; insert into members (email, display_name, role) values ('lisa@example.com','Lisa','driver') on conflict do nothing; update members set role='dispatcher' where email='mike@example.com';`);
check('existing address registered by backfill or trigger', (await db.query(`select routes from addresses where address_key='K|A|1'`)).rows[0]?.routes?.includes('HOWICK06'));
await as('lisa@example.com');
const run2 = (await db.query(`insert into runs(route, delivery_date) values ('HOWICK10','2026-11-09') returning id`)).rows[0].id;
await db.query(`insert into run_lines(run_id,line_key,seq,block,street,number,pub,qty,address_key) values ($1,'K|A|1',1,1,'A','1','NZH',1,'K|A|1'),($1,'K|B|2',2,1,'B','2','NZH',1,'K|B|2')`, [run2]);
const reg = (await db.query(`select address_key, routes, first_seen::text, last_seen::text from addresses order by 1`)).rows;
check('a driver loading a sheet registers its addresses', reg.length === 2 && reg[0].routes.join() === 'HOWICK06,HOWICK10' && reg[0].first_seen === '2026-11-06' && reg[0].last_seen === '2026-11-09');
let blocked = false; try { await db.query(`insert into location_groups(name) values ('X')`); } catch { blocked = true; }
check('a driver cannot create locations', blocked);
await db.query(`update addresses set notes='hack' where address_key='K|B|2'`);
check('a driver cannot change the register', (await db.query(`select notes from addresses where address_key='K|B|2'`)).rows[0].notes === null);
await db.query(`update members set role='dispatcher' where email='lisa@example.com'`);
check('a driver cannot promote themselves', (await db.query(`select role from members where email='lisa@example.com'`)).rows[0].role === 'driver');
await as('mike@example.com');
const g = (await db.query(`insert into location_groups(name, kind) values ('Bruce McLaren Village','village') returning id`)).rows[0].id;
const o = (await db.query(`insert into operating_locations(group_id, name, lat, lng) values ($1,'Monaco car park',-36.9,174.9) returning id`, [g])).rows[0].id;
const s = (await db.query(`insert into service_locations(operating_location_id, name, kind) values ($1,'Monaco Bank 1','bank') returning id`, [o])).rows[0].id;
await db.query(`update addresses set operating_location_id=$1, service_location_id=$2, validated_at=now(), validated_by='Mike' where address_key='K|B|2'`, [o, s]);
check('a dispatcher assigns an address', (await db.query(`select operating_name, service_name from address_register where address_key='K|B|2'`)).rows[0].service_name === 'Monaco Bank 1');
await db.query(`insert into location_policies(group_id, kind, note, lat, lng) values ($1,'entry_point','Enter from Bruce McLaren Rd',-36.9,174.9)`, [g]);
await db.query(`insert into location_policies(group_id, kind, time_from, time_to) values ($1,'time_window','05:00','07:00')`, [g]);
blocked = false; try { await db.query(`insert into location_policies(group_id, operating_location_id, kind) values ($1,$2,'access_note')`, [g, o]); } catch { blocked = true; }
check('a policy has exactly one target', blocked);
check('changes are logged', (await db.query(`select count(*)::int n from dispatch_history where entity in ('location_groups','addresses','location_policies')`)).rows[0].n >= 4);
blocked = false; try { await db.query(`update members set role='driver' where email='mike@example.com'`); } catch (e) { blocked = /at least one active dispatcher/.test(e.message); }
check('the last dispatcher cannot be removed', blocked);
await db.query(`update members set active=false where email='lisa@example.com'`);
await as('lisa@example.com');
check('a deactivated member sees nothing', (await db.query('select count(*)::int n from runs')).rows[0].n === 0);

// ---- complaints register ----
await db.exec(`reset role; update auth.ctx set email='mike@example.com'; set role authenticated;`);
const r9 = (await db.query(`insert into runs(route, delivery_date) values ('HOWICK13','2026-11-09') returning id`)).rows[0].id;
const r10 = (await db.query(`insert into runs(route, delivery_date) values ('HOWICK13','2026-11-10') returning id`)).rows[0].id;
const r7 = (await db.query(`insert into runs(route, delivery_date) values ('HOWICK13','2026-11-07') returning id`)).rows[0].id;
// Lisa ticked 70 Broomfields on Sat 7 Nov
await db.query(`insert into tap_events(id,run_id,line_key,address_key,route,done,device_time,user_name,lat,lng,accuracy_m) values (gen_random_uuid(),$1,'K|BROOMFIELDS ROAD|70','K|BROOMFIELDS ROAD|70','HOWICK13',true,'2026-11-07T17:42:00Z','Lisa',-36.9,174.9,6)`, [r7]);
const flag = (on, raw) => JSON.stringify([{ type: 'complaint', text: `Missed delivery on Sat ${on.slice(8) * 1} Nov (NZH, 7-day subscriber)`, kind: 'MISSED', on, pub: 'NZH', service: 'WKLY7', raw }]);
for (const rid of [r9, r10]) await db.query(`insert into run_lines(run_id,line_key,seq,block,street,number,pub,qty,address_key,flags) values ($1,'K|BROOMFIELDS ROAD|70',1,1,'BROOMFIELDS ROAD','70','NZH',1,'K|BROOMFIELDS ROAD|70',$2)`, [rid, flag('2026-11-07', '0711')]);
let creg = (await db.query(`select * from complaint_register`)).rows;
check('a complaint on two sheets is registered once', creg.length === 1 && creg[0].reported_on.toISOString().slice(0, 10) === '2026-11-09');
check('it knows who ticked that delivery', creg[0].delivered_by === 'Lisa' && creg[0].delivered === true);
// a later complaint from the same customer, loaded the old way (text only)
const r12 = (await db.query(`insert into runs(route, delivery_date) values ('HOWICK13','2026-11-12') returning id`)).rows[0].id;
await db.query(`insert into run_lines(run_id,line_key,seq,block,street,number,pub,qty,address_key,flags) values ($1,'K|BROOMFIELDS ROAD|70',1,1,'BROOMFIELDS ROAD','70','NZH',1,'K|BROOMFIELDS ROAD|70','[{"type":"complaint","text":"Missed delivery on Wed 11 Nov (NZH, 7-day subscriber)"}]')`, [r12]);
creg = (await db.query(`select happened_on::text, kind, publication, customer_complaints::int, customer_complaint_no::int, previous_complaint_on::text, delivered_by from complaint_register order by happened_on`)).rows;
check('older text-only complaints are understood', creg.length === 2 && creg[1].happened_on === '2026-11-11' && creg[1].kind === 'MISSED' && creg[1].publication === 'NZH', JSON.stringify(creg[1]));
check('customer history: 2nd complaint, previous 7 Nov', creg[1].customer_complaints === 2 && creg[1].customer_complaint_no === 2 && creg[1].previous_complaint_on === '2026-11-07');
check('no tick recorded for 11 Nov', creg[1].delivered_by === null);
await db.query(`update complaints set status='disputed', notes='Photo shows paper in box' where happened_on='2026-11-07'`);
check('a dispatcher can mark a complaint disputed', (await db.query(`select status from complaints where happened_on='2026-11-07'`)).rows[0].status === 'disputed');
await db.exec(`reset role; update members set active=true where email='lisa@example.com'; update auth.ctx set email='lisa@example.com'; set role authenticated;`);
await db.query(`update complaints set status='closed'`);
check('a driver cannot change complaint status', (await db.query(`select count(*)::int n from complaints where status='closed'`)).rows[0].n === 0);

// ---- governance baseline: policy dates and clashes, delivery outcomes ----
await as('mike@example.com');
await db.query(`update addresses set operating_location_id=$1, service_location_id=$2 where address_key='K|A|1'`, [o, s]);
const addPol = (row) => db.query(`insert into location_policies(${Object.keys(row).join(',')}) values (${Object.keys(row).map((_, i) => `$${i + 1}`).join(',')}) returning id`, Object.values(row));
const refused = async (row) => { try { await addPol(row); return null; } catch (e) { return e.message; } };
const p1 = (await addPol({ group_id: g, kind: 'not_before', time_from: '05:30' })).rows[0].id;
let msg = await refused({ group_id: g, kind: 'not_before', time_from: '06:00' });
check('a second "no service before" on the same group is refused', /clashes with an existing policy: No service before 05:30 on Bruce McLaren Village/.test(msg || ''), msg);
msg = await refused({ address_key: 'K|A|1', kind: 'not_before', time_from: '06:00' });
check('a different rule on an address inside the group is refused (no hidden precedence)', !!msg && /05:30/.test(msg), msg);
check('the same rule on that address is not a clash', !(await refused({ address_key: 'K|A|1', kind: 'not_before', time_from: '05:30' })));
check('notes never clash', !(await refused({ group_id: g, kind: 'access_note', note: 'Gate code at reception' })) && !(await refused({ group_id: g, kind: 'access_note', note: 'Watch for residents walking' })));
check('different days do not clash', !(await refused({ operating_location_id: o, kind: 'speed_limit', speed_kmh: 10, days: ['Sat'] })) && !(await refused({ operating_location_id: o, kind: 'speed_limit', speed_kmh: 20, days: ['Mon', 'Tue'] })));
await db.query(`update location_policies set valid_to='2026-11-30' where kind='not_before'`);
check('non-overlapping dates do not clash', !(await refused({ group_id: g, kind: 'not_before', time_from: '06:00', valid_from: '2026-12-01' })));
msg = await refused({ group_id: g, kind: 'time_window', time_from: '06:00', time_to: '05:00', valid_from: '2026-12-02', valid_to: '2026-12-01' });
check('an end date before the start date is refused', /end date is before/.test(msg || ''));
await db.query(`update location_policies set active=false where id=$1`, [p1]);
check('a switched-off policy is not current', !(await db.query(`select 1 from current_policies where id=$1`, [p1])).rows.length);
check('no clashes left over', (await db.query(`select count(*)::int n from policy_clashes`)).rows[0].n === 0);
// tap outcomes: a tick, then "couldn't deliver" as a new entry; history kept
await db.query(`insert into tap_events(id,run_id,line_key,address_key,route,done,device_time,user_name) values (gen_random_uuid(),$1,'K|B|2','K|B|2','HOWICK10',true,'2026-11-08T17:00:00Z','Mike')`, [run2]);
await db.query(`insert into tap_events(id,run_id,line_key,address_key,route,done,device_time,user_name,outcome,reason,qty_delivered) values (gen_random_uuid(),$1,'K|B|2','K|B|2','HOWICK10',true,'2026-11-08T17:00:05Z','Mike','futile','Gate locked',0)`, [run2]);
let ls = (await db.query(`select outcome, reason, done from line_status where run_id=$1 and line_key='K|B|2'`, [run2])).rows[0];
check('latest entry is the outcome: couldn\'t deliver, gate locked', ls.outcome === 'futile' && ls.reason === 'Gate locked' && ls.done === true);
check('the original tick is still in the history', (await db.query(`select count(*)::int n from tap_events where line_key='K|B|2'`)).rows[0].n === 2);
check('older ticks read as delivered', (await db.query(`select outcome from line_status where run_id=$1 and line_key='K|A|1|NZH'`, [id])).rows[0].outcome === 'delivered');
blocked = false; try { await db.query(`insert into tap_events(id,run_id,line_key,address_key,route,done,device_time,outcome) values (gen_random_uuid(),$1,'x','x','x',true,now(),'lost')`, [run2]); } catch { blocked = true; }
check('unknown outcomes are refused', blocked);
check('runs keep a sheet fingerprint', (await db.query(`select source_hash from runs limit 1`)).fields.some((f) => f.name === 'source_hash'));

// ---- the app's sync sends exactly the tap columns the database has ----
const tapCols = (await db.query(`select column_name from information_schema.columns where table_name='tap_events'`)).rows.map((r) => r.column_name);
check('every field the app sends is a tap_events column', EVENT_COLUMNS.every((c) => tapCols.includes(c)));
check('every tap_events column (bar user and server time, and replaces, set only on a dispatcher’s correction) is sent by the app', tapCols.filter((c) => !['user_id', 'server_time', 'replaces'].includes(c)).every((c) => EVENT_COLUMNS.includes(c)));

// ---- closing a run in Dispatch ----
await as('lisa@example.com');
blocked = false; try { await db.query(`update runs set driver='Lisa' where id=$1`, [run2]); } catch { blocked = true; }
check('a driver cannot close a run or set its driver', blocked);
blocked = false; try { await db.query(`insert into tap_events(id,run_id,line_key,address_key,route,done,device_time,user_id,method) values (gen_random_uuid(),$1,'K|C|3','K|C|3','HOWICK10',true,now(),auth.uid(),'paper')`, [run2]); } catch { blocked = true; }
check('a driver cannot enter paper ticks', blocked);
await db.query(`insert into tap_events(id,run_id,line_key,address_key,route,done,device_time,user_id,user_name,method) values (gen_random_uuid(),$1,'K|C|9','K|C|9','HOWICK10',true,'2026-11-01T16:46:56Z',auth.uid(),'Lenny','photo')`, [run2]);
check('a driver can record a delivery at the time on its photo', (await db.query(`select method from line_status where run_id=$1 and line_key='K|C|9'`, [run2])).rows[0]?.method === 'photo');
await as('mike@example.com');
await db.query(`insert into tap_events(id,run_id,line_key,address_key,route,done,device_time,user_name,outcome,method,device) values (gen_random_uuid(),$1,'K|C|3','K|C|3','HOWICK10',true,'2026-11-08T18:05:00Z','Lisa','delivered','paper','Dispatch: paper run sheet')`, [run2]);
await db.query(`update runs set driver='Lisa', closed_at='2026-11-08T18:05:00Z', closed_by='Mike', close_method='paper' where id=$1`, [run2]);
check('a dispatcher closes a run on paper, ticks show as paper', (await db.query(`select method, user_name from line_status where run_id=$1 and line_key='K|C|3'`, [run2])).rows[0].method === 'paper');
check('closing is in the dispatch history', (await db.query(`select count(*)::int n from dispatch_history where entity='runs' and action='close' and entity_id=$1`, [run2])).rows[0].n === 1);
await db.query(`update runs set closed_at=null, closed_by=null, close_method=null where id=$1`, [run2]);
check('reopening is in the dispatch history', (await db.query(`select count(*)::int n from dispatch_history where entity='runs' and action='reopen'`)).rows[0].n === 1);

// ---- progress per run ----
const rp = (await db.query(`select * from run_progress where run_id=$1`, [run2])).rows[0];
check('run progress counts done stops in the database', rp && Number(rp.done) >= 1 && 'not_delivered' in rp && 'paper' in rp);
{
  // Magazines aren't held to the deadline (0106): an evening magazine tick doesn't move the papers' finish.
  const mr = (await db.query(`insert into runs(route, delivery_date) values ('HOWICK13','2026-12-16') returning id`)).rows[0].id;
  await db.query(`insert into run_lines(run_id,line_key,seq,block,street,number,pub,qty,address_key) values
    ($1,'M|A|1|NZH',1,1,'A','1','NZH',1,'M|A|1'), ($1,'M|A|2|NZH+NHG',2,1,'A','2','NZH+NHG',1,'M|A|2'), ($1,'M|A|3|NHG',3,1,'A','3','NHG',1,'M|A|3')`, [mr]);
  await db.query(`insert into tap_events(id,run_id,line_key,address_key,route,done,device_time,user_id) values
    (gen_random_uuid(),$1,'M|A|1|NZH','M|A|1','HOWICK13',true,'2026-12-15T16:40:00Z',auth.uid()),
    (gen_random_uuid(),$1,'M|A|2|NZH+NHG','M|A|2','HOWICK13',true,'2026-12-15T16:45:00Z',auth.uid()),
    (gen_random_uuid(),$1,'M|A|3|NHG','M|A|3','HOWICK13',true,'2026-12-16T04:10:00Z',auth.uid())`, [mr]);
  const mp = (await db.query(`select * from run_progress where run_id=$1`, [mr])).rows[0];
  // A correction that replaces a tick made hours later away from the address (0107): the old tap is kept but no longer counts.
  const late = (await db.query(`insert into tap_events(id,run_id,line_key,address_key,route,done,device_time,user_id) values
    (gen_random_uuid(),$1,'M|A|1|NZH','M|A|1','HOWICK13',true,'2026-12-15T19:42:00Z',auth.uid()) returning id`, [mr])).rows[0].id;
  check('a late catch-up tick moves the papers’ finish', new Date((await db.query(`select deadline_last_tick from run_progress where run_id=$1`, [mr])).rows[0].deadline_last_tick).toISOString() === '2026-12-15T19:42:00.000Z');
  await db.query(`insert into tap_events(id,run_id,line_key,address_key,route,done,device_time,user_id,method,reason,replaces) values
    (gen_random_uuid(),$1,'M|A|1|NZH','M|A|1','HOWICK13',true,'2026-12-15T16:40:30Z',auth.uid(),'correction','test',$2)`, [mr, late]);
  check('a correction that replaces it puts the finish back, and keeps the old tap (0107)', new Date((await db.query(`select deadline_last_tick from run_progress where run_id=$1`, [mr])).rows[0].deadline_last_tick).toISOString() === '2026-12-15T16:45:00.000Z'
    && (await db.query(`select count(*)::int n from tap_events where id=$1`, [late])).rows[0].n === 1
    && (await db.query(`select count(*)::int n from tap_events_current where id=$1`, [late])).rows[0].n === 0);
  await as('lisa@example.com');
  let hid = false; try { await db.query(`insert into tap_events(id,run_id,line_key,address_key,route,done,device_time,user_id,replaces) values (gen_random_uuid(),$1,'M|A|2|NZH+NHG','M|A|2','HOWICK13',true,now(),auth.uid(),$2)`, [mr, late]); hid = true; } catch {}
  check('only a dispatcher’s correction can replace a tick', !hid);
  await as('mike@example.com');
  check('an evening magazine tick doesn’t count toward the deadline (0106)', Number(mp.deadline_lines) === 2 && Number(mp.deadline_done) === 2
    && new Date(mp.deadline_last_tick).toISOString() === '2026-12-15T16:45:00.000Z' && new Date(mp.last_tick).toISOString() === '2026-12-16T04:10:00.000Z');
}

// ---- directions: the stop's GPS beats a learned letterbox position ----
await db.query(`update operating_locations set lat=-36.9, lng=174.9 where id=$1`, [o]);
const dest = (await db.query(`select source, lat from address_destinations where address_key='K|A|1'`)).rows[0];
check('directions go to the stop set in Dispatch when it has GPS', dest?.source === 'stop' && Number(dest.lat) === -36.9);

// ---- the letterbox learned from real ticks (decision 0039) ----
const lp = async (key, pts, extra = '') => { for (const [la, ln] of pts) await db.query(`insert into tap_events(id,run_id,line_key,address_key,route,done,device_time,lat,lng,accuracy_m,user_id${extra ? ',method' : ''}) values (gen_random_uuid(),$1,$2,$2,'HOWICK06',true,now(),$3,$4,6,auth.uid()${extra ? `,'${extra}'` : ''})`, [id, key, la, ln]); };
const learned = async (key) => (await db.query(`select taps, all_taps, lat, lng from address_positions where address_key=$1`, [key])).rows[0];
await lp('K|L|1', [[-36.9100, 174.9100]]);
check('one tick alone is not enough to learn where a letterbox is', !(await learned('K|L|1')));
await lp('K|L|2', [[-36.92000, 174.92000], [-36.92003, 174.92002], [-36.92001, 174.91998], [-36.93500, 174.94000]]);
{ const p = await learned('K|L|2'); check('a tick made somewhere else can’t drag the learned point away', p && Number(p.taps) === 3 && Number(p.all_taps) === 4 && Math.abs(Number(p.lat) + 36.92001) < 0.00003 && Math.abs(Number(p.lng) - 174.92) < 0.00003, JSON.stringify(p)); }
await lp('K|L|3', [[-36.9300, 174.9300], [-36.9340, 174.9340], [-36.9380, 174.9380], [-36.9420, 174.9420]]);
check('ticks that don’t agree teach nothing', !(await learned('K|L|3')));
await lp('K|L|4', [[-36.9500, 174.9500], [-36.9500, 174.9500]], 'correction');
check('corrected and photo records don’t teach positions', !(await learned('K|L|4')));

// ---- each person's own order ----
await as('lisa@example.com');
await db.query(`insert into person_sequences(route, user_id, address_keys, updated_by) values ('HOWICK06', auth.uid(), '["K|B|2","K|A|1"]', 'Lisa')`);
check('a driver saves their own order', (await db.query(`select count(*)::int n from person_sequences where route='HOWICK06'`)).rows[0].n === 1);
blocked = false; try { await db.query(`insert into person_sequences(route, user_id, address_keys) values ('HOWICK06', '22222222-2222-2222-2222-222222222222', '[]')`); } catch { blocked = true; }
check('nobody can save an order in someone else’s name', blocked);

// ---- On Duty ----
await as('lisa@example.com');
await db.query(`insert into duty_events(id, user_name, state, device_time) values (gen_random_uuid(), 'Lisa', 'on_duty', now())`);
check('a driver goes on duty', (await db.query(`select count(*)::int n from duty_events where user_name='Lisa'`)).rows[0].n === 1);
blocked = false; try { await db.query(`update duty_events set state='off_duty'`); const n = (await db.query(`select count(*)::int n from duty_events where state='off_duty'`)).rows[0].n; blocked = n === 0; } catch { blocked = true; }
check('duty changes are never edited', blocked);
blocked = false; try { await db.query(`insert into app_settings(key, value) values ('depot', '{"lat":-36.9,"lng":174.9}')`); } catch { blocked = true; }
check('only a dispatcher sets the depot', blocked);
await as('mike@example.com');
await db.query(`insert into app_settings(key, value, updated_by) values ('depot', '{"lat":-36.9,"lng":174.9,"radius_m":150}', 'Mike')`);
check('a dispatcher sets the depot', (await db.query(`select value->>'radius_m' r from app_settings where key='depot'`)).rows[0].r === '150');
const dutyCols = (await db.query(`select column_name c from information_schema.columns where table_name='duty_events'`)).rows.map((r) => r.c);
check('every duty field the app sends is a duty_events column', DUTY_COLUMNS.every((c) => dutyCols.includes(c)));

// ---- Chat with Stan: the ideas register ----
await as('lisa@example.com');
await db.query(`insert into ideas(id, user_name, text, device_time) values (gen_random_uuid(), 'Lisa', 'Rain colours on the tiles', now())`);
check('anyone in the family can tell Stan an idea', (await db.query(`select count(*)::int n from ideas`)).rows[0].n === 1);
blocked = false; try { await db.query(`update ideas set status='done'`); blocked = (await db.query(`select count(*)::int n from ideas where status='done'`)).rows[0].n === 0; } catch { blocked = true; }
check('only a dispatcher reviews ideas', blocked);
blocked = false; try { await db.query(`insert into ideas(id, text, device_time, status) values (gen_random_uuid(), 'x', now(), 'done')`); } catch { blocked = true; }
check('a new idea always starts as new', blocked);
await as('mike@example.com');
await db.query(`update ideas set status='planned', note='With the weekly report', updated_by='Mike'`);
check('a dispatcher sets an idea to planned', (await db.query(`select status from ideas`)).rows[0].status === 'planned');
{
  const { IDEA_COLUMNS } = await import('../js/store.js');
  const cols = (await db.query(`select column_name c from information_schema.columns where table_name='ideas'`)).rows.map((r) => r.c);
  check('every idea field the app sends is an ideas column', IDEA_COLUMNS.every((c) => cols.includes(c)));
}

// ---- Stan's Paper Run: scores ----
await as('lisa@example.com');
await db.query(`insert into game_scores(user_name, score, streets, delivered, best_streak, ended) values ('Lisa', 120, 1, 9, 4, 'complaints')`);
check('someone saves their own game score', (await db.query(`select score from game_scores where user_name='Lisa'`)).rows[0]?.score === 120);
blocked = false; try { await db.query(`insert into game_scores(user_name, score) values ('Mike', 99999)`); } catch { blocked = true; }
check('nobody can post a score under someone else’s name', blocked);
blocked = false; try { await db.query(`insert into game_scores(user_name, score) values ('Lisa', 5000000)`); } catch { blocked = true; }
check('a score has to be a believable number', blocked);
await as('mike@example.com');
check('everyone in the family can see the scores', (await db.query(`select count(*)::int n from game_scores`)).rows[0].n === 1);

// ---- people's icons ----
await as('lisa@example.com');
await db.query(`insert into avatars(user_name, kind, value) values ('Lisa', 'icon', 'rose')`);
check('someone picks their own icon', (await db.query(`select value from avatars where user_name='Lisa'`)).rows[0].value === 'rose');
blocked = false; try { await db.query(`insert into avatars(user_name, kind, value) values ('Lisa2', 'photo', 'javascript:alert(1)')`); } catch { blocked = true; }
check('a photo must be a small image made by the app, nothing else', blocked);
await as('mike@example.com');
await db.query(`update avatars set value='storm' where user_name='Lisa'`);
check('nobody changes someone else’s icon, not even a dispatcher', (await db.query(`select value from avatars where user_name='Lisa'`)).rows[0].value === 'rose');

// ---- Ping ----
await as('lisa@example.com');
blocked = false; try { await db.query(`insert into pings(target_name, asked_by) values ('Mike', 'Moana')`); } catch { blocked = true; }
check('a driver can’t ping in someone else’s name', blocked);
blocked = false; try { await db.query(`insert into pings(target_name, asked_by) values ('Lisa', 'Lisa')`); } catch { blocked = true; }
check('a driver can’t ping themselves', blocked);
await db.query(`insert into duty_events(id, user_name, state, device_time) values (gen_random_uuid(), 'Lisa', 'off_duty', now() + interval '1 second')`);
blocked = false; try { await db.query(`insert into pings(target_name, asked_by) values ('Mike', 'Lisa')`); } catch { blocked = true; }
check('off duty, a driver can’t ping (decision 0071)', blocked);
await db.query(`insert into duty_events(id, user_name, state, device_time) values (gen_random_uuid(), 'Lisa', 'on_duty', now() + interval '2 seconds')`);
await db.query(`insert into pings(target_name, asked_by) values ('Mike', 'Lisa')`);
check('on duty, a driver can ping someone else and read the answer (decision 0071)', (await db.query(`select count(*)::int n from pings where asked_by='Lisa'`)).rows[0].n === 1);
await db.exec(`reset role; delete from pings;`); await as('mike@example.com');
await as('mike@example.com');
await db.query(`insert into pings(target_name, asked_by) values ('Lisa', 'Mike')`);
await db.query(`update pings set state='answered', lat=-36.9, lng=174.9`);
check('a dispatcher can’t answer a ping for someone else', (await db.query(`select state from pings`)).rows[0].state === 'asked');
await as('lisa@example.com');
await db.query(`update pings set state='answered', lat=-36.9, lng=174.9, answered_at=now()`);
check('the pinged driver’s phone answers with where it is', (await db.query(`select state from pings`)).rows[0].state === 'answered');

// ---- Morning watch: run times ----
{
  const rt = (await db.query(`select count(*)::int n, bool_and(first_tick <= last_tick) ok from run_times`)).rows[0];
  check('run_times gives the first and last app tick of each run', rt.n >= 1 && rt.ok);
  check('paper ticks don’t count towards a run’s time', (await db.query(`select count(*)::int n from run_times t where not exists (select 1 from tap_events e where e.run_id = t.run_id and e.done and e.method is distinct from 'paper')`)).rows[0].n === 0);
}
// ---- The shared store's fallbacks exist (20 Nov 2026: Got it was silently lost because super.markNoticesSeen wasn't there) ----
{
  const src = fs.readFileSync(new URL('../js/store.js', import.meta.url), 'utf8');
  const shared = src.slice(src.indexOf('export class SupabaseStore'));
  const parent = Object.getPrototypeOf(SupabaseStore.prototype);
  const missing = [...new Set([...shared.matchAll(/super\.(\w+)\(/g)].map((m) => m[1]))].filter((m) => typeof parent[m] !== 'function');
  const own = [...new Set([...shared.matchAll(/this\.(my\w+)\(/g)].map((m) => m[1]))].filter((m) => typeof SupabaseStore.prototype[m] !== 'function');
  check('every fallback the shared store calls on its parent exists', missing.length === 0 && own.length === 0);
  // Lesson L-011 (22 Nov 2026): the app called store methods that only the demo store had. Every call the app makes must exist live.
  const { LocalStore } = await import('../js/store.js');
  const appSrc = fs.readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
  const called = [...new Set([...appSrc.matchAll(/app\.store\.(\w+)\(/g)].map((m) => m[1]))];
  const notLive = called.filter((m) => typeof SupabaseStore.prototype[m] !== 'function');
  const LIVE_ONLY = ['changePassword'];   // only offered when signed in
  const notDemo = called.filter((m) => typeof LocalStore.prototype[m] !== 'function' && !LIVE_ONLY.includes(m));
  check(`every store method the app calls exists in the live app and in demo mode${notLive.length || notDemo.length ? ` (missing live: ${notLive.join(', ') || 'none'}; demo: ${notDemo.join(', ') || 'none'})` : ''}`, called.length > 40 && notLive.length === 0 && notDemo.length === 0);
  if (missing.length || own.length) console.log('  missing:', [...missing, ...own].join(', '));
}

// ---- Voice-to-Laptop Bridge, phase 3 (decision 0073): caps, checkpoints, pause-with-Allow, big builds ----
{
  // The test database has no pgcrypto: a stand-in crypt() that accepts the secret 's'.
  await db.exec(`reset role; create schema if not exists extensions;
    create or replace function extensions.crypt(p text, h text) returns text language sql as $$ select case when p = 's' then h else 'no' end $$;
    insert into bridge_devices(device, label, secret_hash) values ('lap', 'Laptop', 'h') on conflict do nothing;
    delete from bridge_jobs; delete from bridge_job_log; update bridge_control set paused = false, max_jobs_per_day = 20, max_minutes_per_day = 300;`);
  const one = async (q, p) => (await db.query(q, p)).rows[0];
  const claim = async () => (await db.query(`select id, code, resume_count, checkpoint from bridge_claim_job('lap','s')`)).rows[0];
  const code1 = (await one(`select bridge_enqueue(null, 'ping', 'ping') c`)).c;
  const j1 = await claim();
  check('bridge: the laptop claims a queued job', j1?.code === code1);
  check('bridge: a checkpoint is recorded for the running job', (await one(`select bridge_checkpoint('lap','s',$1,'step 1: schema','tables made','abc123') ok`, [j1.id])).ok === true);
  await db.query(`select bridge_finish_job('lap','s',$1,'timed_out', null, 'out of turns')`, [j1.id]);
  const p1 = await one(`select status, held_reason from bridge_jobs where id=$1`, [j1.id]);
  check('bridge: out of time after a checkpoint pauses the job instead of killing it', p1.status === 'paused' && /step 1: schema/.test(p1.held_reason));
  const allowed = (await one(`select bridge_allow($1, 90) a`, [code1])).a;
  const j1b = await claim();
  check('bridge: Allow carries a paused job on from its checkpoint, with more minutes', /carries on from "step 1: schema"/.test(allowed) && /90 minutes/.test(allowed) && j1b?.resume_count === 1 && j1b.checkpoint.step === 'step 1: schema');
  await db.query(`select bridge_finish_job('lap','s',$1,'done','built')`, [j1b.id]);
  const code2 = (await one(`select bridge_enqueue(null, 'ping', 'ping') c`)).c; const j2 = await claim();
  await db.query(`select bridge_finish_job('lap','s',$1,'timed_out')`, [j2.id]);
  check('bridge: out of time with no checkpoint is still timed out', (await one(`select status from bridge_jobs where id=$1`, [j2.id])).status === 'timed_out');
  const big = (await one(`select bridge_enqueue(null, 'a big build', 'ping', 'voice', false, 'Mike', 45, 80, true, 120) c`)).c;
  check('bridge: a big build waits for Mike to approve its budget', (await one(`select status, max_minutes from bridge_jobs where code=$1`, [big])).status === 'awaiting_allow');
  let bad = false; try { await db.query(`select bridge_enqueue(null, 'big', 'ping', 'voice', false, 'Mike', 45, 80, true, null)`); } catch { bad = true; }
  check('bridge: a big build has to say how long it will take', bad);
  await db.query(`select bridge_caps(2, 300)`);
  const code3 = (await one(`select bridge_enqueue(null, 'ping', 'ping') c`)).c;
  check('bridge: over the daily job cap, a new job waits', !(await claim()) && (await one(`select over_cap from bridge_status()`)).over_cap === true);
  await db.query(`select bridge_allow($1)`, [big]);
  const jb = await claim();
  check('bridge: a big build Mike approved still goes when over the cap', jb?.code === big);
  await db.query(`select bridge_finish_job('lap','s',$1,'done')`, [jb.id]);
  check('bridge: the rest waits until tomorrow, and the status says why', !(await claim()) && (await one(`select status from bridge_jobs where code=$1`, [code3])).status === 'queued');
  check('bridge: the wrong secret can’t checkpoint', (await one(`select bridge_checkpoint('lap','x',$1,'step') ok`, [jb.id])).ok === false);
  // ---- Phase 4: shared notes (decision 0076) ----
  { // A voice build's outcome reaches Alf, even with the longest hold reason (decision 0093)
    const { alfNote, ALF_NOTE } = await import('../tools/build-queue.mjs');
    const body = alfNote({ id: 'r1', status: 'held', held_reason: 'x'.repeat(3000), run_url: 'https://x/run/1' });
    const id = (await one(`select bridge_note($1, $2, $3, $4, $5, $6) id`, [ALF_NOTE.p_kind, ALF_NOTE.p_topics, body, ALF_NOTE.p_source, ALF_NOTE.p_stated_by, 'r1'])).id;
    check('a held voice build is posted to Alf on the bridge, even with a long reason (0093)', !!id && (await one(`select topics from bridge_notes where id = $1`, [id])).topics.includes('alf'));
    await db.query(`delete from bridge_notes where id = $1`, [id]); // keep the topic tests below exact
  }
  const n1 = (await one(`select bridge_note('decision', array['STB',' stb '], 'Caps stay at 20 jobs and 300 minutes a day', 'voice') id`)).id;
  await one(`select bridge_note('status', array['cars'], 'Watching three EVs on Trade Me', 'schedule') id`);
  check('bridge: a note is stored with tidy topics', (await one(`select topics from bridge_notes where id=$1`, [n1])).topics.join() === 'stb');
  check('bridge: status notes expire on their own; decisions stay', (await one(`select count(*)::int n from bridge_notes where kind='status' and expires_at is not null`)).n === 1 && (await one(`select expires_at from bridge_notes where id=$1`, [n1])).expires_at === null);
  check('bridge: reading by topic gives only that topic', (await db.query(`select * from bridge_notes_for(array['STB'])`)).rows.length === 1);
  const n2 = (await one(`select bridge_note('decision', array['stb'], 'Caps now 25 jobs a day', 'chat', 'Mike', null, $1::uuid) id`, [n1])).id;
  check('bridge: a newer note retires the one it supersedes', (await db.query(`select id from bridge_notes_for(array['stb'])`)).rows.map((r) => r.id).join() === n2);
  await db.query(`select bridge_caps(20, 300)`); await db.exec(`delete from bridge_jobs where status in ('queued', 'awaiting_allow')`);
  const jn = (await one(`select bridge_enqueue('sandbox', 'make a file', 'claude') c`)).c; const jj = await claim();
  await db.query(`select bridge_finish_job('lap','s',$1,'done','Made hello.md')`, [jj.id]);
  check('bridge: a laptop job’s result becomes a note everyone can read', (await db.query(`select body, ref from bridge_notes_for(array['sandbox'])`)).rows[0]?.ref === jn);
  await db.query(`select bridge_caps(50, 5000)`);
  const jp = (await one(`select bridge_enqueue('sandbox', 'two steps', 'claude') c`)).c; const jq = await claim();
  await db.query(`select bridge_checkpoint('lap','s',$1,'Step 1')`, [jq.id]); await db.query(`select bridge_finish_job('lap','s',$1,'timed_out','Got to step 1')`, [jq.id]);
  await db.query(`select bridge_allow($1)`, [jp]); const jr = await claim(); await db.query(`select bridge_finish_job('lap','s',$1,'done','Both steps done')`, [jr.id]);
  check('bridge: a job paused then finished leaves one live note, its latest', (await db.query(`select body from bridge_notes_for(array['sandbox']) where ref = $1`, [jp])).rows.map((r) => r.body).join() === 'done: Both steps done');
  // ---- Cloud lane (decision 0081) ----
  const cloud = async () => (await db.query(`select id, code, device from bridge_claim_cloud()`)).rows[0];
  const cj = (await one(`select bridge_enqueue('cloud:web', 'look up the council rubbish days', 'claude') c`)).c;
  check('cloud lane: a cloud: target is queued for the cloud', (await one(`select runs_on from bridge_jobs where code=$1`, [cj])).runs_on === 'cloud');
  let badCloud = false; try { await db.query(`select bridge_enqueue('cloud:somewhere', 'x x', 'claude')`); } catch { badCloud = true; }
  check('cloud lane: an unknown cloud target is refused', badCloud);
  const lj = (await one(`select bridge_enqueue('sandbox', 'make a file', 'claude') c`)).c;
  check('cloud lane: laptop jobs still go to the laptop while a cloud device exists', (await one(`select runs_on from bridge_jobs where code=$1`, [lj])).runs_on === 'laptop');
  const lc = await claim();
  check('cloud lane: the laptop never claims a cloud job', lc?.code === lj);
  const cc = await cloud();
  check('cloud lane: the cloud runner claims the cloud job while the laptop is busy (one at a time per lane)', cc?.code === cj && cc.device === 'cloud');
  check('cloud lane: the cloud runner never claims a laptop job', !(await cloud()));
  check('cloud lane: a cloud checkpoint is recorded', (await one(`select bridge_cloud_checkpoint($1, 'step 1: found the page') ok`, [cc.id])).ok === true);
  await db.query(`select bridge_pause(true, 'test')`);
  check('cloud lane: the kill switch stops the running cloud job at its next step', (await one(`select bridge_cloud_should_stop($1) s`, [cc.id])).s === 'paused');
  await db.query(`select bridge_pause(false)`);
  check('cloud lane: carry on when nothing says stop', (await one(`select bridge_cloud_should_stop($1) s`, [cc.id])).s === '');
  await db.query(`select bridge_cloud_finish($1, 'done', 'Rubbish is Tuesday')`, [cc.id]);
  const cn = (await db.query(`select body, source from bridge_notes_for(array['cloud']) where ref = $1`, [cj])).rows[0];
  check('cloud lane: a cloud job’s result becomes a shared note', cn?.body === 'done: Rubbish is Tuesday' && cn.source === 'schedule');
  await db.query(`select bridge_finish_job('lap','s',$1,'done','made it')`, [lc.id]);
  const hj = (await one(`select bridge_enqueue('cloud:stb-runs', 'check a file on the laptop', 'claude') c`)).c; const hc = await cloud();
  check('cloud lane: a job that needs the laptop is handed back, not failed', /Moved to the laptop \(queued\)/.test((await one(`select bridge_reroute($1, 'laptop', 'needs local files') r`, [hj])).r));
  check('cloud lane: the laptop then picks it up', (await claim())?.code === hj && hc?.code === hj);
  await db.exec(`delete from bridge_jobs where status in ('queued','running')`);
  await db.query(`select bridge_cloud_caps(1, 120)`);
  await db.query(`select bridge_enqueue('cloud:web', 'second cloud job today', 'claude')`);
  check('cloud lane: over its own daily limit, a cloud job waits', !(await cloud()) && (await one(`select over_cap from bridge_status() where device = 'cloud'`)).over_cap === true);
  check('cloud lane: the laptop row is not over cap because of the cloud lane', (await one(`select over_cap from bridge_status() where device = 'lap'`)).over_cap === false);
  await db.query(`select bridge_cloud_caps(8, 120)`); await db.exec(`delete from bridge_jobs where status in ('queued','running')`);
  // ---- Alf runs point: number registry and dispatch (decision 0086, lesson L-019) ----
  {
    const n1 = (await one(`select bridge_reserve_number('stb-decision', 'ollie', 'First test record') n`)).n;
    const n2 = (await one(`select bridge_reserve_number('stb-decision', 'simon', 'Second test record') n`)).n;
    check('registry: two sessions asking at once get different numbers, after the ones already taken (0086)', n1 === '0087' && n2 === '0088');
    check('registry: a lesson number keeps its own series and format', (await one(`select bridge_reserve_number('stb-lesson', 'stan', 'Test lesson') n`)).n === 'L-020');
    check('registry: a number written without reserving is jumped over, never handed out again', (await one(`select bridge_reserve_number('stb-decision', 'stan', 'Third', null, 95) n`)).n === '0096');
    await db.query(`select bridge_number_mark('stb-decision', 88, 'abandoned')`);
    check('registry: a dropped number is never re-issued', (await one(`select bridge_reserve_number('stb-decision', 'stan', 'Fourth') n`)).n === '0097');
    let unk = false; try { await db.query(`select bridge_reserve_number('ollie-decision', 'ollie', 'x x x')`); } catch (e) { unk = /Ask Alf/.test(e.message); }
    check('registry: an unknown series is refused until Alf adds it', unk);
    check('registry: Alf adds a series from the highest number in use', /next is D65/.test((await one(`select bridge_number_series_add('simon-decision', 'Simon decision', 'simon', 64, 'D', 2) r`)).r));
    let noPlan = false; try { await db.query(`select bridge_dispatch('stan', 'Tidy the runbook', 'Tidy wording in docs/runbook.md', 2, '')`); } catch { noPlan = true; }
    check('dispatch: a job with no plan item is refused (not in the plan means Mike first)', noPlan);
    const d1 = (await one(`select bridge_dispatch('stan', 'Tidy the runbook headings', 'Tidy the headings in docs/runbook.md on a branch, draft PR', 2, 'note 54dca7de', array['stb-decision']) r`)).r;
    const j1 = await one(`select code, status, tier, runs_on, numbers from bridge_jobs where title = 'Tidy the runbook headings'`);
    check('dispatch: an in-plan tier 2 job is queued in the build’s own lane with its number reserved', j1.status === 'queued' && j1.runs_on === 'stan' && j1.numbers[0].number === '0098' && d1.startsWith(j1.code));
    check('dispatch: the build sees it in its inbox and in its start-of-session notes', (await db.query(`select * from bridge_inbox('stan')`)).rows.length === 1
      && (await db.query(`select body from bridge_notes_for(array['stan']) where ref = $1`, [j1.code])).rows[0]?.body.startsWith('DISPATCH'));
    check('dispatch: another build’s runner can’t take it', (await db.query(`select * from bridge_claim_build('ollie')`)).rows.length === 0);
    const c1 = (await db.query(`select id, code from bridge_claim_build('stan', 'actions')`)).rows[0];
    check('dispatch: the build’s runner claims it', c1?.code === j1.code);
    check('dispatch: one at a time per build', (await db.query(`select bridge_dispatch('stan', 'Second tidy', 'Tidy docs/voice-builds.md headings', 1, 'note 54dca7de')`)) && (await db.query(`select * from bridge_claim_build('stan')`)).rows.length === 0);
    await db.query(`select bridge_build_finish($1, 'done', 'Draft PR #9 tidies the runbook headings', null, 'bridge/x')`, [c1.id]);
    check('dispatch: the result goes to Alf as a note by itself', /^Stan to Alf, job .* done: Draft PR #9/.test((await one(`select body from bridge_notes_for(array['alf']) where ref = $1`, [c1.code])).body));
    const d3 = (await one(`select bridge_dispatch('ollie', 'Switch on the reminder', 'Rotate the Resend key and make it live for Lisa', 2, 'note d068ef9c') r`)).r;
    const j3 = await one(`select code, status, tier from bridge_jobs where title = 'Switch on the reminder'`);
    check('dispatch: wording about keys or going live raises a job to tier 3, whatever tier Alf gave it', j3.tier === 3 && j3.status === 'awaiting_allow' && /waits for Mike/.test(d3));
    check('dispatch: a tier 3 job puts a FOR MIKE note to Alf', (await one(`select body from bridge_notes_for(array['alf']) where ref = $1`, [j3.code])).body.startsWith('FOR MIKE'));
    check('dispatch: a tier 3 job is never claimed before Mike allows it', (await db.query(`select * from bridge_claim_build('ollie')`)).rows.length === 0);
    check('dispatch: plain planning words stay tier 1', (await one(`select bridge__risk_tier('Write a plan for the new hub layout and post it to Alf') t`)).t === 1);
    await db.query(`update bridge_jobs set created_at = now() - interval '8 days' where code = $1`, [j3.code]);
    await db.query(`select * from bridge_claim_build('ollie')`);
    check('dispatch: unanswered for 7 days means no', (await one(`select status from bridge_jobs where code = $1`, [j3.code])).status === 'cancelled');
    await db.query(`select bridge_pause(true)`);
    await db.exec(`delete from bridge_jobs where status = 'queued'`);
    await db.query(`select bridge_dispatch('simon', 'Count drafts', 'Count reply drafts kept this week and report', 1, 'note 915bbc45')`);
    check('dispatch: the kill switch stops every build lane', (await db.query(`select * from bridge_claim_build('simon')`)).rows.length === 0);
    await db.query(`select bridge_pause(false)`);
    const audit = (await db.query(`select * from bridge_dispatch_audit()`)).rows;
    check('dispatch: the audit lists every dispatch with its tier, plan item and numbers', audit.length === 3 && audit.some((a) => a.numbers === '0098' && a.plan_ref === 'note 54dca7de'));
    // ---- A base branch for a lane job (decision 0105) ----
    check('base branch: one bridge_enqueue and one bridge_dispatch after the schema ran twice (no ambiguous calls)',
      (await one(`select count(*)::int n from pg_proc where proname = 'bridge_enqueue'`)).n === 1 && (await one(`select count(*)::int n from pg_proc where proname = 'bridge_dispatch'`)).n === 1);
    const b1 = (await one(`select bridge_dispatch('stan', 'Step two of the hub', 'Build step two on step one', 2, 'note 2697ece2', '{}', 'Alf', 45, 'bridge/AB12CD') r`)).r;
    const bj = await one(`select code, base_branch from bridge_jobs where title = 'Step two of the hub'`);
    check('base branch: bridge_dispatch keeps the base branch as its last argument, and says so', bj.base_branch === 'bridge/AB12CD' && /on bridge\/AB12CD/.test(b1));
    await db.query(`select bridge_dispatch(p_build => 'ollie', p_title => 'Step three', p_request => 'Build step three', p_tier => 1, p_plan_ref => 'note 2697ece2', p_base_branch => 'claude/hub-step-2.v1')`);
    check('base branch: named arguments work', (await one(`select base_branch from bridge_jobs where title = 'Step three'`)).base_branch === 'claude/hub-step-2.v1');
    await db.query(`select bridge_dispatch('simon', 'No base', 'Count drafts again', 1, 'note 915bbc45')`);
    check('base branch: old calls without it still work, and leave it empty', (await one(`select base_branch from bridge_jobs where title = 'No base'`)).base_branch === null);
    const ec = (await one(`select bridge_enqueue('cloud:stb-runs', 'stack on a voice build', 'claude', 'chat', false, 'Mike', 45, 80, false, null, 'voice-build/0f8fad5b-d9cb-469f-a165-70867728950e') c`)).c;
    check('base branch: bridge_enqueue takes it too, and blank means none', (await one(`select base_branch from bridge_jobs where code = $1`, [ec])).base_branch === 'voice-build/0f8fad5b-d9cb-469f-a165-70867728950e'
      && (await one(`select base_branch from bridge_jobs where code = $1`, [(await one(`select bridge_enqueue('cloud:web', 'plain web job', p_base_branch => '  ') c`)).c])).base_branch === null);
    let refused = 0; const badNames = ['main', 'bridge/AB12C', 'bridge/AB12CDE', 'bridge/../main', 'claude/..', 'claude/a..b', 'claude/-x', 'claude/a b', 'claude/a/b', 'refs/heads/main', '-bridge/AB12CD', 'claude/x.lock', 'voice-build/123', 'voice-build/0F8FAD5B-D9CB-469F-A165-70867728950E', 'claude/a;rm', 'claude/a\nb', 'claude/' + 'a'.repeat(100)];
    for (const n of badNames) { try { await db.query(`select bridge_dispatch('stan', 'Bad base', 'x x x', 1, 'note x', '{}', 'Alf', 45, $1)`, [n]); } catch { refused++; } }
    check(`base branch: names the lane won't use are refused by the database (${refused}/${badNames.length})`, refused === badNames.length);
    let direct = false; try { await db.query(`update bridge_jobs set base_branch = 'bridge/../x' where code = $1`, [ec]); } catch { direct = true; }
    check('base branch: the table refuses a bad name written directly', direct);
    check('base branch: the claim hands the lane the base branch', (await one(`select base_branch from bridge_claim_build('stan', 'actions')`))?.base_branch === 'bridge/AB12CD');
    check('base branch: the new functions are server only (lesson L-015)',
      !(await one(`select has_function_privilege('authenticated', 'public.bridge_enqueue(text,text,text,text,boolean,text,int,int,boolean,int,text)', 'execute') p`)).p
      && !(await one(`select has_function_privilege('authenticated', 'public.bridge_dispatch(text,text,text,int,text,text[],text,int,text)', 'execute') p`)).p);
    await db.exec(`delete from bridge_jobs where build is not null or code = '${ec}'; delete from bridge_jobs where target = 'cloud:web' and request = 'plain web job';`);
    // ---- Codex jobs (recorded in the schema 17 Dec 2026, lesson L-023): laptop only, a target the laptop reported ----
    const codexRefused = async (q) => { try { await db.query(q); return false; } catch { return true; } };
    const oldInfo = (await one(`select info from bridge_devices where device = 'lap'`)).info;
    await db.exec(`update bridge_devices set info = info - 'codex_targets' where device = 'lap'`);
    check('codex: refused when no device has reported codex_targets', await codexRefused(`select bridge_enqueue('stb-runs', 'review the change', 'codex')`));
    await db.exec(`update bridge_devices set info = info || '{"codex_targets": ["stb-runs"]}'::jsonb, last_seen = now() where device = 'lap'`);
    const cx = (await one(`select bridge_enqueue('stb-runs', 'review the change', 'codex') c`)).c;
    const cxj = await one(`select status, job_type, runs_on, base_branch, (select detail from bridge_job_log where job_id = bridge_jobs.id) detail from bridge_jobs where code = $1`, [cx]);
    check('codex: a target the laptop reported is queued on the laptop, its log line carries [codex], and no base branch is stored null',
      cxj.status === 'queued' && cxj.job_type === 'codex' && cxj.runs_on === 'laptop' && /^\[codex\] /.test(cxj.detail) && cxj.base_branch === null);
    check('codex: an unknown target is refused', await codexRefused(`select bridge_enqueue('somewhere-else', 'review the change', 'codex')`));
    check('codex: a job whose lane is not the laptop is refused', await codexRefused(`select bridge_enqueue('cloud:stb-runs', 'review the change', 'codex')`));
    let noTarget = false; try { await db.query(`insert into bridge_jobs (job_type, request) values ('codex', 'no target here')`); } catch { noTarget = true; }
    check('codex: a codex job with no target is refused by bridge_jobs_check', noTarget);
    await db.exec(`delete from bridge_jobs where job_type = 'codex'`);
    await db.query(`update bridge_devices set info = $1 where device = 'lap'`, [oldInfo]);
    // The proposed SQL for Alf (supabase/proposed-for-alf): the dry runs change nothing; applied, rollback then apply
    // come back to the schema's own state.
    const prop = fs.readFileSync('supabase/proposed-for-alf/0105-lane-base-branch.sql', 'utf8');
    const back = fs.readFileSync('supabase/proposed-for-alf/0105-lane-base-branch-rollback.sql', 'utf8');
    // bridge_enqueue must be the same text in schema.sql and the proposed files, or the next file to re-create it
    // overwrites changes made elsewhere (lesson L-023).
    const enqueueDefs = (t) => (t.match(/create or replace function public\.bridge_enqueue\([\s\S]*?end \$\$;/g) || []).map((d) => d.replace(/\s+/g, ' '));
    const schemaDefs = enqueueDefs(fs.readFileSync('sql/schema.sql', 'utf8'));
    check('proposed SQL: bridge_enqueue in the 11-argument file is the same as the newest one in schema.sql',
      enqueueDefs(prop).length === 1 && enqueueDefs(prop)[0] === schemaDefs[schemaDefs.length - 1]);
    check('proposed SQL: bridge_enqueue in the rollback file is the same as the 10-argument one in schema.sql',
      enqueueDefs(back).length === 1 && enqueueDefs(back)[0] === schemaDefs[schemaDefs.length - 2]);
    check('proposed SQL: both proposed bridge_enqueue definitions keep the codex branch and tag', [prop, back].every((f) => /elsif p_job_type = 'codex'/.test(f) && /\[codex\] /.test(f)));
    const apply = (f) => f.replace(/\nrollback;[^\n]*\n?$/i, '\ncommit;\n');
    check('proposed SQL: both files end in a ROLLBACK dry run', /\nrollback;[^\n]*\n?$/i.test(prop) && /\nrollback;[^\n]*\n?$/i.test(back));
    await db.exec(back);
    check('proposed SQL: the rollback dry run changes nothing', (await one(`select count(*)::int n from information_schema.columns where table_name = 'bridge_jobs' and column_name = 'base_branch'`)).n === 1);
    await db.exec(apply(back));
    const sig = async (fn) => (await one(`select pronargs::int n from pg_proc where proname = $1`, [fn])).n;
    check('proposed SQL: the rollback puts back the 10- and 8-argument functions and removes the column',
      await sig('bridge_enqueue') === 10 && await sig('bridge_dispatch') === 8
      && (await one(`select count(*)::int n from information_schema.columns where table_name = 'bridge_jobs' and column_name = 'base_branch'`)).n === 0);
    await db.exec(prop);
    check('proposed SQL: the dry run changes nothing', await sig('bridge_enqueue') === 10);
    await db.exec(apply(prop));
    check('proposed SQL: applied, it gives the 11- and 9-argument functions and the column back',
      await sig('bridge_enqueue') === 11 && await sig('bridge_dispatch') === 9 && (await one(`select bridge_enqueue('cloud:web', 'after the apply') c`)).c.length === 6);
    await db.exec(`delete from bridge_jobs where request = 'after the apply'`);
    await db.exec(`delete from bridge_jobs where build is not null`);
  }
  // ---- Phase 5: tidy-up and weighting (decision 0077) ----
  await db.exec(`delete from bridge_notes`);
  const st = async (body, src, at) => { const id = (await one(`select bridge_note('status', array['cars'], $1, $2) id`, [body, src])).id; if (at) await db.query(`update bridge_notes set created_at = $2 where id = $1`, [id, at]); return id; };
  await st('Watching three electric cars on Trade Me under budget', 'schedule', new Date(Date.now() - 2 * 864e5).toISOString());
  const s2 = await st('Watching three electric cars on Trade Me under budget today', 'voice');
  const live = (await db.query(`select * from bridge_notes_for(array['cars'])`)).rows;
  check('bridge: a near-duplicate replaces the older note instead of piling up (0077)', live.length === 1 && live[0].id === s2 && live[0].repeats === 1);
  check('bridge: a repeat on another day reinforces its weight', Number(live[0].weight) > 1.9);
  await st('Watching three electric cars on Trade Me under budget today again', 'voice');
  const w = Number((await db.query(`select * from bridge_notes_for(array['cars'])`)).rows[0].weight);
  check('bridge: the same session the same day doesn’t add weight (a burst isn’t priority)', w > 1.9 && w < 2.1);
  await st('Simon stage three is next after the bridge', 'chat');
  check('bridge: a different note on the same topic stays separate', (await db.query(`select * from bridge_notes_for(array['cars'])`)).rows.length === 2);
  const d1 = (await one(`select bridge_note('decision', array['bridge'], 'Caps stay at twenty jobs a day', 'chat') id`)).id;
  const d2 = (await one(`select bridge_note('decision', array['bridge'], 'Caps stay at twenty jobs a day', 'voice') id`)).id;
  check('bridge: decisions are never merged or weighted', (await db.query(`select * from bridge_notes_for(array['bridge']) where kind = 'decision'`)).rows.length === 2);
  await db.query(`select bridge_note_flag($1, $2, 'same rule twice')`, [d1, d2]);
  check('bridge: a clash is flagged on both and read first, for Mike', (await db.query(`select flag from bridge_notes_for(array['bridge'])`)).rows.slice(0, 2).every((r) => /Clashes with/.test(r.flag)));
  await db.query(`update bridge_notes set created_at = now() - interval '28 days', reinforced_at = null where kind = 'status'`);
  check('bridge: weight fades by half every 14 days unless repeated', (await db.query(`select weight from bridge_notes_for(array['cars']) order by weight desc limit 1`)).rows[0].weight < 0.6);
  // ---- Phase 6: backups and rollback (decision 0078) ----
  await db.exec(`delete from bridge_notes`);
  const a = (await one(`select bridge_note('status', array['cars'], 'Watching three electric cars on Trade Me under budget', 'schedule') id`)).id;
  await db.query(`update bridge_notes set created_at = now() - interval '2 days' where id = $1`, [a]);
  const b = (await one(`select bridge_note('status', array['cars'], 'Watching three electric cars on Trade Me under budget today', 'voice') id`)).id;
  check('bridge: every version of a note is kept (0078)', (await db.query(`select * from bridge_note_versions($1)`, [a])).rows.length >= 3);
  check('bridge: a merge can be undone: the merged note comes back', /1 note/.test((await one(`select bridge_note_unmerge($1) r`, [b])).r) && (await db.query(`select * from bridge_notes_for(array['cars'])`)).rows.length === 2);
  await db.query(`select bridge_note_retire($1, 'by mistake')`, [b]);
  check('bridge: a retired note can be restored to its last version', (await one(`select bridge_note_restore($1) r`, [b])).r === 'Restored' && (await db.query(`select * from bridge_notes_for(array['cars']) where id = $1`, [b])).rows.length === 1);
  const bk = (await one(`select bridge_backup_export('lap', 's') b`)).b;
  check('bridge: the laptop’s copy has the notes, jobs, log and controls', bk && bk.notes.length >= 2 && Array.isArray(bk.jobs) && bk.control && bk.version === 1);
  check('bridge: the copy needs the laptop’s secret', (await one(`select bridge_backup_export('lap', 'x') b`)).b === null);
  await db.query(`update bridge_notes_history set at = now() - interval '200 days' where note_id = $1`, [a]);
  await db.query(`select bridge__prune()`);
  check('bridge: history older than 180 days expires', (await db.query(`select * from bridge_note_versions($1)`, [a])).rows.length === 0);
  // ---- Nightly backup to Google Drive (decision 0079) ----
  await db.exec(`create or replace function extensions.gen_salt(t text) returns text language sql as $$ select 'h2' $$;`);
  await db.exec(`create or replace function extensions.crypt(p text, h text) returns text language sql as $$ select case when p in ('s', 'gdrive-secret-gdrive-secret-gdrive-secret-1') then h else 'no' end $$;`);
  const sec = 'gdrive-secret-gdrive-secret-gdrive-secret-1';
  check('backup: enrolling without an open window is refused (0079)', (await one(`select bridge_enrol('gdrive-backup', $1) ok`, [sec])).ok === false);
  await db.query(`select bridge_open_enrolment('gdrive-backup', 30)`);
  check('backup: a short secret is refused', (await one(`select bridge_enrol('gdrive-backup', 'short') ok`)).ok === false);
  check('backup: the device enrols once inside the window', (await one(`select bridge_enrol('gdrive-backup', $1) ok`, [sec])).ok === true);
  check('backup: and the window closes behind it', (await one(`select bridge_enrol('gdrive-backup', $1) ok`, [sec])).ok === false);
  const full = (await one(`select stb_backup_export('gdrive-backup', $1) b`, [sec])).b;
  check('backup: the copy has every table in the app (runs, ticks, people)', full && full.version === 1 && Array.isArray(full.tables.runs) && full.tables.runs.length >= 1 && Array.isArray(full.tables.tap_events) && 'members' in full.tables);
  check('backup: the copy needs the device’s secret', (await one(`select stb_backup_export('gdrive-backup', 'nope') b`)).b === null);
  // Photo copies and the size watch (decision 0080)
  check('photos: the device records what it saved in Drive (0080)', (await one(`select photo_copied('gdrive-backup', $1, '[{"bucket":"delivery-photos","name":"r1/a.jpg","size":"1200","drive_file_id":"d1"}]'::jsonb) n`, [sec])).n === 1);
  check('photos: not without its secret', (await one(`select photo_copied('gdrive-backup', 'nope', '[]'::jsonb) n`)).n === -1);
  const use = (await db.query(`select * from stb_usage()`)).rows;
  check('size watch: database and photo storage against the free plan’s limits, with the Drive count', use.length === 2 && use.find((u) => u.what === 'database').limit_bytes == 524288000 && use[0].photos_in_drive === 1);
  // ---- Lisa's Claude on the bridge (decision 0085) ----
  const lk = 'lisa-connector-key-lisa-connector-key-1';
  await db.exec(`create or replace function extensions.crypt(p text, h text) returns text language sql as $$ select case when p in ('s', 'gdrive-secret-gdrive-secret-gdrive-secret-1', 'lisa-connector-key-lisa-connector-key-1') then h else 'no' end $$;`);
  await db.exec(`delete from bridge_notes`);
  await db.query(`select bridge_note('decision', array['alf','ollie'], 'Ollie keeps the family guide look as it is', 'chat')`);
  await db.query(`select bridge_note('fact', array['lisa'], 'Lisa leads the Ollie design workshop', 'chat')`);
  await db.query(`select bridge_note('result', array['alf','stan'], 'Stan runs report with RouteSmart detail', 'chat', 'Stan')`);
  await db.query(`select bridge_note('status', array['alf','simon','ollie'], 'Simon mail sync for the inboxes', 'chat', 'Simon')`);
  await db.query(`select bridge_note('fact', array['cars'], 'Watching electric cars', 'chat')`);
  check('lisa: before her key is enrolled, nothing can be read (0085)', (await db.query(`select * from bridge_lisa_notes($1)`, [lk])).rows.length === 0);
  check('lisa: enrolling without an open window is refused', (await one(`select bridge_guest_enrol('lisa', $1) ok`, [lk])).ok === false);
  await db.query(`select bridge_guest_open_enrolment('lisa', 30)`);
  check('lisa: a short key is refused', (await one(`select bridge_guest_enrol('lisa', 'short') ok`)).ok === false);
  check('lisa: the connector enrols its key once inside the window, and the window closes', (await one(`select bridge_guest_enrol('lisa', $1) ok`, [lk])).ok === true && (await one(`select bridge_guest_enrol('lisa', $1) ok`, [lk])).ok === false);
  const lr = (await db.query(`select * from bridge_lisa_notes($1)`, [lk])).rows;
  check('lisa: she reads notes under lisa, alf and ollie', lr.length === 2 && lr.some((r) => /family guide/.test(r.body)) && lr.some((r) => /workshop/.test(r.body)));
  check('lisa: notes that also carry Stan or Simon topics are kept apart, and other topics are not hers', !lr.some((r) => /RouteSmart|mail sync|cars/.test(r.body)));
  check('lisa: she can narrow to one of her topics', (await db.query(`select * from bridge_lisa_notes($1, array['lisa'])`, [lk])).rows.length === 1);
  check('lisa: asking for a topic that isn’t hers doesn’t widen what she reads', !(await db.query(`select * from bridge_lisa_notes($1, array['stan','cars'])`, [lk])).rows.some((r) => /RouteSmart|cars/.test(r.body)));
  check('lisa: a wrong key reads nothing', (await db.query(`select * from bridge_lisa_notes('wrong-key-wrong-key-wrong-key-wrong-1')`)).rows.length === 0);
  const ln = (await one(`select bridge_lisa_note($1, 'Ollie', 'Please make the hub buttons bigger for Mum', 'status', 'workshop') id`, [lk])).id;
  const lrow = await one(`select topics, stated_by, kind, ref from bridge_notes where id = $1`, [ln]);
  check('lisa: her note is always tagged lisa plus her topic, and stated by Lisa', lrow.topics.slice().sort().join() === 'lisa,ollie' && lrow.stated_by === 'Lisa' && lrow.kind === 'status' && lrow.ref === 'workshop');
  const refused = async (q, args) => { try { await db.query(q, args); return false; } catch { return true; } };
  check('lisa: she can’t post with a wrong key', await refused(`select bridge_lisa_note('wrong-key-wrong-key-wrong-key-wrong-1', 'ollie', 'hello there')`));
  check('lisa: she can’t post a decision', await refused(`select bridge_lisa_note($1, 'ollie', 'We are doing this now', 'decision')`, [lk]));
  check('lisa: she can’t post into Stan, Simon or mail topics, or as a claim', await refused(`select bridge_lisa_note($1, 'stan', 'hello there')`, [lk]) && await refused(`select bridge_lisa_note($1, 'simon', 'hello there')`, [lk]) && await refused(`select bridge_lisa_note($1, 'claim', 'hello there')`, [lk]));
  check('lisa: a topic must be one word', await refused(`select bridge_lisa_note($1, 'two words', 'hello there')`, [lk]));
  await db.exec(`reset role`);
  const priv = async (fn) => (await one(`select has_function_privilege('authenticated', $1, 'execute') p`, [fn])).p;
  check('lisa: family logins can’t call her tools or open enrolment (L-015)', !(await priv('public.bridge_lisa_notes(text,text[],int)')) && !(await priv('public.bridge_lisa_note(text,text,text,text,text)')) && !(await priv('public.bridge_guest_open_enrolment(text,int)')) && !(await priv('public.bridge_guest_enrol(text,text)')));
  await db.exec(`set role authenticated`);
  check('lisa: family logins see no rows in the key table', (await one(`select count(*)::int n from bridge_guests`)).n === 0);
  await db.exec(`reset role`);
  await db.exec(`update bridge_guests set secret_hash = '!', enrol_open_until = null, last_used = null`);
  await db.exec(`delete from bridge_notes; delete from bridge_jobs; delete from bridge_job_log; delete from bridge_devices; update bridge_control set max_jobs_per_day = 20, max_minutes_per_day = 300; set role authenticated;`);
}

// ---- From the ideas book (decision 0075) ----
{
  await as('lisa@example.com');
  await db.query(`insert into route_setups(name, routes, created_by) values ('Mum''s Route', '{HOWICK06,HOWICK10}', 'Lisa')`);
  let blocked = false; try { await db.query(`insert into route_setups(name, routes, created_by) values ('X', '{HOWICK06}', 'Mike')`); } catch { blocked = true; }
  check('a named route is saved in your own name, not someone else’s (0075)', blocked && (await db.query(`select count(*)::int n from route_setups`)).rows[0].n === 1);
  await as('mike@example.com');
  await db.query(`insert into route_setups(name, routes, created_by) values ('Dad''s Route', '{HOWICK06}', 'Mike')`);
  await as('lisa@example.com');
  await db.query(`delete from route_setups where name = 'Dad''s Route'`);
  check('you can’t delete someone else’s named route (a dispatcher can)', (await db.query(`select count(*)::int n from route_setups where name = 'Dad''s Route'`)).rows[0].n === 1);
  await db.query(`insert into tile_notes(address_key, note, updated_by) values ('K|A|1', 'Side gate', 'Lisa')`);
  await as('mike@example.com');
  await db.query(`update tile_notes set note = 'Side gate, mind the dog', updated_by = 'Mike', updated_at = now() where address_key = 'K|A|1'`);
  check('anyone in the family can add or change a tile note, in their own name (0075)', (await db.query(`select note, updated_by from tile_notes`)).rows[0].updated_by === 'Mike');
  await db.exec(`reset role;`);
  check('tile note changes are kept in the history', (await db.query(`select count(*)::int n from dispatch_history where entity = 'tile_notes'`)).rows[0].n >= 2);
  const rid = (await db.query(`select id from runs limit 1`)).rows[0].id;
  await db.query(`delete from tap_events where run_id = $1 and line_key like 'T%'`, [rid]).catch(() => {});
  await db.query(`insert into tap_events(id,run_id,line_key,address_key,route,done,device_time) values
    (gen_random_uuid(),$1,'Tz','Tz','HOWICK06',true,'2026-01-01T03:00:00Z'), (gen_random_uuid(),$1,'Tz','Tz','HOWICK06',false,'2026-01-01T03:00:05Z')`, [rid]);
  const rt = (await db.query(`select first_tick from run_times where run_id = $1`, [rid])).rows[0];
  check('a tick undone afterwards doesn’t start the run’s clock (Zaph’s idea, 0075)', !rt || new Date(rt.first_tick) > new Date('2026-01-01T03:00:05Z'));
  await db.exec(`set role authenticated;`);
}
// ---- Late magazines (decision 0104) ----
{
  await db.exec(`reset role;`);
  const sp = (await db.query(`insert into runs(route, delivery_date, source) values ('SPECIAL1','2026-12-14','special') returning id`)).rows[0].id;
  await db.query(`insert into run_lines(run_id,line_key,seq,block,street,number,pub,qty,address_key) values ($1,'LATE|ROAD|1',1,1,'ROAD','1','WD',1,'LATE|ROAD|1')`, [sp]);
  check('a Special run’s addresses don’t join the address register under SPECIAL (0104)', (await db.query(`select count(*)::int n from addresses where address_key = 'LATE|ROAD|1'`)).rows[0].n === 0);
  await db.exec(`set role authenticated;`);
  await as('mike@example.com');
  await db.query(`insert into late_items(from_date,to_date,pub,mode,routes,lines,created_by) values ('2026-12-14','2026-12-15','WD','next_day','{HOWICK06}','[]','Mike')`);
  let bad = false; try { await db.query(`insert into late_items(from_date,to_date,pub,mode,routes,created_by) values ('2026-12-14','2026-12-17','WD','next_day','{HOWICK06}','Mike')`); } catch { bad = true; }
  check('a dispatcher marks a magazine late; next day means the next day (0104)', bad && (await db.query(`select count(*)::int n from late_items`)).rows[0].n === 1);
  bad = false; try { await db.query(`insert into late_items(from_date,to_date,pub,mode,routes,created_by) values ('2026-12-14','2026-12-14','WD','special','{HOWICK06}','Mike')`); } catch { bad = true; }
  check('a same-day late item must name its Special run', bad);
  await as('lisa@example.com');
  await db.query(`insert into late_items(from_date,to_date,pub,mode,routes,reason,created_by) values ('2026-12-14','2026-12-15','TVG','next_day','{HOWICK08}','short','Lisa')`);
  check('anyone on the list can mark a magazine late from their run, with a reason code (Mike 16 Dec)', (await db.query(`select count(*)::int n from late_items where created_by = 'Lisa'`)).rows[0].n === 1);
  bad = false; try { await db.query(`insert into late_items(from_date,to_date,pub,mode,routes,reason) values ('2026-12-14','2026-12-15','TVG','next_day','{HOWICK08}','lost')`); } catch { bad = true; }
  check('only the known reason codes', bad);
  await db.query(`update late_items set cancelled_at = now() where pub = 'TVG'`);
  check('you can undo your own', (await db.query(`select count(*)::int n from late_items where pub = 'TVG' and cancelled_at is not null`)).rows[0].n === 1);
  await db.query(`update late_items set cancelled_at = now() where pub = 'WD'`);
  await as('mike@example.com');
  check('a driver can’t undo someone else’s (a dispatcher can)', (await db.query(`select count(*)::int n from late_items where pub = 'WD' and cancelled_at is null`)).rows[0].n === 1);
  await as('mike@example.com');
}
// ---- The evening fetch stops once all five runs are in, however they were loaded (decision 0110) ----
{
  await db.exec(`reset role;`);
  const norm = (t) => t.replace(/\s+/g, ' ').trim();
  const tickDef = (t) => (t.match(/create or replace function public\.run_sheet_tick\(\)[\s\S]*?\nend \$\$;/) || [''])[0];
  const schemaTick = tickDef(fs.readFileSync('sql/schema.sql', 'utf8'));
  const prop = fs.readFileSync('supabase/proposed-for-alf/0110-tick-counts-hand-loaded-runs.sql', 'utf8');
  const back = fs.readFileSync('supabase/proposed-for-alf/0110-tick-counts-hand-loaded-runs-rollback.sql', 'utf8');
  const read = (f) => fs.readFileSync(`supabase/proposed-for-alf/0112-fetch-at-2027-and-mismatch-note${f}.sql`, 'utf8');
  const noteDef = (t) => (t.match(/create or replace function public\.run_sheet_mismatch_note\(\)[\s\S]*?execute function public\.run_sheet_mismatch_note\(\);/) || [''])[0];
  const next = read(''), undo = read('-rollback'), schema = fs.readFileSync('sql/schema.sql', 'utf8');
  check('0112: run_sheet_tick in the proposed file is the same as the one in schema.sql', schemaTick !== '' && norm(tickDef(next)) === norm(schemaTick));
  check('0112: so are the mismatch note and its trigger', noteDef(schema) !== '' && norm(noteDef(next)) === norm(noteDef(schema)));
  check('0112: the new schedule is in both, and the rollback puts back today’s', [schema, next].every((f) => f.includes("cron.schedule('run-sheet-fetch', '12,27,42,57 * * * *'")) && undo.includes("cron.schedule('run-sheet-fetch', '5,20,35,50 * * * *'"));
  check('0112: the rollback definition is today’s: auto only, first try 19:05', norm(tickDef(undo)) === norm(tickDef(back)) && /source = 'auto'/.test(undo) && /time '19:05'/.test(undo));
  check('0112: both files end in a ROLLBACK dry run and say they cover 0110', [next, undo].every((f) => /\nrollback;[^\n]*\n?$/i.test(f) && /0110/.test(f)));
  check('0110: both files end in a ROLLBACK dry run and keep the server-only grants',
    [prop, back].every((f) => /\nrollback;[^\n]*\n?$/i.test(f) && /revoke execute on function public\.run_sheet_tick\(\) from anon, authenticated/.test(f)));

  // A test copy of the tick with the clock fixed and the fetch call recorded (pg_net isn't here, and the real hour matters).
  await db.exec(`
    create table if not exists auth.users (id uuid primary key, email text);
    insert into auth.users values ('11111111-1111-1111-1111-111111111111', 'mike@example.com') on conflict do nothing;
    create table tick_calls (kind text);
    create or replace function public.run_sheet_call(p_date date, p_kind text, p_reason text default null) returns bigint language sql as $f$ insert into tick_calls values (p_kind) returning 1::bigint $f$;
    ${schemaTick.replace('run_sheet_tick()', 'run_sheet_tick_test()').replace("now() at time zone 'Pacific/Auckland'", "'2026-12-19 22:00'::timestamp")}
  `);
  const D = '2026-12-20', routes = ['HOWICK06', 'HOWICK08', 'HOWICK10', 'HOWICK11', 'HOWICK13'];
  const reset = () => db.exec(`delete from tick_calls; delete from fetch_attempts where delivery_date = '${D}'; delete from notices where from_name = 'Stan'; delete from runs where delivery_date = '${D}';`);
  const load = (route, source) => db.query(`insert into runs(route, delivery_date, source) values ($1, $2, $3)`, [route, D, source]);
  const tick = async () => (await db.query(`select run_sheet_tick_test() t`)).rows[0].t;
  const starts = async () => (await db.query(`select count(*)::int n from tick_calls where kind = 'fetch'`)).rows[0].n;

  await reset();
  for (const r of routes.slice(0, 4)) await load(r, 'auto');
  check('0110: four runs in: it carries on trying', /4 of 5 loaded, fetch started/.test(await tick()) && await starts() === 1);
  await load('HOWICK13', 'upload');
  check('0110: the fifth loaded by hand counts: all five are in and no fetch is started', /all 5 runs loaded/.test(await tick()) && await starts() === 1);
  check('0110: …and nothing more is recorded as dispatched', (await db.query(`select count(*)::int n from fetch_attempts where delivery_date = '${D}' and outcome = 'dispatched'`)).rows[0].n === 1);

  await reset();
  for (const r of routes) await load(r, 'upload');
  check('0110: five hand-loaded runs also count', /all 5 runs loaded/.test(await tick()) && await starts() === 0);

  await reset();
  for (const r of routes.slice(0, 4)) await load(r, 'auto');
  await load('SPECIAL1', 'special');
  check('0110: a Special run is not a fifth route', /4 of 5 loaded/.test(await tick()));

  await reset();
  for (const r of routes.slice(0, 4)) await load(r, 'auto');
  await db.query(`insert into fetch_attempts (delivery_date, source, outcome, detail) values ($1, 'tick', 'alert', 'totals check')`, [D]);
  await load('HOWICK13', 'upload');
  await tick(); await tick();
  const clear = (await db.query(`select body from notices where from_name = 'Stan'`)).rows;
  check('0110: after an alert and a hand load: one all-clear notice, worded to be true either way',
    clear.length === 1 && /the run sheets for .* are in \(/.test(clear[0].body) && !/came in after all/.test(clear[0].body));
  await reset();
  await db.exec(`drop function public.run_sheet_tick_test(); drop table tick_calls;`);
  await db.exec(`set role authenticated;`);
}

// ---- 8:27pm, and a totals mismatch loads with one note for the team (decision 0112) ----
{
  await db.exec(`reset role;`);
  const schema = fs.readFileSync('sql/schema.sql', 'utf8');
  const tick = (schema.match(/create or replace function public\.run_sheet_tick\(\)[\s\S]*?\nend \$\$;/) || [''])[0];
  await db.exec(`
    create table if not exists auth.users (id uuid primary key, email text);
    insert into auth.users values ('11111111-1111-1111-1111-111111111111', 'mike@example.com') on conflict do nothing;
    create or replace function public.run_sheet_call(p_date date, p_kind text, p_reason text default null) returns bigint language sql as $f$ select 1::bigint $f$;`);
  const at = async (when) => {
    await db.exec(tick.replace('run_sheet_tick()', 'run_sheet_tick_test()').replace("now() at time zone 'Pacific/Auckland'", `timestamptz '${when}' at time zone 'Pacific/Auckland'`));
    return (await db.query(`select run_sheet_tick_test() t`)).rows[0].t;
  };
  // Summer (NZDT, UTC+13) and winter (NZST, UTC+12): the same NZ clock times.
  for (const [season, day, next, off] of [['summer', '2027-01-12', '2027-01-13', '+13'], ['winter', '2027-07-13', '2027-07-14', '+12']]) {
    const nz = (d, t) => `${d} ${t}:00${off}`;
    check(`0112 ${season}: 20:26 is too early`, /outside 20:27/.test(await at(nz(day, '20:26'))));
    check(`0112 ${season}: 20:27 starts on tomorrow’s runs`, (await at(nz(day, '20:27'))).startsWith(`${next}: 0 of 5`));
    check(`0112 ${season}: 23:57 is still tomorrow’s`, (await at(nz(day, '23:57'))).startsWith(`${next}: 0 of 5`));
    check(`0112 ${season}: 00:12 is the same delivery day, now today`, (await at(nz(next, '00:12'))).startsWith(`${next}: 0 of 5`));
    check(`0112 ${season}: 04:57 still tries`, (await at(nz(next, '04:57'))).startsWith(`${next}: 0 of 5`));
    check(`0112 ${season}: 05:00 stops`, /outside 20:27/.test(await at(nz(next, '05:00'))));
  }
  await db.exec(`drop function public.run_sheet_tick_test(); delete from fetch_attempts; delete from notices where from_name = 'Stan';`);

  const D = '2026-12-19';
  const out = (e, g, label = 'NZH: key report draw') => JSON.stringify([{ label: 'NZH: delivery list total', expected: g, got: g, ok: true }, { label, expected: e, got: g, ok: false }]);
  const run = (route, checks) => db.query(`insert into runs(route, delivery_date, source, checks) values ($1, $2, 'auto', $3)`, [route, D, checks]);
  const attempt = (outcome) => db.query(`insert into fetch_attempts (delivery_date, source, outcome, detail) values ($1, 'button', $2, 'x')`, [D, outcome]);
  const notes = async () => (await db.query(`select body, to_names from notices where from_name = 'Stan' order by created_at`)).rows;
  await db.query(`delete from runs where delivery_date = $1`, [D]);
  await run('HOWICK13', out(40, 39));
  await attempt('loaded');
  check('0112: an ordinary load leaves no note', (await notes()).length === 0);
  await attempt('loaded_with_mismatch');
  const n1 = await notes();
  check('0112: a mismatch leaves one note, for everyone, in plain words', n1.length === 1 && n1[0].to_names === null
    && n1[0].body === 'HOWICK13 for Sat 19 Dec is loaded, but the totals are out: NZH report says 40, the sheet has 39. Check your count at the depot.');
  await attempt('loaded_with_mismatch');
  await db.exec(`update notices set removed_at = now() where from_name = 'Stan'`);
  await attempt('loaded_with_mismatch');
  check('0112: the same mismatch is never noted again, even after the note is taken down', (await notes()).length === 1);
  await run('HOWICK06', out(101, 99, 'Total draw'));
  await attempt('loaded_with_mismatch');
  const n2 = await notes();
  check('0112: a new mismatch gets its own note, without repeating the old one', n2.length === 2 && /^HOWICK06 .*total draw says 101, the sheet has 99\./.test(n2[1].body) && !/HOWICK13/.test(n2[1].body));
  await db.exec(`delete from fetch_attempts; delete from notices where from_name = 'Stan'; delete from runs where delivery_date = '${D}';`);
  for (const r of ['HOWICK06', 'HOWICK08', 'HOWICK10', 'HOWICK11', 'HOWICK13']) await run(r, JSON.stringify([1, 2, 3].map((i) => ({ label: `P${i}: key report draw`, expected: 40, got: 39, ok: false }))));
  await attempt('loaded_with_mismatch'); await attempt('loaded_with_mismatch');
  const n3 = await notes();
  check('0112: many mismatches split into notes that fit, each said once', n3.length > 1 && n3.every((n) => n.body.length <= 500) && n3.map((n) => n.body).join(' ').split('is loaded').length === 6);
  await db.exec(`delete from fetch_attempts; delete from notices where from_name = 'Stan'; delete from runs where delivery_date = '${D}'; set role authenticated;`);
}

