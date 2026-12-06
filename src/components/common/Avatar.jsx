import { useEffect, useState } from 'react';

/** Image from an authenticated endpoint, falling back to initials when none exists. */
export default function Avatar({ src, name, size = 72, square = false }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [src]);
  const initials = (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');
  const style = { width: size, height: size, fontSize: size * 0.36, borderRadius: square ? 12 : '50%' };
  return (
    <span className="avatar" style={style}>
      {src && !failed ? <img src={src} alt={name ? `${name}` : ''} onError={() => setFailed(true)} /> : <span aria-hidden="true">{initials}</span>}
    </span>
  );
}
