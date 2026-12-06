import { Link } from 'react-router-dom';
import { Logo } from '../../components/brand/Logo';
import { ThemeToggle } from '../../components/ThemeToggle';

export default function NotFound() {
  return (
    <main className="not-found-page">
      <header className="not-found-header">
        <Link className="brand-link" to="/" aria-label="Noctivrex home">
          <Logo variant="full" size={40} />
        </Link>
        <ThemeToggle />
      </header>
      <section className="not-found-content" aria-labelledby="not-found-title">
        <p className="eyebrow">Looks like a wrong turn</p>
        <span className="not-found-number" aria-hidden="true">404</span>
        <h1 id="not-found-title">Off track.</h1>
        <p>The page you’re looking for isn’t here. Let’s get you back to the good stuff.</p>
        <Link className="button button-primary" to="/">
          Back to the starting line
          <svg className="button-arrow" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path d="M3.5 10h12m-5-5 5 5-5 5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </Link>
      </section>
    </main>
  );
}
