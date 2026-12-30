# Phase 02: online music implementation report

30 December 2026. Built on iWeb v3.7 and the Phase 1 player work. Released in v3.8.

**Labels.** *Measured*: seen in a real browser against the live service. *Unit-tested*: checked with sample data only. *Documented*: read in the provider's own pages. *Not confirmed*: couldn't be established. The licensing sections are an engineering reading, not legal advice.

---

## 1. Summary

- **iWeb's existing player now searches and streams online music.** There is no second player, window or audio engine. Howler.js plays local files and streams.
- **Full songs play from three sources:** Audius (independent artists), the Internet Archive and Jamendo (both Creative Commons). The first two work on the website and in the extension.
- **Mainstream songs are available only as 30-second previews,** from Apple's iTunes Search API, and only on the website. Apple's server doesn't let extension pages read its answers.
- **No provider investigated legitimately gives full mainstream songs to Howler.js.** Services with that catalogue require their own player, a paid subscriber, or both (section 4).
- **Jamendo works on the local development site,** tested live once a client ID was added on 30 December. The live website and the extension need the same ID in Vercel and a release. Without an ID it stays hidden.

### What works, by provider

| Provider | Search | Metadata | Playback URL | Audio actually playing | Offers |
| --- | --- | --- | --- | --- | --- |
| **Audius** | Yes, measured | Yes, measured | Yes, measured | **Yes: website and extension** | Full songs |
| **Internet Archive** | Yes, measured | Yes, measured | Yes, measured | **Yes: website and extension** | Full songs |
| **Apple (iTunes Search)** | Yes, measured (website only) | Yes, measured (website only) | Yes, measured (website only) | **Yes: website only** | 30-second previews |
| **Jamendo** | Yes, measured (local site) | Yes, measured (local site) | Yes, measured (local site) | **Yes: local site only so far** | Full songs |

"Playing" means the browser's audio element was running and its position was advancing. Nobody listened to it by ear.

---

## 2. Decisions needed before release

1. **Apple previews: keep or remove?** Apple's terms allow previews to promote the song, next to its store badge, and not "for entertainment purposes". I kept to the visible conditions: badge and link on every row, the "provided courtesy of iTunes" credit, streaming only, and no queue, playlist or favourites. A music player may still be outside what Apple intends, and the Dynamic Island shows a playing preview without the badge. To remove it, delete `appleMusic` from the list in `sourceRegistry.js`.
2. **Audius: read its API terms.** Its terms pages returned 403 from this network, so I haven't read them in full. Its July 2025 announcement says an API agreement and an Open Music License cover third-party streaming, unless the artist opts out.
3. **Jamendo: ask before releasing it.** Get Jamendo's written confirmation that iWeb's use counts as non-commercial. Then add `JAMENDO_CLIENT_ID` in Vercel. Until you do, the released versions simply don't offer it.
4. **The name sent to Audius.** Audius asks apps to identify themselves. iWeb sends the generic name `web-music-player`, to keep your project's name out of outside requests. A few early test requests did send "iWeb". To identify the app properly, change `APP_NAME` in `providers/audius.js`.

---

## 3. Architecture

```
Search → Online (OnlineSearch.jsx)
   └─ sourceManager   waits for typing to stop, cancels old searches, pages, removes duplicates, caches
        └─ sourceRegistry   the list of sources
             └─ providers/   audius · internetArchive · jamendo · appleMusic

Music.jsx ── queue.js          which song is next (local and online together)
          └─ trackPlayer.js    one song at a time: load, fade, pause, retry
               ├─ local song  → file          → Howler, Web Audio mode
               └─ online song → openStream()  → Howler, HTML5 mode
```

**The provider interface** is the one in your brief: `search`, `getTrackDetails`, `resolvePlayback` and `getArtwork`, plus optional `featured` and `available`. Providers never touch React, Howler or the page. To add one, write a file in `providers/`, then add it to `sourceRegistry.js` and its name to `sourceTypes.js`. The player doesn't change.

**Track IDs** are `provider:providerTrackId`, for example `audius:YmJWK`. Local songs keep their existing IDs.

**What is saved:** title, artist, album, duration, artwork link, song page and licence. Stream addresses, tokens and keys are never saved or put in backups. A whitelist enforces this when saving, exporting and restoring.

**Privacy:** nothing is sent to a music service until you open Search → Online or play an online song.

---

## 4. Providers investigated

### Integrated

| Provider | Access | Limits |
| --- | --- | --- |
| **Audius** | Public API, no key. Allows cross-site requests and seeking. Each play gets a new signed address | Mostly independent music. Many tracks say "All rights reserved" or state no licence, so iWeb shows what the artist states and links to the song. Some cover images didn't load from this network |
| **Internet Archive** | Public API, no key. Allows cross-site requests and seeking | Limited to the netlabels and Free Music Archive collections, and only items with a Creative Commons licence. Slow from this network |
| **Apple iTunes Search** (previews) | Public API, no key | 30 seconds only; promotional terms (section 2). Refuses extension pages, so iWeb hides it there. An extra extension permission could override that, but I didn't add one because Apple chose not to allow it |
| **Jamendo** | Public API with a free client ID, kept on iWeb's server through `/api/music`. Audio goes straight from Jamendo to the browser | Creative Commons music, non-commercial use only. The client ID appeared in neither the browser's requests nor the audio address |

