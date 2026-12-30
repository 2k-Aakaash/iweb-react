import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { createOnlineSearch, withoutDuplicates } from './sourceManager';

/** Searches the online sources for `query` while `active`. */
export function useOnlineSearch(query, active, sourcesOff) {
  const [search] = useState(() => createOnlineSearch());
  const state = useSyncExternalStore(search.subscribe, search.getState);

  useEffect(() => {
    search.setQuery(active ? query : null, sourcesOff);
  }, [search, query, active, sourcesOff]);
  useEffect(() => () => search.setQuery(null), [search]);

  const sections = useMemo(() => withoutDuplicates(state.sections), [state.sections]);
  return { query: state.query, sections, more: search.more, submit: search.submit };
}
