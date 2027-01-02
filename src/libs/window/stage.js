// What's in front on the page: the desktop, an app window, or a panel over everything
// (Spotlight, Apps, Control Center, Notification Center, Edit Widgets, an alert). Windows come from
// windowRegistry.js; panels report here with usePanelOpen(). Stage.jsx writes it on <html> as
// data-iw-stage for themes, and the key prompts show the keys that work there.
import { useEffect, useSyncExternalStore } from 'react';
import { useWindows } from './windowRegistry';
import { playUiSound } from '../theme/sounds';

let panels = Object.freeze([]); // in the order they opened
const listeners = new Set();
function setPanels(next) {
  panels = Object.freeze(next);
  for (const listener of [...listeners]) listener();
}
const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const getPanels = () => panels;

/** Reports a panel as open while `open` is true. */
export function usePanelOpen(id, open) {
  useEffect(() => {
    if (!open) return undefined;
    setPanels([...panels.filter((p) => p !== id), id]);
    const sound = id !== 'dialog'; // alerts have their own (DialogHost.jsx)
    if (sound) playUiSound('panelOpen');
    return () => {
      setPanels(panels.filter((p) => p !== id));
      if (sound) playUiSound('panelClose');
    };
  }, [id, open]);
}

/** The stage for these panels and front window: { stage: 'desktop' | 'window' | 'panel', id }. */
export function stageOf(openPanels, front) {
  const panel = openPanels[openPanels.length - 1];
  if (panel) return { stage: 'panel', id: panel };
  if (front) return { stage: 'window', id: front.app };
  return { stage: 'desktop', id: null };
}

export function useStage() {
  const open = useSyncExternalStore(subscribe, getPanels, getPanels);
  const { front } = useWindows();
  return { ...stageOf(open, front), front };
}
