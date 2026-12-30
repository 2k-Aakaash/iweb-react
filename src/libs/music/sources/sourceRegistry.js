// The online music sources, in the order their results show. To add one: write a provider
// (sourceTypes.js has the interface and the
// names) and list it here. The player needs no change.
import { appleMusic } from './providers/appleMusic.js';
import { audius } from './providers/audius.js';
import { internetArchive } from './providers/internetArchive.js';
import { jamendo } from './providers/jamendo.js';

export const SOURCES = [audius, internetArchive, jamendo, appleMusic];

export const sourceById = (id) => SOURCES.find((s) => s.id === id) ?? null;

/** The sources to search: set up in this copy of iWeb, and not turned off. */
export async function usableSources(off = []) {
  const usable = await Promise.all(SOURCES.map((s) => !off.includes(s.id) && (s.available?.() ?? true)));
  return SOURCES.filter((_, i) => usable[i]);
}
