import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import GlassSurface from '../glass/GlassSurface';
import { useMacWindow } from '../../libs/window/useMacWindow';
import { BUILT_IN_THEME, applyThemeWallpaper, selectTheme, themePreviewUrl, uninstallTheme, useThemes } from '../../libs/theme/engine';
import { STORE_PAGE, StoreError, cachedStore, installFromStore, loadStore, storePreviewUrl, updatesFor } from '../../libs/theme/storeIndex';
import { compareVersionsLite } from '../../libs/theme/versions';
import { showAlert, showConfirm } from '../../libs/dialogs/dialogs';
import { notify } from '../../libs/notifications/notifications';
import { openSettingsPane } from '../../libs/theme/storeEvents';
import { BackIcon, BrushIcon, ForwardIcon, InstalledIcon, MoonIcon, SearchIcon, ShieldIcon, StarIcon, SunIcon, UpdatesIcon } from './storeIcons';
import '../../styles/atmosphere.css';
import '../../styles/theme-store.css';

// The Theme Store (docs/THEMES.md): the themes published in the iWeb themes repo on GitHub, to
// preview, install, update and use. Its own window (useMacWindow), laid out like the macOS 26
// App Store: a floating sidebar with search, and pages beside it:
//   discover       the featured theme, then every theme
//   light, dark    themes for one appearance
//   installed      iWeb's own look and the installed themes (also ones from a file)
//   updates        store themes newer than the installed version
// Searching shows its results over any page, and a theme opens its own page (`detail`).

const SECTIONS = [
  { id: 'discover', label: 'Discover', Icon: StarIcon },
  { id: 'light', label: 'Light', Icon: SunIcon, group: 'Browse' },
  { id: 'dark', label: 'Dark', Icon: MoonIcon },
  { id: 'installed', label: 'Installed', Icon: InstalledIcon, group: 'Your Themes' },
  { id: 'updates', label: 'Updates', Icon: UpdatesIcon },
];
const TITLES = { light: 'Light Themes', dark: 'Dark Themes' };
const APPEARANCE = { dark: 'Dark', light: 'Light', both: 'Light & Dark' };
const EMPTY = {
  discover: ['No Themes Yet', 'Check back soon.'],
  light: ['No Light Themes', 'None in the store yet.'],
  dark: ['No Dark Themes', 'None in the store yet.'],
  updates: ['Everything’s Up to Date', 'New versions of your themes appear here.'],
};
const IWEB = { id: BUILT_IN_THEME, name: 'iWeb', author: 'iWeb', appearance: 'both', description: 'The built-in look' };

const sizeLabel = (bytes) => (bytes ? `${(bytes / 1024 / 1024).toFixed(bytes < 1024 * 1024 ? 2 : 1)} MB` : null);
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const subtitle = (t) => t.tags?.slice(0, 3).map(capital).join(' · ') || APPEARANCE[t.appearance];

/** A preview from the store, or an installed theme's own when the store doesn't have it. */
function Artwork({ store, theme, index = 0, className = '', alt = '' }) {
  const [url, setUrl] = useState(null);
  const name = theme.storePreviews?.[index];
  const own = !name && index === 0 && theme.installedVersion ? theme.id : null;
  useEffect(() => {
    let live = true;
    let made = null;
    const ctl = new AbortController();
    if (store && name) storePreviewUrl(store, name, ctl.signal).then((u) => live && setUrl(u), () => {});
    else if (own) {
      themePreviewUrl(own).then((u) => {
        made = u;
        if (live) setUrl(u);
        else if (u) URL.revokeObjectURL(u);
      });
    }
    return () => {
      live = false;
      ctl.abort();
      if (made) URL.revokeObjectURL(made);
    };
  }, [store, name, own]);
  if (theme.id === BUILT_IN_THEME) return <span className={`ts-art ts-art-iweb ${className}`} aria-hidden="true" />;
  return url
    ? <img className={`ts-art ${className}`} src={url} alt={alt} draggable={false} />
    : <span className={`ts-art ts-art-empty ${className}`} aria-hidden="true" />;
}

