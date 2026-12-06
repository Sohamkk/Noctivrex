import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Logo } from '../../components/brand/Logo';
import { ThemeToggle } from '../../components/ThemeToggle';
import { useAuth } from '../../lib/auth/AuthProvider';
import { getSupabaseClient } from '../../lib/supabase/client';
import './Home.css';

const approach = [
  {
    number: '01',
    title: 'Find your baseline',
    description: 'Get a useful daily target built around your body, your goal, and your real routine.',
    label: 'PERSONAL, NOT GENERIC',
  },
  {
    number: '02',
    title: 'Make food make sense',
    description: 'Turn the numbers into flexible meal ideas that work with the way you actually eat.',
    label: 'FLEXIBLE BY DESIGN',
  },
  {
    number: '03',
    title: 'Keep moving forward',
    description: 'Let your activity inform your plan, so consistency can matter more than perfection.',
    label: 'BUILT FOR REAL LIFE',
  },
];

function ArrowIcon() {
  return (
    <svg className="button-arrow" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M3.5 10h12m-5-5 5 5-5 5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function Home() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!loading && user) navigate('/app', { replace: true });
  }, [loading, navigate, user]);

  async function signInWithGoogle() {
    try {
      const client = getSupabaseClient();
      if (!client) {
        toast.error('Google sign-in is not configured', {
          description:
            'Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your deployment environment, then redeploy.',
        });
        return;
      }

      const { error } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin },
      });

      if (error) {
        toast.error('Unable to sign in with Google', { description: error.message });
      }
    } catch (error) {
      toast.error('Unable to start Google sign-in', {
        description:
          error instanceof Error ? error.message : 'An unexpected error occurred. Please try again.',
      });
    }
  }

  function closeMenu() {
    setMenuOpen(false);
  }

  return (
    <div className="home-page" id="top">
      <header className="site-header page-width">
        <a className="brand-link" href="#top" aria-label="Noctivrex home" onClick={closeMenu}>
          <Logo variant="full" size={40} />
        </a>

        <button
          className={`menu-toggle${menuOpen ? ' is-open' : ''}`}
          type="button"
          aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={menuOpen}
          aria-controls="primary-navigation"
          onClick={() => setMenuOpen((open) => !open)}
        >
          <span />
          <span />
        </button>

        <nav
          className={`primary-navigation${menuOpen ? ' is-open' : ''}`}
          id="primary-navigation"
          aria-label="Main navigation"
        >
          <a href="#approach" onClick={closeMenu}>The approach</a>
          <a href="#principles" onClick={closeMenu}>Our philosophy</a>
          <Link to="/signin" onClick={closeMenu}>Sign in</Link>
          <a className="mobile-sign-in" href="#get-started" onClick={closeMenu}>Get started</a>
        </nav>

        <ThemeToggle />

        <Link className="button button-dark header-cta" to="/signup">
          Create account <ArrowIcon />
        </Link>
      </header>

      <main>
        <section className="hero page-width" aria-labelledby="hero-title">
          <div className="hero-copy">
            <p className="eyebrow hero-eyebrow"><span /> Nutrition for the long run</p>
            <h1 id="hero-title">
              Good days<br />
              start with<br />
              <em>good fuel.</em>
            </h1>
            <p className="hero-description">
              A smarter way to eat for the life you want to live. Find your targets, build better habits,
              and make room for the miles ahead.
            </p>
            <div className="hero-actions">
              <a className="button button-primary" href="#approach">
                Find your rhythm <ArrowIcon />
              </a>
              <a className="text-link" href="#principles">See what we believe</a>
            </div>
            <div className="hero-footnote">
              <span className="footnote-mark" aria-hidden="true">✳</span>
              <span>Small steps. Stronger days. Your pace.</span>
            </div>
          </div>

          <div className="hero-art-wrap" role="img" aria-label="Noctivrex's approach to everyday nutrition">
            <div className="hero-art">
              <div className="art-topline">
                <span>THE EVERYDAY ATHLETE</span>
                <span className="art-index">NV / 001</span>
              </div>
              <div className="art-orbit orbit-one" />
              <div className="art-orbit orbit-two" />
              <div className="art-sun"><span>FUEL<br />FORWARD</span></div>
              <div className="art-stamp" aria-hidden="true">MOVE<br />WITH<br />INTENT</div>
              <div className="art-caption">
                <span className="caption-line" />
                <span>Built around<br />your actual life.</span>
              </div>
              <div className="art-bottomline">
                <span>MOVE / EAT / REPEAT</span>
                <span>01 — 03</span>
              </div>
            </div>
            <div className="floating-note">
              <span className="note-icon" aria-hidden="true">↗</span>
              <span><strong>Progress,</strong><br />not perfection.</span>
            </div>
          </div>
        </section>

        <div className="ticker" aria-label="Fuel your day. Find your rhythm. Keep moving.">
          <div className="ticker-track" aria-hidden="true">
            <span>Fuel your day</span><i>✳</i><span>Find your rhythm</span><i>✳</i><span>Keep moving</span><i>✳</i>
            <span>Fuel your day</span><i>✳</i><span>Find your rhythm</span><i>✳</i><span>Keep moving</span><i>✳</i>
          </div>
        </div>

        <section className="approach-section page-width" id="approach" aria-labelledby="approach-title">
          <div className="section-heading">
            <div>
              <p className="eyebrow">The Noctivrex approach</p>
              <h2 id="approach-title">A little more<br /><em>in your corner.</em></h2>
            </div>
            <p className="section-intro">
              Nutrition doesn’t need to take over your life. It should help you get more out of it.
            </p>
          </div>

          <div className="approach-grid">
            {approach.map((item) => (
              <article className="approach-card" key={item.number}>
                <div className="card-topline">
                  <span className="card-number">{item.number}</span>
                  <span className="card-spark" aria-hidden="true">↗</span>
                </div>
                <div className="card-rule" />
                <p className="card-label">{item.label}</p>
                <h3>{item.title}</h3>
                <p className="card-description">{item.description}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="principles-section" id="principles" aria-labelledby="principles-title">
          <div className="principles-inner page-width">
            <div className="principles-mark" aria-hidden="true">
              <span>NV</span>
              <i />
            </div>
            <div className="principles-copy">
              <p className="eyebrow">A note on the process</p>
              <h2 id="principles-title">Your plan should<br />fit <em>your life.</em></h2>
              <p>
                No all-or-nothing rules. No pretending every day looks the same. Just practical guidance
                to help you keep showing up for what matters to you.
              </p>
              <a className="principles-link" href="#get-started">Start where you are <ArrowIcon /></a>
            </div>
            <div className="principles-aside">
              <span className="aside-number">01<span>/</span>03</span>
              <span className="aside-caption">CONSISTENCY<br />OVER PERFECTION</span>
            </div>
          </div>
        </section>

        <section className="get-started-section page-width" id="get-started" aria-labelledby="get-started-title">
          <div className="get-started-copy">
            <p className="eyebrow">Your next chapter</p>
            <h2 id="get-started-title">Ready when<br /><em>you are.</em></h2>
            <p>Make the next good choice the easy one. Start building a routine that moves with you.</p>
          </div>
          <div className="get-started-actions">
            {user ? (
              <Link className="button button-dark" to="/app">Open your tracker <ArrowIcon /></Link>
            ) : (
              <>
                <Link className="button button-dark" to="/signup">Create account <ArrowIcon /></Link>
                <button className="button button-quiet" type="button" onClick={signInWithGoogle}>
                  Continue with Google
                </button>
              </>
            )}
            <span>No perfect day required.</span>
          </div>
          <div className="cta-shape" aria-hidden="true">NV</div>
        </section>
      </main>

      <footer className="site-footer page-width">
        <a className="brand-link footer-brand" href="#top" aria-label="Noctivrex home">
          <Logo variant="full" size={34} />
        </a>
        <p>Set it once. We do the math.</p>
        <a className="back-to-top" href="#top">Back to top ↑</a>
      </footer>
    </div>
  );
}