### Mainstream services not integrated

| Provider | What it officially offers | Why it doesn't fit |
| --- | --- | --- |
| **Spotify** | Web Playback SDK, for Premium subscribers | Plays only through its own SDK. Its policy forbids integrating its streams with another service's content, and new apps are limited to a few users |
| **Apple Music (MusicKit JS)** | Full songs for subscribers | Needs a paid Apple Developer account and a subscriber. Uses its own player, not Howler |
| **YouTube / YouTube Music** | Embedded video player | Its developer policies forbid separating audio from video and background play |
| **TIDAL** | Previews; full songs through its own SDK | Can't use Howler. Full terms not read |
| **Deezer** | An embedded widget | Terms don't allow on-demand streaming apps, and new API access for individuals was closed when checked |
| **SoundCloud** | API with a registered app and server secret | Terms forbid combining its streams with other services |

### Other open sources

| Provider | Finding |
| --- | --- |
| **ccMixter** | Search works, but its audio returned 403 when requested from another site |
| **Wikimedia Commons** | Public-domain and Creative Commons audio, open to websites. A future candidate |
| **Radio Browser** | Live radio directory. A future candidate |
| **Openverse** | Couldn't be reached from this network |

No BitChord code was used. There is no stream extraction, DRM or access-control workaround, spoofed identity, or borrowed session cookie.

---

## 5. What you can do now

- **Search → Library | Online.** Library search is unchanged. Online shows popular Audius songs until you type, then results grouped by source, each with loading, empty, error and "Show More" states.
- **Results** show artwork, artist, album, duration, licence and a link to the song. Previews and unavailable songs are marked.
- **Play, pause, seek, skip, volume and mute** work the same for local and online songs.
- **Play Next and Add to Queue** are in each full song's menu. Local and online songs can share a queue, playlists and favourites.
- **The Dynamic Island, Control Center and Dock** control streams with the commands they already used, even with no local library.
- **Settings → Online Sources** turns each source on or off.
- **After a refresh,** the song, its position and the queue come back, silent until you press Play.

---

## 6. Howler.js integration

- **Mode:** streams use `html5: true`, so they start before the whole file arrives. Local files stay in Web Audio mode.
- **One song at a time:** in every playback test, only one song was loaded at once.
- **Audio contexts:** a stream uses the same number as a local song (2 measured, or 3 with Atmosphere).
- **Starting:** playback begins on `canplay` instead of Howler's default `canplaythrough`, which slow connections may never reach.
- **Expired or broken address:** iWeb asks the provider for a new address once and continues from the same position. If that fails too, it shows a message. It never retries endlessly.
- **Limits:** 25 seconds to load with nothing arriving, 30 seconds stalled, and 5 seconds offline.
- **Paused for a long time:** if the stream drops, it is reopened from the same place when you press Play.
- **Volume:** checked on the audio element. 50% in iWeb gives 0.5, applied once.

---

## 7. Files

**Created**

| File | Role |
| --- | --- |
| `src/libs/music/sources/sourceTypes.js`, `sourceRegistry.js`, `sourceManager.js` | Interface, source list, searching and opening streams |
| `src/libs/music/sources/normaliseTrack.js`, `http.js`, `useOnlineSearch.js` | Track format and whitelist, requests, React hook |
| `src/libs/music/sources/providers/` | `audius.js`, `internetArchive.js`, `jamendo.js`, `appleMusic.js` |
| `src/components/music/` | `OnlineSearch.jsx`, `OnlineSettings.jsx`, `TrackSource.jsx` |
| `src/styles/music-online.css`, `src/assets/listen-on-apple-music.svg` | Styles; Apple's official badge |
| `api/music.js`, `api/_musicProxy.js` | Server side of Jamendo |
| `src/libs/music/sources/__tests__/` | `providers`, `sourceManager` and `jamendo` tests |

**Modified**

| File | Change |
| --- | --- |
| `src/components/Music.jsx` | Online songs in playback, queue, playlists, favourites, search and settings. Playback no longer requires a local library |
| `src/libs/music/trackPlayer.js`, `queue.js` (from Phase 1) | Opening streams, waiting, retrying; Play Next, Add to Queue, restoring a queue |
| `src/libs/backupService.js` | Backs up and restores online song details |
| `vite.config.js`, `.env.example` | Development route for `/api/music`; an empty `JAMENDO_CLIENT_ID` |

No dependency was added. Search and settings load only when opened. The main bundle grew by 8.2 kB, about 3.3 kB compressed.

**Also fixed:** "Remove" in the menu of a favourited song outside a playlist would have created a playlist called "all". It now appears only inside a playlist or Favorites.

---

## 8. Test results

