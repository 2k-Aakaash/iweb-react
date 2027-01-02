// The user's own files for interface sounds (Settings → Appearance → Theme): one iWebDB row,
// { event: { name, blob } }. They stay in this browser (and in backups), and play in place of
// the theme's.
import { openIwebDB, reqToPromise, STORES, txDone } from '../wallpaper/db.js';
import { ownSounds, SOUND_EVENTS, soundLength } from './sounds.js';

const KEY = 'theme_own_sounds';
const MAX_BYTES = 1024 * 1024;
const MAX_SECONDS = 5;

/** What's saved: { event: { name, blob } }. */
export async function listOwnSounds() {
  const db = await openIwebDB();
  const row = await reqToPromise(db.transaction(STORES.META, 'readonly').objectStore(STORES.META).get(KEY));
  return Object.fromEntries(Object.entries(row?.value || {})
    .filter(([event, sound]) => SOUND_EVENTS.includes(event) && sound?.blob instanceof Blob));
}

function apply(sounds) {
  const before = Object.values(ownSounds.all());
  ownSounds.set(Object.fromEntries(Object.entries(sounds).map(([event, { blob }]) => [event, URL.createObjectURL(blob)])));
  before.forEach((url) => URL.revokeObjectURL(url));
  return sounds;
}

/** Saves the whole set and uses it. */
export async function saveOwnSounds(sounds) {
  const db = await openIwebDB();
  const tx = db.transaction(STORES.META, 'readwrite');
  tx.objectStore(STORES.META).put({ key: KEY, value: sounds });
  await txDone(tx);
  return apply(sounds);
}

/** Puts a file in place of the theme's sound for `event`. Throws a sentence when it can't be used. */
export async function setOwnSound(event, file) {
  if (file.size > MAX_BYTES) throw new Error('Choose a file under 1 MB.');
  const bytes = await file.arrayBuffer();
  const seconds = await soundLength(bytes.slice(0)); // decoding empties the buffer it's given
  if (!seconds) throw new Error('Use a WAV, MP3 or OGG file.');
  if (seconds > MAX_SECONDS) throw new Error(`Choose a sound of ${MAX_SECONDS} seconds or less.`);
  return saveOwnSounds({ ...(await listOwnSounds()), [event]: { name: file.name.slice(0, 120), blob: new Blob([bytes], { type: file.type }) } });
}

/** Goes back to the theme's sound for `event`, or for all of them. */
export async function removeOwnSound(event = null) {
  const sounds = event ? await listOwnSounds() : {};
  delete sounds[event];
  return saveOwnSounds(sounds);
}

export const startOwnSounds = () => listOwnSounds().then(apply).catch((err) => console.warn('[theme] Could not read your sounds:', err));
