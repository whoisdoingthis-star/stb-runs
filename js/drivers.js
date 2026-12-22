// Who can be picked as the driver when a run is closed on the Dispatch board (decision 0111).

const key = (name) => String(name || '').trim().replace(/\s+/g, ' ').toLowerCase();

/** Everyone with access, then anyone else recorded as the driver of a past run (A to Z), each name once. */
export function driverChoices(members = [], pastRuns = []) {
  const people = members.filter((m) => m.active !== false).map((m) => m.display_name);
  const seen = new Set(members.map((m) => key(m.display_name))); // switched-off people stay out, even if they drove before
  const others = [];
  for (const { driver } of pastRuns) {
    const k = key(driver);
    if (!k || seen.has(k)) continue;
    seen.add(k); others.push(driver.trim().replace(/\s+/g, ' '));
  }
  return [...people, ...others.sort((a, b) => a.localeCompare(b))];
}

/** A typed name as it is already spelt in the list ("gagan " is Gagan), or tidied if it's new. */
export function driverName(typed, names = []) {
  return names.find((n) => key(n) === key(typed)) || String(typed || '').trim().replace(/\s+/g, ' ');
}
