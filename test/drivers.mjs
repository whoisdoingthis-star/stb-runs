import assert from 'node:assert/strict';
import { driverChoices, driverName } from '../js/drivers.js';
let failed = 0;
const t = (name, fn) => { try { fn(); console.log(`ok   ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}\n     ${e.message}`); } };

const members = [{ display_name: 'Lisa' }, { display_name: 'Mike', active: true }, { display_name: 'Pat', active: false }];
t('a driver typed when closing an earlier run is in the list next time, after the people with access', () => {
  assert.deepEqual(driverChoices(members, [{ driver: 'Sam' }, { driver: 'Alex' }]), ['Lisa', 'Mike', 'Alex', 'Sam']);
});
t('each name is there once, however it was typed, in its latest spelling', () => {
  assert.deepEqual(driverChoices(members, [{ driver: 'Sam Lee' }, { driver: ' sam  lee ' }, { driver: 'lisa' }, { driver: null }, { driver: ' ' }]), ['Lisa', 'Mike', 'Sam Lee']);
});
t('someone whose access is switched off does not come back through their old runs', () => {
  assert.ok(!driverChoices(members, [{ driver: 'Pat' }]).includes('Pat'));
});
t('a name typed again is saved the way it is already spelt; a new one is tidied', () => {
  assert.equal(driverName(' sam lee', ['Lisa', 'Sam Lee']), 'Sam Lee');
  assert.equal(driverName('  Jo   Smith ', ['Lisa']), 'Jo Smith');
  assert.equal(driverName('  ', ['Lisa']), '');
});
console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
