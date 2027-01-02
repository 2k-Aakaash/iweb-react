// A theme's pictures (its textures and app icons), decoded before they're shown: the start-up
// veil waits for them, and switching themes swaps to finished pictures, so neither shows a
// frame with the old icons or bare panels.
const WAIT_MS = 1000; // at most; a picture that takes longer appears when it's ready
const ready = new Set();
const held = []; // keeps the decoded pictures until the page itself shows them

/** Is this picture decoded, so it can be shown at once? */
export const isPictureReady = (url) => ready.has(url);

/** The package files a skin's CSS shows, in order, each once. */
export const skinPictures = (css) => [...new Set([...(css || '').matchAll(/url\("iwtheme:([^"]+)"\)/g)].map((m) => m[1]))];

/** Decodes the pictures at `urls`. Never rejects. */
export async function preparePictures(urls) {
  if (typeof Image === 'undefined') return;
  const images = urls.map((url) => {
    const image = new Image();
    image.src = url;
    return { url, image };
  });
  held.push(...images);
  const all = Promise.all(images.map(({ url, image }) => image.decode().then(() => ready.add(url), () => {}))); // damaged, or its URL is gone: shown (or not) as the page finds it
  await Promise.race([all, new Promise((resolve) => setTimeout(resolve, WAIT_MS))]);
}

/** The page shows them now: nothing more to hold. */
export function releasePictures() {
  held.length = 0;
}

/** Forgets these pictures (their URLs are revoked). */
export function forgetPictures(urls) {
  for (const url of urls) ready.delete(url);
}
