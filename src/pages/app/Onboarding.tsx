import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { PageHeader } from '../../components/brand/PageHeader';
import { useAuth } from '../../lib/auth/AuthProvider';
import { localDateKey } from '../../lib/dates';
import { ageFromDob, profileSchema } from '../../lib/engine/schemas';
import { calcTargets } from '../../lib/engine/targets';
import type { ActivityLevel, Goal, Sex } from '../../lib/engine/types';
import { getSupabaseClient } from '../../lib/supabase/client';

const adultCutoff = new Date();
adultCutoff.setFullYear(adultCutoff.getFullYear() - 18);

export default function Onboarding() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState(
    String(user?.user_metadata?.display_name ?? user?.user_metadata?.full_name ?? ''),
  );
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [sex, setSex] = useState<Sex>('other');
  const [heightCm, setHeightCm] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [goal, setGoal] = useState<Goal>('maintain');
  const [activity, setActivity] = useState<ActivityLevel>('light');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    const userId = user.id;
    let active = true;

    async function checkProfile() {
      const client = getSupabaseClient();
      if (!client) {
        if (active) {
          setPageError('Supabase authentication is not configured.');
          setLoadingProfile(false);
        }
        return;
      }

      const { data, error } = await client
        .from('profiles')
        .select('display_name, onboarding_completed')
        .eq('id', userId)
        .maybeSingle();

      if (!active) return;
      if (error) {
        setPageError(error.message);
      } else if (data?.onboarding_completed) {
        navigate('/app', { replace: true });
      } else if (data?.display_name) {
        setName(data.display_name);
      }
      setLoadingProfile(false);
    }

    void checkProfile();
    return () => {
      active = false;
    };
  }, [navigate, user]);

  if (!user) return <Navigate to="/signin" replace />;
  if (loadingProfile) return <div className="skeleton" />;

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    const parsed = profileSchema.safeParse({
      sex,
      dateOfBirth,
      heightCm: Number(heightCm),
      weightKg: Number(weightKg),
      goal,
      paceKgPerWeek: goal === 'maintain' ? 0 : 0.25,
      acceptedTerms,
    });

    if (!parsed.success) {
      toast.error('Check your details', { description: parsed.error.issues[0]?.message });
      return;
    }

    const client = getSupabaseClient();
    if (!client) {
      toast.error('Authentication is not configured.');
      return;
    }

    setSaving(true);
    setPageError(null);
    const details = parsed.data;
    const pace = goal === 'maintain' ? 0 : 0.25;
    const targets = calcTargets({
      sex: details.sex,
      age: ageFromDob(details.dateOfBirth),
      heightCm: details.heightCm,
      weightKg: details.weightKg,
      activity,
      goal: details.goal,
      paceKgPerWeek: pace,
      healthFlag: false,
    });
    const effectiveDate = localDateKey();

    try {
      const { error: profileError } = await client.from('profiles').upsert({
        id: user.id,
        display_name: name.trim() || user.email || null,
        sex: details.sex,
        date_of_birth: details.dateOfBirth,
        height_cm: details.heightCm,
        weight_kg: details.weightKg,
        goal: details.goal,
        pace_kg_per_week: pace,
        activity_level: activity,
        health_flag: false,
        onboarding_completed: false,
      }, { onConflict: 'id' });
      if (profileError) throw profileError;

      const { error: weightError } = await client.from('weight_logs').upsert({
        user_id: user.id,
        logged_on: effectiveDate,
        weight_kg: details.weightKg,
      }, { onConflict: 'user_id,logged_on' });
      if (weightError) throw weightError;

      const { error: oldTargetError } = await client.from('targets')
        .delete()
        .eq('user_id', user.id)
        .eq('effective_from', effectiveDate);
      if (oldTargetError) throw oldTargetError;

      const { error: targetError } = await client.from('targets').insert({
        user_id: user.id,
        effective_from: effectiveDate,
        bmr: targets.bmr,
        tdee: targets.tdee,
        calorie_target: targets.calorieTarget,
        protein_g: targets.proteinG,
        carbs_g: targets.carbsG,
        fat_g: targets.fatG,
        water_ml: targets.waterMl,
      });
      if (targetError) throw targetError;

      const { error: completeError } = await client.from('profiles')
        .update({ onboarding_completed: true })
        .eq('id', user.id);
      if (completeError) throw completeError;

      navigate('/app', { replace: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Please try again.';
      setPageError(message);
      toast.error('Unable to save your profile', { description: message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="app-page">
      <PageHeader />
      <main className="app-content page-width">
        <div className="app-heading">
          <p className="eyebrow">Your starting point</p>
          <h1>Build your baseline.</h1>
          <p>Your name and email are already attached to your account. Add a few details to personalize your estimates.</p>
        </div>
        <section className="form-panel">
          <div className="form-panel-heading">
            <div>
              <span className="eyebrow">01 / Profile</span>
              <h2>About you</h2>
            </div>
            <span className="signed-in-email">{user.email}</span>
          </div>
          {pageError && <p className="form-alert" role="alert">{pageError}</p>}
          <form className="profile-form" onSubmit={saveProfile}>
            <label>
              Name
              <input
                type="text"
                autoComplete="name"
                maxLength={100}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <label>
              Date of birth
              <input
                type="date"
                required
                max={localDateKey(adultCutoff)}
                value={dateOfBirth}
                onChange={(event) => setDateOfBirth(event.target.value)}
              />
              {dateOfBirth && (
                <span className="field-hint">Age: {ageFromDob(dateOfBirth)} years</span>
              )}
            </label>
            <label>
              Sex used for estimates
              <select value={sex} onChange={(event) => setSex(event.target.value as Sex)}>
                <option value="female">Female</option>
                <option value="male">Male</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label>
              Height (cm)
              <input
                type="number"
                min="120"
                max="230"
                step="0.1"
                required
                value={heightCm}
                onChange={(event) => setHeightCm(event.target.value)}
              />
            </label>
            <label>
              Current weight (kg)
              <input
                type="number"
                min="30"
                max="250"
                step="0.1"
                required
                value={weightKg}
                onChange={(event) => setWeightKg(event.target.value)}
              />
            </label>
            <label>
              Goal
              <select value={goal} onChange={(event) => setGoal(event.target.value as Goal)}>
                <option value="lose">Lose weight</option>
                <option value="maintain">Maintain</option>
                <option value="gain">Gain weight</option>
              </select>
            </label>
            <label>
              Typical activity
              <select value={activity} onChange={(event) => setActivity(event.target.value as ActivityLevel)}>
                <option value="sedentary">Mostly sitting</option>
                <option value="light">Light activity</option>
                <option value="moderate">Moderately active</option>
                <option value="active">Very active</option>
                <option value="very_active">Highly active</option>
              </select>
            </label>
            <label className="consent-field">
              <input
                type="checkbox"
                required
                checked={acceptedTerms}
                onChange={(event) => setAcceptedTerms(event.target.checked)}
              />
              <span>I understand calorie and activity numbers are estimates, not medical advice.</span>
            </label>
            <button className="button button-dark account-submit" type="submit" disabled={saving}>
              {saving ? 'Saving your profile…' : 'Save and open tracker'}
            </button>
          </form>
        </section>
      </main>
    </div>
  );
}
