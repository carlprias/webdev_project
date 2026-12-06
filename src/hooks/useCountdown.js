import { useCallback, useEffect, useState } from 'react';

/** Counts down whole seconds from `start`; call restart(n) to begin again. */
export default function useCountdown(start = 0) {
  const [seconds, setSeconds] = useState(start);

  useEffect(() => {
    if (seconds <= 0) return undefined;
    const id = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [seconds]);

  const restart = useCallback((n) => setSeconds(n), []);
  return [seconds, restart];
}

export const formatClock = (total) => {
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
};
