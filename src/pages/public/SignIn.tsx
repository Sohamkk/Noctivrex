import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { AuthFrame } from '../../components/auth/AuthFrame';
import { useAuth } from '../../lib/auth/AuthProvider';
import { getSupabaseClient } from '../../lib/supabase/client';

export default function SignIn() {
  const { user, loading, error: authError } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (loading) return <div className="skeleton" />;
  if (user) return <Navigate to="/app" replace />;

  async function signInWithEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const client = getSupabaseClient();
    if (!client) {
      toast.error('Authentication is not configured.');
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await client.auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        toast.error('Unable to sign in', { description: error.message });
      } else {
        navigate('/app', { replace: true });
      }
    } catch (error) {
      toast.error('Unable to sign in', {
        description: error instanceof Error ? error.message : 'Please try again.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function signInWithGoogle() {
    const client = getSupabaseClient();
    if (!client) {
      toast.error('Authentication is not configured.');
      return;
    }

    try {
      const { error } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin },
      });
      if (error) toast.error('Unable to start Google sign-in', { description: error.message });
    } catch (error) {
      toast.error('Unable to start Google sign-in', {
        description: error instanceof Error ? error.message : 'Please try again.',
      });
    }
  }

  return (
    <AuthFrame
      eyebrow="Welcome back"
      title="Your next good day starts here."
      description="Sign in to pick up where you left off."
    >
      <div className="account-card-heading">
        <h2>Sign in</h2>
        <p>Use your email and password.</p>
      </div>
      {authError && <p className="form-alert" role="alert">{authError}</p>}
      <form className="account-form" onSubmit={signInWithEmail}>
        <label>
          Email
          <input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        <button className="button button-dark account-submit" type="submit" disabled={submitting}>
          {submitting ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
      <div className="account-divider"><span>or</span></div>
      <button className="button account-google" type="button" onClick={signInWithGoogle}>
        <span className="google-g" aria-hidden="true">G</span>
        Continue with Google
      </button>
      <p className="account-switch">
        New to Noctivrex? <Link to="/signup">Create an account</Link>
      </p>
    </AuthFrame>
  );
}
