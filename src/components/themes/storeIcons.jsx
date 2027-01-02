// The Theme Store's line icons (16-unit grid, drawn in the text colour).
const Icon = ({ children }) => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);

export const StarIcon = () => <Icon><path d="M8 1.8l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.6l-3.8 2 .7-4.3-3.1-3 4.3-.6z" /></Icon>;
export const SunIcon = () => <Icon><circle cx="8" cy="8" r="2.8" /><path d="M8 1.5v1.3M8 13.2v1.3M1.5 8h1.3M13.2 8h1.3M3.4 3.4l.9.9M11.7 11.7l.9.9M12.6 3.4l-.9.9M4.3 11.7l-.9.9" /></Icon>;
export const MoonIcon = () => <Icon><path d="M13.6 9.6A5.9 5.9 0 016.4 2.4a5.9 5.9 0 107.2 7.2z" /></Icon>;
export const InstalledIcon = () => <Icon><rect x="1.8" y="2.4" width="12.4" height="8.6" rx="1.8" /><path d="M5.6 13.8h4.8M5.9 6.8l1.5 1.5 2.8-3" /></Icon>;
export const UpdatesIcon = () => <Icon><circle cx="8" cy="8" r="6.3" /><path d="M8 4.8v6M5.6 8.5L8 10.9l2.4-2.4" /></Icon>;
export const SearchIcon = () => <Icon><circle cx="7" cy="7" r="4.4" /><path d="M10.3 10.3l3.6 3.6" /></Icon>;
export const BackIcon = () => <Icon><path d="M9.8 3.2L5 8l4.8 4.8" /></Icon>;
export const ForwardIcon = () => <Icon><path d="M6.2 3.2L11 8l-4.8 4.8" /></Icon>;
export const ShieldIcon = () => <Icon><path d="M8 1.6l5.2 1.9v4c0 3.3-2.1 5.7-5.2 6.9-3.1-1.2-5.2-3.6-5.2-6.9v-4zM5.8 8l1.6 1.6 2.9-3.1" /></Icon>;
export const BrushIcon = () => <Icon><path d="M13.9 2.1c-3 .9-5.8 3.3-7.3 6l1.9 1.9c2.7-1.5 4.7-4.6 5.4-7.9zM6.1 9c-1.6 0-2.5 1.1-2.6 2.4-.1.9-.6 1.6-1.5 1.9 2 1 5.5.7 5.7-2.3" /></Icon>;
