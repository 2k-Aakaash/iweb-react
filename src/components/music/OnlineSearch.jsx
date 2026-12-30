// Search → Online in the Music window: each source's results, streamed by the same player.
import { useImperativeHandle } from 'react';
import { useOnlineSearch } from '../../libs/music/sources/useOnlineSearch';
import { IWEB_LOGO } from '../../libs/theme/brand';
import appleBadge from '../../assets/listen-on-apple-music.svg';

const ERRORS = {
  offline: 'You’re offline.',
  network: 'It couldn’t be reached.',
  timeout: 'It took too long to answer.',
  busy: 'It’s busy. Try again in a minute.',
};

const NOTES = {
  audius: 'Full songs, published by the artists',
  archive: 'Full songs, under Creative Commons licences',
  jamendo: 'Full songs, under Creative Commons licences',
  apple: '30-second previews, provided courtesy of iTunes',
};

function Row({ track, state, isFav, onPlay, onFavorite, onMore, formatTime }) {
  const full = track.playback === 'full';
  const playable = track.playback !== 'none';
  const playing = state === 'playing';
  return (
    <div
      className={`track-row online-row${state ? ' active-track' : ''}${playable ? '' : ' is-unavailable'}`}
      onClick={playable ? onPlay : undefined}
      data-track={track.id}
    >
      <div className="track-row-left">
        <button
          type="button"
          className={`online-art${state === 'waiting' ? ' is-waiting' : ''}`}
          aria-label={`${playing ? 'Pause' : full ? 'Play' : 'Play a preview of'} ${track.title}`}
          aria-busy={state === 'waiting'}
          disabled={!playable}
          onClick={(e) => {
            e.stopPropagation();
            onPlay();
          }}
        >
          <img className="track-row-art" src={track.artwork || IWEB_LOGO} loading="lazy" alt="" onError={(e) => { e.target.onerror = null; e.target.src = IWEB_LOGO; }} />
          {playable && (
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
              <path d={playing ? 'M6 19h4V5H6v14zm8-14v14h4V5h-4z' : 'M8 5v14l11-7z'} />
            </svg>
          )}
        </button>
        <div className="track-row-details">
          <span className="track-row-title">{track.title}</span>
          <span className="track-row-artist-album">{track.artist}{track.album && ` • ${track.album}`}</span>
        </div>
      </div>
      <div className="online-row-end">
        {!playable && <span className="online-tag">Not available here</span>}
        {track.playback === 'preview' && <span className="online-tag">Preview</span>}
        {track.license && (track.license.url
          ? <a className="online-tag" href={track.license.url} target="_blank" rel="noopener noreferrer" title="Licence" onClick={(e) => e.stopPropagation()}>{track.license.name}</a>
          : <span className="online-tag" title="Licence">{track.license.name}</span>)}
        {track.source === 'apple' ? (
          <a className="online-badge" href={track.link} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
            <img src={appleBadge} alt={`Listen to ${track.title} on Apple Music`} />
          </a>
        ) : track.link && (
          <a className="btn-row-action" href={track.link} target="_blank" rel="noopener noreferrer" title="Open its page" aria-label={`Open the page of ${track.title}`} onClick={(e) => e.stopPropagation()}>
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>
          </a>
        )}
        {full && (
          <>
            <button type="button" className={`btn-row-action btn-fav ${isFav ? 'heart-active' : ''}`} title="Favorite" aria-pressed={isFav} onClick={(e) => onFavorite(e, track)}>
              <svg viewBox="0 0 24 24" width="16" height="16" fill={isFav ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
                <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
              </svg>
            </button>
            <button type="button" className="btn-row-action btn-more" title="Add to Queue or Playlist" onClick={(e) => onMore(e, track)}>
              <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z" /></svg>
            </button>
          </>
        )}
        <span className="track-row-duration">{track.duration ? formatTime(track.duration) : '–:––'}</span>
      </div>
    </div>
  );
}

const Loading = () => (
  <div role="status" aria-label="Loading">
    {[0, 1, 2].map((i) => <div key={i} className="online-skeleton" />)}
  </div>
);

export default function OnlineSearch({
  ref, query, active, sourcesOff, currentId, isPlaying, isWaiting, favorites, onPlay, onPreview, onToggle, onFavorite, onMore, formatTime,
}) {
  const { query: searched, sections, more, submit } = useOnlineSearch(query, active, sourcesOff);
  useImperativeHandle(ref, () => ({ submit }), [submit]);

  const shown = sections.filter((s) => s.tracks.length || s.status !== 'done' || s.next !== null);
  const stateOf = (track) => (track.id !== currentId ? '' : isWaiting ? 'waiting' : isPlaying ? 'playing' : 'paused');

  return (
    <div className="search-results-section online-results">
      {shown.map((section) => (
        <section key={section.id} data-source={section.id} aria-busy={section.status === 'loading' || section.status === 'more'}>
          <header className="online-section-header">
            <h2>{searched ? section.name : `Popular on ${section.name} this week`}</h2>
            <span>{NOTES[section.id]}</span>
          </header>
          {section.tracks.map((track, index) => (
            <Row
              key={track.id}
              track={track}
              state={stateOf(track)}
              isFav={favorites.includes(track.id)}
              onPlay={() => {
                if (track.id === currentId) onToggle();
                else if (track.playback === 'preview') onPreview(track);
                else onPlay(section.tracks, index);
              }}
              onFavorite={onFavorite}
              onMore={onMore}
              formatTime={formatTime}
            />
          ))}
          {(section.status === 'loading' || section.status === 'more') && <Loading />}
          {section.status === 'error' && (
            <p className="online-message" role="alert">
              {ERRORS[section.error] ?? `${section.name} had a problem.`}
              <button type="button" className="online-link" onClick={() => more(section.id)}>Try Again</button>
            </p>
          )}
          {section.status === 'done' && section.next !== null && (
            <button type="button" className="online-link online-more" onClick={() => more(section.id)}>Show More</button>
          )}
        </section>
      ))}
      {sections.length > 0 && !shown.length && <p className="online-message">No songs found for “{searched}”.</p>}
      {!searched && <p className="online-message">Type at least two letters to search every source.</p>}
    </div>
  );
}
