// Fonts the user added, for the clock and a theme's titles: iWebDB `custom_fonts`, { family, name, blob } keyed by
// family. App.jsx registers them with document.fonts at start-up; Settings → General lists them.
import { openIwebDB, reqToPromise, STORES, txDone } from '../wallpaper/db.js';

export async function listCustomFonts() {
  const db = await openIwebDB();
  if (!db.objectStoreNames.contains(STORES.FONTS)) return [];
  const tx = db.transaction(STORES.FONTS, 'readonly');
  return (await reqToPromise(tx.objectStore(STORES.FONTS).getAll())) || [];
}

/**
 * Adds a font file: keeps it and registers it on the page. Returns its { family, name }; a file
 * that isn't a font throws and isn't kept.
 */
export async function addCustomFont(file) {
  const name = file.name.replace(/\.[^.]*$/, '') || file.name;
  const family = `custom_${name.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase()}`;
  const bytes = await file.arrayBuffer();
  const face = await new FontFace(family, bytes).load();
  const db = await openIwebDB();
  const tx = db.transaction(STORES.FONTS, 'readwrite');
  tx.objectStore(STORES.FONTS).put({ family, name, blob: new Blob([bytes], { type: file.type || 'font/woff2' }) });
  await txDone(tx);
  unregisterFontFaces([family]); // the same name added again replaces it
  document.fonts.add(face);
  return { family, name };
}

/**
 * Deletes fonts by family, from iWebDB and from the page's registered faces (so the deleted
 * font stops rendering right away). Returns the families that were deleted.
 */
export async function deleteCustomFonts(families) {
  const unique = [...new Set(families)].filter((family) => typeof family === 'string' && family);
  if (unique.length === 0) return [];
  const db = await openIwebDB();
  const tx = db.transaction(STORES.FONTS, 'readwrite');
  const store = tx.objectStore(STORES.FONTS);
  unique.forEach((family) => store.delete(family));
  await txDone(tx);
  unregisterFontFaces(unique);
  return unique;
}

function unregisterFontFaces(families) {
  if (typeof document === 'undefined' || !document.fonts) return;
  const names = new Set(families);
  for (const face of [...document.fonts]) {
    if (names.has(face.family.replace(/^["']|["']$/g, ''))) document.fonts.delete(face);
  }
}
