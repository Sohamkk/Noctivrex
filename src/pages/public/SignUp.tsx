import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { AuthFrame } from '../../components/auth/AuthFrame';
import { useAuth } from '../../lib/auth/AuthProvider';
import { getSupabaseClient } from '../../lib/supabase/client';

export default function SignUp() {
  const { user, loading, error: authError } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmationSent, setConfirmationSent] = useState(false);
  const [resendingConfirmation, setResendingConfirmation] = useState(false);

  if (loading) return <div className="skeleton" />;
  if (user) return <Navigate to="/onboarding" replace />;

  async function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const client = getSupabaseClient();
    if (!client) {
      toast.error('Authentication is not configured.');
      return;
    }

    setSubmitting(true);
    try {
      const { data, error } = await client.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: { display_name: name.trim() },
          emailRedirectTo: window.location.origin,
        },
      });

      if (error) {
        toast.error('Unable to create account', { description: error.message });
      } else if (data.session) {
        navigate('/onboarding', { replace: true });
      } else {
        setConfirmationSent(true);
      }
    } catch (error) {
      toast.error('Unable to create account', {
        description: error instanceof Error ? error.message : 'Please try again.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function signUpWithGoogle() {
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

  async function resendConfirmation() {
    const client = getSupabaseClient();
    if (!client) {
      toast.error('Authentication is not configured.');
      return;
    }

    setResendingConfirmation(true);
    try {
      const { error } = await client.auth.resend({
        type: 'signup',
        email: email.trim(),
        options: { emailRedirectTo: window.location.origin },
      });
      if (error) {
        toast.error('Unable to resend confirmation', { description: error.message });
      } else {
        toast.success('If this account needs confirmation, a new link is on the way.');
      }
    } catch (error) {
      toast.error('Unable to resend confirmation', {
        description: error instanceof Error ? error.message : 'Please try again.',
      });
    } finally {
      setResendingConfirmation(false);
    }
  }

  return (
    <AuthFrame
      eyebrow="Start where you are"
      title="Make room for stronger days."
      description="Create your account, then set up a plan that fits your life."
    >
      {confirmationSent ? (
        <div className="account-card-heading" role="status">
          <h2>Check your email</h2>
          <p>
            Check {email} for a confirmation link. Supabase securely manages your password;
            confirm your email before signing in. Check your spam folder if the message is missing.
          </p>
          <button
            className="button account-google"
            type="button"
            onClick={resendConfirmation}
            disabled={resendingConfirmation}
          >
            {resendingConfirmation ? 'Sending…' : 'Resend confirmation email'}
          </button>
          <Link className="account-inline-link" to="/signin">Back to sign in</Link>
        </div>
      ) : (
        <>
          <div className="account-card-heading">
            <h2>Create account</h2>
            <p>Just the essentials to get started.</p>
          </div>
          {authError && <p className="form-alert" role="alert">{authError}</p>}
          <form className="account-form" onSubmit={createAccount}>
            <label>
              Name
              <input
                type="text"
                autoComplete="name"
                minLength={1}
                maxLength={100}
                required
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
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
                autoComplete="new-password"
                minLength={8}
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
              <span className="field-hint">Use at least 8 characters.</span>
            </label>
            <button className="button button-dark account-submit" type="submit" disabled={submitting}>
              {submitting ? 'Creating account…' : 'Create account'}
            </button>
          </form>
          <div className="account-divider"><span>or</span></div>
          <button className="button account-google" type="button" onClick={signUpWithGoogle}>
            <span className="google-g" aria-hidden="true">G</span>
            Continue with Google
          </button>
          <p className="account-switch">
            Already have an account? <Link to="/signin">Sign in</Link>
          </p>
        </>
      )}
    </AuthFrame>
  );
}
