// Looking at the photos already taken at an address (decision 0099).
// Only this address on this run: 15A and 15B are different addresses, so one never shows the other's photos.
export const photosForAddress = (photos, l) =>
  (photos || []).filter((p) => p.run_id === l.run_id && p.address_key === l.address_key)
    .sort((a, b) => String(a.taken_at).localeCompare(String(b.taken_at)));

// "Fri 4 Dec, 4:54:03 am" in New Zealand time, whatever the phone's own zone is.
export function photoWhen(iso) {
  const d = new Date(iso);
  const day = d.toLocaleDateString('en-NZ', { timeZone: 'Pacific/Auckland', weekday: 'short', day: 'numeric', month: 'short' });
  const time = d.toLocaleTimeString('en-NZ', { timeZone: 'Pacific/Auckland', hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true });
  return `${day.replace(',', '')}, ${time.replace(/\s+/g, ' ').toLowerCase()}`;
}

export const photoCaption = (p) =>
  `${p.added_later ? 'Added later' : 'Taken'} ${photoWhen(p.taken_at)}${p.user_name ? ` by ${p.user_name}` : ''}`;

// A file name for saving: address and the second it was taken, so two photos never overwrite each other.
export const photoFileName = (addr, p) =>
  `${String(addr).replace(/[^A-Za-z0-9]+/g, '-')}-${new Date(p.taken_at).toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')}.jpg`;
