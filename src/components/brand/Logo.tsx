import { useId } from 'react';

interface LogoProps { variant?: 'mark' | 'full' | 'animated'; size?: number }

const FLAME = 'M0 -38C12 -18 30 -6 26 18C23 34 8 40 -2 36C2 24 -6 14 -14 6C-18 18 -26 22 -24 32C-38 18 -34 -4 -20 -18C-8 -28 -2 -28 0 -38Z';

export function Logo({ variant = 'mark', size = 40 }: LogoProps) {
  const uid = useId();
  const blur = `${uid}-blur`;
  const grad = `${uid}-flame`;
  const mark = (
    <svg viewBox="0 0 300 300" width={size} height={size} role="img" aria-label="Noctivrex" className={variant === 'animated' ? 'logo-animated' : undefined}>
      <defs>
        <filter id={blur} x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="9" /></filter>
        <linearGradient id={grad} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#FF5A1F" /><stop offset="1" stopColor="#FFC21F" />
        </linearGradient>
      </defs>
      <circle cx="150" cy="150" r="140" fill="var(--dark)" />
      <circle cx="150" cy="150" r="118" fill="none" stroke="var(--primary)" strokeWidth="14" strokeLinecap="round" strokeDasharray="618 124" opacity="0.55" filter={`url(#${blur})`} />
      <circle className="logo-ring" cx="150" cy="150" r="118" fill="none" stroke="var(--primary)" strokeWidth="14" strokeLinecap="round" strokeDasharray="618 124" />
      <path className="logo-n" d="M96 204V96L204 204V96" fill="none" stroke="#FFFDF7" strokeWidth="22" strokeLinejoin="miter" />
      <path className="logo-flame" d={FLAME} transform="translate(252 90) rotate(24)" fill={`url(#${grad})`} />
    </svg>
  );
  if (variant !== 'full') return mark;
  return (
    <span className="logo-lockup">
      {mark}
      <span>
        <span className="logo-name display" style={{ fontSize: size * 0.7 }}>
          NOCTI<span className="logo-accent">VREX</span>
        </span>
        <span className="logo-tagline">SET IT ONCE. WE DO THE MATH.</span>
      </span>
    </span>
  );
}
