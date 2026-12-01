export function MusicIconHeart({ filled = false, className = '' }) {
  return (
    <svg className={className} width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill={filled ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.8"
        d="M12 20.5s-7.2-4.6-7.2-9.8a4.2 4.2 0 0 1 7.2-2.9 4.2 4.2 0 0 1 7.2 2.9c0 5.2-7.2 9.8-7.2 9.8z"
      />
    </svg>
  );
}

export function MusicIconPlus({ className = '' }) {
  return (
    <svg className={className} width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="none" stroke="currentColor" strokeWidth="2" d="M12 5v14M5 12h14" />
    </svg>
  );
}

export function MusicIconVolume({ className = '', muted = false }) {
  return (
    <svg className={className} width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        d="M5 10v4h3l4 3V7L8 10H5zm9.5 2a4.5 4.5 0 0 0-2-3.7M16 6.8a8 8 0 0 1 0 10.4"
      />
      {muted ? (
        <path
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          d="M4 4l16 16"
        />
      ) : null}
    </svg>
  );
}

export function MusicIconClose({ className = '' }) {
  return (
    <svg className={className} width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="none" stroke="currentColor" strokeWidth="2" d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

export function MusicIconUpload({ className = '' }) {
  return (
    <svg className={className} width="28" height="28" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        d="M12 16V6m0 0l-4 4m4-4 4 4M5 19h14"
      />
    </svg>
  );
}

export function MusicIconImage({ className = '' }) {
  return (
    <svg className={className} width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="4" y="5" width="16" height="14" rx="2" stroke="currentColor" fill="none" strokeWidth="1.6" />
      <circle cx="9" cy="10" r="1.5" fill="currentColor" />
      <path fill="none" stroke="currentColor" strokeWidth="1.6" d="m6 17 4-4 3 3 5-6 3 4" />
    </svg>
  );
}

export function MusicIconCollapse({ className = '' }) {
  return (
    <svg className={className} width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="none" stroke="currentColor" strokeWidth="2" d="M7 14l5-5 5 5" />
    </svg>
  );
}

export function MusicIconChevronDown({ className = '' }) {
  return (
    <svg className={className} width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="none" stroke="currentColor" strokeWidth="2" d="M7 10l5 5 5-5" />
    </svg>
  );
}

export function MusicIconPlay({ className = '' }) {
  return (
    <svg className={className} width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M8 5v14l11-7z" />
    </svg>
  );
}

export function MusicIconPause({ className = '' }) {
  return (
    <svg className={className} width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M7 6h4v12H7zm6 0h4v12h-4z" />
    </svg>
  );
}