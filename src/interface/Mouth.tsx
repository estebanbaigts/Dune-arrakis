/** A microphone, struck through as long as it is closed. */
export function Microphone({ open }: { open: boolean }) {
  return (
    <svg viewBox="-12 -12 24 24" aria-hidden="true">
      <path d="M0 -10A3.4 3.4 0 0 1 3.4 -6.6V-1.4A3.4 3.4 0 0 1 -3.4 -1.4V-6.6A3.4 3.4 0 0 1 0 -10ZM-6.6 -2A6.6 6.6 0 0 0 6.6 -2M0 4.6V9M-3.6 9H3.6" />
      {!open && <path d="M-9 -9L9 9" />}
    </svg>
  );
}

/** Beside a name: their microphone is open; waves, as they speak. */
export function Mouth({ speaks, name }: { speaks: boolean; name: string }) {
  return speaks ? (
    <span className="waves" role="img" aria-label={name}>
      <i />
      <i />
      <i />
    </span>
  ) : (
    <span className="mouth" role="img" aria-label={name}>
      <Microphone open />
    </span>
  );
}
