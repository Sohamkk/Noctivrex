import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ThemeToggle } from '../ThemeToggle';
import { Logo } from './Logo';

export function PageHeader({ actions }: { actions?: ReactNode }) {
  return (
    <header className="product-header page-width">
      <Link className="brand-link" to="/" aria-label="Noctivrex home">
        <Logo variant="full" size={38} />
      </Link>
      <div className="product-header-actions">
        {actions}
        <ThemeToggle />
      </div>
    </header>
  );
}