/** The App Store's download ring: how much has arrived, and a stop button. */
function Progress({ value, label, onCancel }) {
  const C = 2 * Math.PI * 11;
  return (
    <button type="button" className={`ts-ring${value >= 1 ? ' is-installing' : ''}`} aria-label={label} title="Stop" disabled={value >= 1} onClick={onCancel}>
      <svg viewBox="0 0 28 28" aria-hidden="true">
        <circle className="ts-ring-track" cx="14" cy="14" r="11" />
        <circle className="ts-ring-fill" cx="14" cy="14" r="11" strokeDasharray={C} strokeDashoffset={C * (1 - Math.min(0.94, Math.max(0.04, value)))} />
        {value < 1 && <rect className="ts-ring-stop" x="10.5" y="10.5" width="7" height="7" rx="1.5" />}
      </svg>
    </button>
  );
}

/** A row of screenshots that scrolls sideways, with arrows when there's more. */
function Shelf({ label, children }) {
  const ref = useRef(null);
  const [edges, setEdges] = useState({ start: true, end: true });
  const measure = useCallback(() => {
    const el = ref.current;
    if (el) setEdges({ start: el.scrollLeft < 4, end: el.scrollLeft + el.clientWidth > el.scrollWidth - 4 });
  }, []);
  useEffect(() => {
    const ro = new ResizeObserver(measure);
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, [measure]);
  const go = (dir) => ref.current.scrollBy({ left: dir * ref.current.clientWidth * 0.8, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  return (
    <div className="ts-shelf">
      <div ref={ref} className="ts-shelf-row" role="group" aria-label={label} tabIndex={0} onScroll={measure}>{children}</div>
      {!edges.start && <button type="button" className="ts-arrow is-back" aria-label="Previous" onClick={() => go(-1)}><BackIcon /></button>}
      {!edges.end && <button type="button" className="ts-arrow is-next" aria-label="Next" onClick={() => go(1)}><ForwardIcon /></button>}
    </div>
  );
}

export default function ThemeStoreWindow({ open, setOpen, focusId = null }) {
  const windowRef = useRef(null);
  const overlayRef = useRef(null);
  const menusRef = useRef(null);
  const pageRef = useRef(null);
  const ids = useId();
  const win = useMacWindow({ app: 'themes', open, setOpen, windowRef, overlayRef, menus: menusRef });
  const { installed, applied } = useThemes();
  const [store, setStore] = useState(() => cachedStore());
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [section, setSection] = useState('discover');
  const [query, setQuery] = useState('');
  const [detail, setDetail] = useState(null); // a theme id
  const [busy, setBusy] = useState(null); // { id, value } while one downloads and installs
  const download = useRef(null); // its AbortController

  const refresh = useCallback(async (force) => {
    setLoading(true);
    try {
      setStore(await loadStore({ force }));
      setError(null);
    } catch (err) {
      setError(err instanceof StoreError ? err : new StoreError('HTTP', String(err?.message || err)));
    } finally {
      setLoading(false);
    }
  }, []);

  // Loaded when the window opens (kept for a few minutes).
  useEffect(() => {
    if (open) refresh(false); // eslint-disable-line react-hooks/set-state-in-effect
  }, [open, refresh]);

  // Opened for one theme (e.g. a theme from a backup that isn't installed).
  const [focusedFor, setFocusedFor] = useState(null);
  if (open && focusId && focusedFor !== focusId) {
    setFocusedFor(focusId);
    setDetail(focusId);
    setSection('discover');
    setQuery('');
  }

  const show = (id) => {
    setSection(id);
    setDetail(null);
    setQuery('');
  };

  // A new page starts at its top.
  useEffect(() => {
    if (pageRef.current) pageRef.current.scrollTop = 0;
  }, [section, detail, query]);

  useEffect(() => {
    menusRef.current = () => ({
      View: SECTIONS.map((s) => ({ label: s.label, checked: section === s.id && !detail && !query, onSelect: () => show(s.id) })),
      Controls: [{ label: 'Check for New Themes', onSelect: () => refresh(true) }],
    });
  });

  // Escape leaves the theme's page first, then closes the window (never while typing).
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.target instanceof HTMLInputElement) return;
      if (detail) setDetail(null);
      else win.close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, win, detail]);

  const updates = useMemo(() => updatesFor(store, installed), [store, installed]);

  // Every theme known here, once: the store's entry, with what's installed of it.
  const { all, byId } = useMemo(() => {
    const map = new Map((store?.themes || []).map((t) => [t.id, { ...t, storePreviews: t.previews, inStore: true }]));
    for (const mine of installed) {
      const extra = { installedVersion: mine.version, hasWallpaper: mine.hasWallpaper, hasSounds: mine.hasSounds };
      map.set(mine.id, { ...(map.get(mine.id) || mine), ...extra });
    }
    return { all: [...map.values()], byId: map };
  }, [store, installed]);

  const q = query.trim().toLowerCase();
  const inStore = all.filter((t) => t.inStore);
  const shown = q ? all.filter((t) => [t.name, t.author, t.description, ...(t.tags || [])].join(' ').toLowerCase().includes(q))
    : section === 'installed' ? [IWEB, ...all.filter((t) => t.installedVersion)]
      : section === 'updates' ? updates.map((t) => byId.get(t.id))
        : section === 'discover' ? inStore
          : inStore.filter((t) => t.appearance === section || t.appearance === 'both');

  const install = async (theme) => {
    const updating = Boolean(theme.installedVersion);
    const ctl = new AbortController();
    download.current = ctl;
    setBusy({ id: theme.id, value: 0 });
    try {
      const done = await installFromStore(store, theme, { signal: ctl.signal, onProgress: (value) => setBusy({ id: theme.id, value }) });
      notify({ app: 'iweb', title: `${done.name} ${updating ? 'updated' : 'installed'}`, body: `Version ${done.version}.` });
      return true;
    } catch (err) {
      if (!ctl.signal.aborted) await showAlert({ title: `${theme.name} couldn't be ${updating ? 'updated' : 'installed'}`, message: err?.message || String(err) });
      return false;
    } finally {
      setBusy(null);
      setStore(cachedStore() || store); // read again if the download had been replaced
    }
  };

  const updateAll = async () => {
    for (const t of updates) if (!await install(byId.get(t.id))) return;
  };

  const use = async (theme) => {
    selectTheme(theme.id);
    if (theme.hasWallpaper && await showConfirm({
      title: `Use ${theme.name}'s wallpaper too?`,
      message: "It's added to your wallpapers, and stays there if you change theme later.",
      confirmLabel: 'Use Wallpaper',
      cancelLabel: 'Keep Mine',
    })) {
      await applyThemeWallpaper(theme.id).catch((err) => showAlert({ title: "The wallpaper couldn't be set", message: err?.message || String(err) }));
    }
  };

  const remove = async (theme) => {
    if (!await showConfirm({
      title: `Remove ${theme.name}?`,
      message: theme.id === applied ? "iWeb's own look comes back." : theme.inStore ? 'You can install it again from the Theme Store.' : 'It was installed from a file, which you’ll need to install it again.',
      confirmLabel: 'Remove',
      destructive: true,
    })) return;
    await uninstallTheme(theme.id);
  };

  // A theme's button, wherever it's shown: Get, its progress, Update, Use or In Use.
  const action = (t, primary = false) => {
    const cls = `ts-btn${primary ? ' is-primary' : ''}`;
    if (busy?.id === t.id) return <Progress value={busy.value} label={`Stop downloading ${t.name}`} onCancel={() => download.current?.abort()} />;
    const newer = t.inStore && t.installedVersion && compareVersionsLite(t.version, t.installedVersion) > 0;
    if (newer || (!t.installedVersion && t.inStore)) {
      return <button type="button" className={cls} aria-label={`${newer ? 'Update' : 'Get'} ${t.name}`} disabled={Boolean(busy)} onClick={() => install(t)}>{newer ? 'Update' : 'Get'}</button>;
    }
    if (applied === t.id) return <span className="ts-inuse">In Use</span>;
    return <button type="button" className={cls} aria-label={`Use ${t.name}`} onClick={() => use(t)}>Use</button>;
  };

  const row = (t) => (
    <li key={t.id} className="ts-row">
      {t.id === BUILT_IN_THEME ? (
        <div className="ts-row-main">
          <Artwork theme={t} className="ts-row-art" />
          <span className="ts-row-text"><strong>{t.name}</strong><span>{t.description}</span></span>
        </div>
      ) : (
        <button type="button" className="ts-row-main" onClick={() => setDetail(t.id)}>
          <Artwork store={store} theme={t} className="ts-row-art" />
          <span className="ts-row-text">
            <strong>{t.name}</strong>
            <span>{section === 'updates' && !q ? `Version ${t.installedVersion} → ${t.version}` : subtitle(t)}</span>
          </span>
        </button>
      )}
      {action(t)}
    </li>
  );

  if (!win.mounted) return null;

  const theme = detail && byId.get(detail);
  const featured = section === 'discover' && !q ? inStore[0] : null;
  const title = q ? `Results for “${query.trim()}”` : TITLES[section] || SECTIONS.find((s) => s.id === section).label;
  const storePage = q || (section !== 'installed' && section !== 'updates');

  const facts = theme && [
    ['Developer', theme.author],
    ['Appearance', APPEARANCE[theme.appearance]],
    ['Version', theme.version],
    ['Size', sizeLabel(theme.size)],
  ].filter(([, v]) => v);
  const info = theme && [
    ...facts,
    ['Installed', theme.installedVersion && `Version ${theme.installedVersion}`],
    ['Includes', [theme.hasWallpaper && 'Wallpaper', theme.hasSounds && 'Sounds'].filter(Boolean).join(', ')],
    ['Requires', theme.minIweb && `iWeb ${theme.minIweb} or later`],
    ['Licence', theme.license],
  ].filter(([, v]) => v);

  return (
    <div ref={overlayRef} className="atm-overlay ts-overlay" onPointerDown={(e) => e.target === e.currentTarget && win.close()}>
      <div
        ref={windowRef}
        className={`atm-window ts-window glass-host${win.maximized ? ' window-maximized' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label="Theme Store"
        tabIndex={-1}
      >
        <GlassSurface preset="window" />
        <div className="ts-shell">
          <aside className="ts-sidebar">
            <div className="window-controls">
              <span className="window-dot dot-close" role="button" aria-label="Close" onClick={win.close} />
              <span className="window-dot dot-minimize" role="button" aria-label="Minimize" onClick={win.minimize} />
              <span className="window-dot dot-maximize" role="button" aria-label={win.maximized ? 'Exit full size' : 'Zoom'} onClick={win.toggleMaximize} />
            </div>
            <label className="ts-search">
              <SearchIcon />
              <input type="search" placeholder="Search" aria-label="Search themes" value={query} onChange={(e) => { setQuery(e.target.value); setDetail(null); }} />
            </label>
            <nav className="ts-nav" aria-label="Theme Store">
              {SECTIONS.map(({ id, label, Icon, group }) => (
                <div key={id} className="ts-nav-cell">
                  {group && <div className="ts-nav-group">{group}</div>}
                  <button type="button" className={`ts-nav-item${section === id && !q ? ' is-active' : ''}`} aria-current={section === id && !q ? 'page' : undefined} onClick={() => show(id)}>
                    <Icon />
                    <span>{label}</span>
                    {id === 'updates' && updates.length > 0 && <span className="ts-count" aria-label={`${updates.length} available`}>{updates.length}</span>}
                  </button>
                </div>
              ))}
            </nav>
            <button type="button" className="ts-nav-item ts-settings" onClick={() => openSettingsPane('appearance')}>
              <BrushIcon />
              <span>Theme Settings</span>
            </button>
          </aside>

          <div ref={pageRef} className="ts-page">
            {theme ? (
              <article className="ts-product" aria-labelledby={`${ids}-name`}>
                <button type="button" className="ts-back" aria-label="Back" title="Back" onClick={() => setDetail(null)}><BackIcon /></button>
                <header className="ts-product-head">
                  <Artwork store={store} theme={theme} className="ts-product-art" />
                  <div className="ts-product-text">
                    <h1 id={`${ids}-name`}>{theme.name}</h1>
                    <p>{subtitle(theme)}</p>
                    <div className="ts-actions">
                      {action(theme, true)}
                      {theme.installedVersion && busy?.id !== theme.id && <button type="button" className="ts-btn" onClick={() => remove(theme)}>Remove</button>}
                    </div>
                  </div>
                </header>
                <dl className="ts-facts">
                  {facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
                </dl>
                {theme.storePreviews?.length > 0 && (
                  <Shelf label={`${theme.name} previews`}>
                    {theme.storePreviews.map((p, i) => <Artwork key={p} store={store} theme={theme} index={i} className="ts-shot" alt={`${theme.name}, preview ${i + 1}`} />)}
                  </Shelf>
                )}
                {theme.description && <p className="ts-desc">{theme.description}</p>}
                <section className="ts-section">
                  <h2>Information</h2>
                  <dl className="ts-info">
                    {info.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
                  </dl>
                  {!theme.inStore && <p className="ts-note">This theme was installed from a file, so it isn’t in the Theme Store.</p>}
                </section>
              </article>
            ) : (
              <>
                <header className="ts-page-head">
                  <h1>{title}</h1>
                  {section === 'updates' && !q && updates.length > 1 && <button type="button" className="ts-btn" disabled={Boolean(busy)} onClick={updateAll}>Update All</button>}
                </header>

                {error && !store && storePage && (
                  <div className="ts-status" role="status">
                    <strong>Can’t Open the Store</strong>
                    <p>{error.message}</p>
                    <button type="button" className="ts-btn" onClick={() => refresh(true)}>Try Again</button>
                  </div>
                )}
                {loading && !store && !error && <div className="ts-hero is-loading" role="status" aria-label="Loading the Theme Store" />}

                {featured && (
                  <section className="ts-hero" data-force-dark aria-label="Featured theme">
                    <button type="button" className="ts-hero-open" aria-label={`Open ${featured.name}`} onClick={() => setDetail(featured.id)}>
                      <Artwork store={store} theme={featured} className="ts-hero-art" />
                    </button>
                    <div className="ts-hero-text">
                      <span className="ts-hero-kicker">Featured</span>
                      <div className="ts-hero-name" role="heading" aria-level={2}>{featured.name}</div>
                      <p>{featured.description}</p>
                    </div>
                    {action(featured)}
                  </section>
                )}

                {featured && inStore.length === 1 && featured.storePreviews.length > 1 && (
                  <section className="ts-section">
                    <h2>A Closer Look</h2>
                    <div className="ts-look">
                      {featured.storePreviews.slice(1, 3).map((p, i) => (
                        <button key={p} type="button" aria-label={`Open ${featured.name}`} onClick={() => setDetail(featured.id)}>
                          <Artwork store={store} theme={featured} index={i + 1} />
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {shown.length > 0 && !(featured && inStore.length === 1) && (
                  <section className="ts-section">
                    {featured && <h2>All Themes</h2>}
                    <ul className="ts-rows">{shown.map(row)}</ul>
                  </section>
                )}

                {shown.length === 0 && (store || !storePage) && (
                  <div className="ts-status" role="status">
                    <strong>{q ? 'No Results' : EMPTY[section][0]}</strong>
                    <p>{q ? 'Check the spelling, or try another word.' : EMPTY[section][1]}</p>
                  </div>
                )}

                {section === 'discover' && !q && store && (
                  <div className="ts-stories">
                    <a className="ts-story" href={STORE_PAGE} target="_blank" rel="noopener noreferrer">
                      <BrushIcon />
                      <strong>Make a Theme</strong>
                      <span>Start from the template and share it with everyone here.</span>
                    </a>
                    <div className="ts-story">
                      <ShieldIcon />
                      <strong>Safe to Install</strong>
                      <span>Themes can’t run code or load anything from the internet, and every download is checked.</span>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
