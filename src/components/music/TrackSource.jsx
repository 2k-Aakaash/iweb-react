import { SOURCE_NAMES } from '../../libs/music/sources/sourceTypes';

/** Where an online song comes from, after its artist: a link to its page there. */
export default function TrackSource({ track }) {
  const name = SOURCE_NAMES[track.source] ?? track.source;
  return (
    <span className="music-track-source">
      {' · '}
      {track.playback === 'preview' && 'Preview · '}
      {track.link ? (
        <a href={track.link} target="_blank" rel="noopener noreferrer" title={`Open on ${name}`} onClick={(e) => e.stopPropagation()}>{name}</a>
      ) : name}
    </span>
  );
}
