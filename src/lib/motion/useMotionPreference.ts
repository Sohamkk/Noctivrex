import { useEffect, useState } from 'react';

const KEY = 'sf-motion';

/** Returns true when animation is allowed: OS preference and the in-app "Reduce animations" toggle combined. */
export function useMotionPreference(): boolean {
  const query = '(prefers-reduced-motion: reduce)';
  const read = () => !window.matchMedia(query).matches && localStorage.getItem(KEY) !== 'reduce';
  const [allowed, setAllowed] = useState(read);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const update = () => setAllowed(read());
    mq.addEventListener('change', update);
    window.addEventListener('storage', update);
    return () => { mq.removeEventListener('change', update); window.removeEventListener('storage', update); };
  }, []);
  return allowed;
}

export function setReducedMotion(reduce: boolean): void {
  localStorage.setItem(KEY, reduce ? 'reduce' : 'full');
  document.documentElement.dataset.motion = reduce ? 'reduce' : 'full';
  window.dispatchEvent(new Event('storage'));
}
