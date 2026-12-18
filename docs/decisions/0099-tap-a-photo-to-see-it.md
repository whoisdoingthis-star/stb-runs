# 0099. Tapping a tile's photo shows the photos already taken

- **Date:** 2026-12-16
- **Status:** Accepted
- **Stated by:** Mike, by voice, 4 Dec 2026, 4:28 pm (the "BUG TO FIX FIRST" part of held build 24b82a31, complaint delivery reports): "tapping the photo on a ticked delivery does not show the existing photo; it only prompts to upload another one." Signed off by Alf on Mike's behalf, 15 Dec 2026 (decision [0093](0093-alf-signs-off-voice-builds.md), under Mike's approval order v2 c4fc1163). Number 0099 reserved on the bridge (series stb-decision, ref 24b82a31). Built by a voice-build agent for Mike.

## Context
A tile with a photo said "📷 Photo taken (1)", but tapping it opened the camera again. The photo already taken could not be looked at in the app, so a complaint about 15A Pajaro Place (Run 11, 4 Dec 2026, photo taken 4:54:03 am by Lisa) could not be answered from the phone.

## Decision
These were made on Mike's behalf, from his words above:
1. **Tapping the photo button on a tile that has photos opens them**, full screen, oldest first, each with its date and time in New Zealand time to the second and who took it ("Added later" if it was added afterwards). A tile with no photo still opens the camera.
2. **Adding another is its own button** in that screen ("Add another photo"), next to "Done". Nothing is added by accident.
3. **Save works on a phone and a laptop**: where the device can share a file, "Save photo" offers Save to photos / WhatsApp; otherwise it downloads the file, named from the address and the second it was taken.
4. **Only that address's photos show**: matched on the run and the exact address key, so 15A never shows 15B's photos (`photosForAddress` in `js/photoview.js`).
5. The button now reads "📷 See photo (n)" when there are photos, so it says what it does.
6. **No database change.** The photos table already holds `path` and `added_later`; the app now reads them, and asks the private `delivery-photos` bucket for one-hour links, as the delivery report does. Photos taken on this phone this session are shown from the phone's own copy.

## Consequences
- If the photo can't be fetched (no signal), the screen says so and still shows when it was taken.
- Not seen in a browser: the layout (Night, Day, big text). Not proven: that the real 15A Pajaro Place photo loads, which needs a signed-in session.
- Nothing for the delivery report here: it is a later, separate request.
