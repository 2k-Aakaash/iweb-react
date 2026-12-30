// Settings → Online Sources in the Music window: which sources Search → Online asks.
import { useEffect, useState } from 'react';
import { usableSources } from '../../libs/music/sources/sourceRegistry';

const ABOUT = {
  audius: 'Full songs from independent artists',
  archive: 'Full songs under Creative Commons licences',
  jamendo: 'Full songs under Creative Commons licences',
  apple: 'The mainstream catalogue, as 30-second previews',
};

export default function OnlineSettings({ off, onChange }) {
  const [sources, setSources] = useState([]);
  useEffect(() => {
    let open = true;
    usableSources().then((list) => open && setSources(list));
    return () => {
      open = false;
    };
  }, []);

  return (
    <div className="settings-section online-settings">
      <h3>Online Sources</h3>
      {sources.map((source) => (
        <label key={source.id}>
          <span>
            <strong>{source.name}</strong>
            <small>{ABOUT[source.id]}</small>
          </span>
          <input
            type="checkbox"
            className="settings-switch"
            checked={!off.includes(source.id)}
            onChange={(e) => onChange(e.target.checked ? off.filter((id) => id !== source.id) : [...off, source.id])}
          />
        </label>
      ))}
      <p>Searches go straight to these services when you use Search → Online. Nothing is sent before that.</p>
    </div>
  );
}