- **Unit tests:** 1,375 passed, 0 failed.
- **Build:** passes.
- **Lint:** no new problems. `Music.jsx` has one fewer than before; the rest are older.
- **Browser tests:** Google Chrome with the development site and live services. The extension was tested as a finished build in Chromium.

| # | Your test | Result | Notes |
| --- | --- | --- | --- |
| 1 | Local playback | Pass | Phase 1 checks rerun |
| 2 | Online search | Pass | 10 keystrokes made 1 Audius search |
| 3 | Results from each provider | Pass | All four |
| 4 | Starting playback | Pass | All four; see the table in section 1 |
| 5 | Pause and resume | Pass | Audius, Jamendo |
| 6 | Seeking | Pass | Audius to 60%, Internet Archive and Jamendo to 50% |
| 7 | Next and previous | Pass | |
| 8 | Switching local and online | Pass | |
| 9 | Mixed queues | Pass | Local, online, local, online |
| 10 | Favourites and playlists | Pass | |
| 11 | Dynamic Island | Pass | Title, artwork, progress, pause |
| 12 | Control Center | Pass, by command | Ran the commands its buttons call; didn't click the tile |
| 13 | Empty library | Pass | |
| 14 | Failed resolution | Pass | One retry, then a message; the next song plays |
| 15 | Expired URL recovery | Pass, simulated | A forced 403 was renewed once and the song played |
| 16 | Network disconnection | Pass, simulated | Stops after about 6 seconds with a message; resumes from there |
| 17 | Refresh and persistence | Pass | |
| 18 | Backup and restore | Pass | No stream addresses in the backup |
| 19 | Frontier World and ambient audio together | Pass | Pausing the music leaves them playing |

**Start times seen here:** about 4 to 5 seconds for Audius in the extension. About 6 seconds for Jamendo. The Internet Archive took 8 to 11 seconds for a 14-second track, and about 28 to 31 seconds for longer ones. This network received only 15 to 47 kB/s from the Archive, so other networks may differ.

**Not tested:** Safari and Firefox, choosing an output device during a stream, the Dock's menu items by hand, Jamendo in the extension, and the deployed website.

---

## 9. Known limitations

1. **No full mainstream songs,** for the reasons in section 4.
2. **No previews in the extension.**
3. **The Internet Archive can be slow to start.** If the first copy is too slow, iWeb tries a smaller one.
4. **There is no "Up Next" view.** You can add to the queue but not see or reorder it.
5. **Playlist order:** local songs come first in library order, then online songs in the order added.
6. **Saved online songs can disappear** if the artist or provider removes them. iWeb then says so.
7. **Online songs need a connection.** Nothing is downloaded for offline use.
8. **Until this version is deployed,** the extension logs a harmless console error when it asks the live site whether Jamendo is set up.
9. **Audius includes unofficial uploads.** Searches for Indian film music returned songs that look like copies posted by listeners, not the rights holders. iWeb can’t tell them apart, and they may be removed.
10. **Indian music:** Apple finds mainstream Tamil and Hindi songs, as previews. Jamendo returned nothing for “tamil”, “anirudh” or “ilaiyaraaja”.

---

## 10. Future providers

| Option | Why | Needs |
| --- | --- | --- |
| **Personal server** (Navidrome, Subsonic, Jellyfin) | The legitimate way to stream mainstream music you own, in full | The user's own server and sign-in. **My recommendation for next** |
| **Wikimedia Commons** | Public-domain and classical recordings | A new provider file |
| **Radio Browser** | Live radio | Player support for streams with no end or seeking |
| **Apple Music (MusicKit)** | Full mainstream songs for subscribers | A paid developer account and a second playback engine, which this phase rules out |

---

## References

- Audius: [API docs](https://docs.audius.co/api), [terms update, July 2025](https://blog.audius.co/posts/audius-terms-of-service-update), [API terms (not readable from here)](https://audius.co/legal/api-terms)
- Apple: [iTunes Search API and terms](https://performance-partners.apple.com/search-api), [MusicKit JS](https://developer.apple.com/documentation/musickitjs)
- Jamendo: [API terms](https://devportal.jamendo.com/api_terms_of_use), [API docs](https://developer.jamendo.com/v3.0/docs)
- Spotify: [developer policy](https://developer.spotify.com/policy), [Web Playback SDK](https://developer.spotify.com/documentation/web-playback-sdk), [quota modes](https://developer.spotify.com/documentation/web-api/concepts/quota-modes)
- SoundCloud: [API terms](https://developers.soundcloud.com/docs/api/terms-of-use)
- Deezer: [developer FAQ](https://support.deezer.com/hc/en-gb/articles/360011538897-Deezer-FAQs-For-Developers), [staff reply on new API access](https://en.deezercommunity.com/features-feedback-44/api-auth-impossible-80857)
- TIDAL: [developer terms](https://developer.tidal.com/documentation/guidelines/guidelines-developer-terms), [web SDK](https://tidal-music.github.io/tidal-sdk-web)
- YouTube: [developer policies](https://developers.google.com/youtube/terms/developer-policies)
- ccMixter: [terms](https://ccmixter.org/terms)
