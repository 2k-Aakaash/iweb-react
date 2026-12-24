import GlassSurface from '../glass/GlassSurface';
import { ChevronLeftIcon } from './ccIcons';

// A Control Center view (a module opened in place of the grid): a back button, a title, glass.
export default function ViewShell({ title, onBack, children, className = '' }) {
  return (
    <section className={`cc-view glass-host ${className}`} aria-label={title}>
      <GlassSurface preset="tile" />
      <header className="cc-view-head">
        <button type="button" className="cc-view-back" onClick={onBack} aria-label="Back to Control Center">
          <ChevronLeftIcon size={13} />
        </button>
        <h2>{title}</h2>
      </header>
      {children}
    </section>
  );
}
