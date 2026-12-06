import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { PageHeader } from '../../components/brand/PageHeader';
import { useAuth } from '../../lib/auth/AuthProvider';
import { localDateKey, localDayBounds } from '../../lib/dates';
import { dailyBudget, kcalBurned, stepsFromDistance } from '../../lib/engine/activity';
import { ageFromDob } from '../../lib/engine/schemas';
import { calculateStepProgress } from '../../lib/engine/stepProgress';
import { calcTargets } from '../../lib/engine/targets';
import type { ActivityLevel, Goal, Sex, Slot } from '../../lib/engine/types';
import { callSpotify, type SpotifyPlaylist, type SpotifyPlaylistPage, type SpotifyStatus } from '../../lib/spotify';
import { getSupabaseClient } from '../../lib/supabase/client';
import { estimateWorkoutCalories, recommendedSets, workoutPlans, type WorkoutPlan } from '../../lib/workouts';

interface Profile {
  display_name: string | null;
  sex: Sex;
  date_of_birth: string;
  height_cm: number;
  weight_kg: number;
  goal: Goal;
  pace_kg_per_week: number | null;
  activity_level: ActivityLevel;
  health_flag: boolean | null;
  eat_back_percent: number | null;
  daily_step_goal: number | null;
}

interface ActivityLog {
  id: string;
  type: 'walk' | 'run';
  source: 'manual' | 'gps' | 'strava';
  distance_m: number;
  duration_s: number | null;
  steps: number | null;
  kcal: number;
  started_at: string;
}

interface FoodLog {
  id: string;
  food_name: string;
  meal_slot: Slot;
  kcal: number;
}

interface WeightLog {
  logged_on: string;
  weight_kg: number;
}

interface WorkoutLog {
  id: string;
  workout_type: 'bodyweight' | 'gym';
  workout_name: string;
  duration_minutes: number;
  kcal_estimate: number;
  completed_at: string;
}

const mealNames: Record<Slot, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  dinner: 'Dinner',
  snack: 'Snack',
};

function numberValue(value: number | string | null | undefined): number {
  return Number(value ?? 0);
}

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const today = localDateKey();
  const { start, end } = useMemo(() => localDayBounds(), []);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [activities, setActivities] = useState<ActivityLog[]>([]);
  const [spotifyStatus, setSpotifyStatus] = useState<SpotifyStatus>({ connected: false });
  const [spotifyPlaylists, setSpotifyPlaylists] = useState<SpotifyPlaylist[]>([]);
  const [spotifyTotal, setSpotifyTotal] = useState(0);
  const [spotifyNextOffset, setSpotifyNextOffset] = useState<number | null>(null);
  const [spotifyError, setSpotifyError] = useState<string | null>(null);
  const [spotifyBusy, setSpotifyBusy] = useState(false);
  const [foodLogs, setFoodLogs] = useState<FoodLog[]>([]);
  const [weightLogs, setWeightLogs] = useState<WeightLog[]>([]);
  const [workoutLogs, setWorkoutLogs] = useState<WorkoutLog[]>([]);
  const [stepCount, setStepCount] = useState('');
  const [weightValue, setWeightValue] = useState('');
  const [foodName, setFoodName] = useState('');
  const [foodCalories, setFoodCalories] = useState('');
  const [mealSlot, setMealSlot] = useState<Slot>('breakfast');
  const [activityType, setActivityType] = useState<'walk' | 'run'>('walk');
  const [distanceKm, setDistanceKm] = useState('');
  const [durationMinutes, setDurationMinutes] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [workoutError, setWorkoutError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [activeWorkout, setActiveWorkout] = useState<WorkoutPlan | null>(null);
  const [completedExercises, setCompletedExercises] = useState<string[]>([]);
  const [workoutStartedAt, setWorkoutStartedAt] = useState<number | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const oauthHandled = useRef(false);
  const spotifyPlaylistsLoaded = useRef(false);
  const oauthCode = searchParams.get('code');
  const oauthState = searchParams.get('state');
  const oauthError = searchParams.get('error');

  useEffect(() => {
    if (!user || (!oauthCode && !oauthError) || oauthHandled.current) return;
    oauthHandled.current = true;
    const callbackCode = oauthCode;
    const callbackState = oauthState;

    async function finishConnection() {
      if (oauthError) {
        setSearchParams({}, { replace: true });
        toast.error('Spotify connection was not completed.', { description: oauthError });
        return;
      }
      if (!callbackCode || !callbackState) {
        setSearchParams({}, { replace: true });
        toast.error('Spotify returned an incomplete authorization response.');
        return;
      }

      setSpotifyBusy(true);
      try {
        await callSpotify('exchange', {
          code: callbackCode,
          state: callbackState,
          redirectTo: `${window.location.origin}/app`,
        });
        toast.success('Your Spotify account is connected.');
        setRefreshKey((key) => key + 1);
      } catch (error) {
        setSpotifyError(error instanceof Error ? error.message : 'Please try again.');
        toast.error('Could not connect Spotify', {
          description: error instanceof Error ? error.message : 'Please try again.',
        });
      } finally {
        setSpotifyBusy(false);
        setSearchParams({}, { replace: true });
      }
    }

    void finishConnection();
  }, [oauthCode, oauthError, oauthState, setSearchParams, user]);

  useEffect(() => {
    if (!user) return;
    const userId = user.id;
    let active = true;

    async function loadDashboard() {
      setLoading(true);
      setPageError(null);
      setWorkoutError(null);
      const client = getSupabaseClient();
      if (!client) {
        setPageError('Supabase authentication is not configured.');
        setLoading(false);
        return;
      }

      const { data: profileData, error: profileError } = await client
        .from('profiles')
        .select('display_name, sex, date_of_birth, height_cm, weight_kg, goal, pace_kg_per_week, activity_level, health_flag, eat_back_percent, daily_step_goal, onboarding_completed')
        .eq('id', userId)
        .maybeSingle();

      if (!active) return;
      if (profileError) {
        setPageError(profileError.message);
        setLoading(false);
        return;
      }
      if (
        !profileData ||
        profileData.onboarding_completed !== true ||
        !profileData.sex ||
        !profileData.date_of_birth ||
        profileData.height_cm === null ||
        profileData.weight_kg === null ||
        !profileData.goal ||
        !profileData.activity_level
      ) {
        navigate('/onboarding', { replace: true });
        setLoading(false);
        return;
      }

      setProfile({
        display_name: profileData.display_name,
        sex: profileData.sex,
        date_of_birth: profileData.date_of_birth,
        height_cm: profileData.height_cm,
        weight_kg: profileData.weight_kg,
        goal: profileData.goal,
        pace_kg_per_week: profileData.pace_kg_per_week,
        activity_level: profileData.activity_level,
        health_flag: profileData.health_flag,
        eat_back_percent: profileData.eat_back_percent,
        daily_step_goal: profileData.daily_step_goal,
      });
      setWeightValue(String(profileData.weight_kg ?? ''));
      void callSpotify<SpotifyStatus>('status')
        .then((status) => {
          if (!status || typeof status.connected !== 'boolean') {
            throw new Error('Spotify Edge Function returned an invalid status. Redeploy the Noctivrex Spotify function.');
          }
          if (active) {
            setSpotifyStatus(status);
            setSpotifyError(null);
          }
        })
        .catch((error: unknown) => {
          if (active) {
            setSpotifyError(error instanceof Error ? error.message : 'Unable to load Spotify connection.');
          }
        });

      const [activityResult, foodResult, stepsResult, weightResult, workoutResult] = await Promise.all([
        client.from('activities')
          .select('id, type, source, distance_m, duration_s, steps, kcal, started_at')
          .eq('user_id', userId)
          .gte('started_at', start.toISOString())
          .lt('started_at', end.toISOString())
          .order('started_at', { ascending: false }),
        client.from('food_logs')
          .select('id, food_name, meal_slot, kcal')
          .eq('user_id', userId)
          .eq('logged_on', today)
          .order('created_at', { ascending: false }),
        client.from('step_logs')
          .select('manual_steps')
          .eq('user_id', userId)
          .eq('logged_on', today)
          .maybeSingle(),
        client.from('weight_logs')
          .select('logged_on, weight_kg')
          .eq('user_id', userId)
          .order('logged_on', { ascending: false })
          .limit(7),
        client.from('workout_logs')
          .select('id, workout_type, workout_name, duration_minutes, kcal_estimate, completed_at')
          .eq('user_id', userId)
          .order('completed_at', { ascending: false })
          .limit(5),
      ]);

      if (!active) return;
      const resultError = activityResult.error ?? foodResult.error ?? stepsResult.error ?? weightResult.error;
      if (resultError) {
        setPageError(resultError.message);
        setLoading(false);
        return;
      }

      setActivities((activityResult.data ?? []) as ActivityLog[]);
      setFoodLogs((foodResult.data ?? []) as FoodLog[]);
      setStepCount(String(stepsResult.data?.manual_steps ?? ''));
      setWeightLogs((weightResult.data ?? []) as WeightLog[]);
      if (workoutResult.error) {
        const missingTable = workoutResult.error.code === 'PGRST205' ||
          /Could not find the table ['"]?public\.workout_logs['"]? in the schema cache/i.test(workoutResult.error.message);
        setWorkoutError(missingTable
          ? 'Workout history is not set up yet. Apply supabase/migrations/0003_workout_logs.sql in Supabase, then refresh.'
          : `Unable to load workout history: ${workoutResult.error.message}`);
        setWorkoutLogs([]);
      } else {
        setWorkoutLogs((workoutResult.data ?? []) as WorkoutLog[]);
      }
      setLoading(false);
    }

    void loadDashboard().catch((error: unknown) => {
      if (!active) return;
      const message = error instanceof Error ? error.message : 'Unable to load your tracker.';
      setPageError(message);
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [end, navigate, refreshKey, start, today, user]);

  useEffect(() => {
    if (!spotifyStatus.connected || spotifyPlaylistsLoaded.current) return;
    spotifyPlaylistsLoaded.current = true;
    let active = true;
    setSpotifyBusy(true);
    void fetchSpotifyPlaylists(0, false)
      .catch((error: unknown) => {
        if (active) setSpotifyError(error instanceof Error ? error.message : 'Unable to load your playlists.');
      })
      .finally(() => {
        if (active) setSpotifyBusy(false);
      });
    return () => {
      active = false;
    };
  }, [spotifyStatus.connected]);

  useEffect(() => {
    if (workoutStartedAt === null) return;
    const timer = window.setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - workoutStartedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [workoutStartedAt]);

  const targets = useMemo(() => {
    if (!profile) return null;
    return calcTargets({
      sex: profile.sex,
      age: ageFromDob(profile.date_of_birth),
      heightCm: numberValue(profile.height_cm),
      weightKg: numberValue(profile.weight_kg),
      activity: profile.activity_level,
      goal: profile.goal,
      paceKgPerWeek: numberValue(profile.pace_kg_per_week),
      healthFlag: profile.health_flag ?? false,
    });
  }, [profile]);
  const activityCalories = activities.reduce((total, activity) => total + numberValue(activity.kcal), 0);
  const workoutCalories = workoutLogs.reduce((total, workout) => total + numberValue(workout.kcal_estimate), 0);
  const consumedCalories = foodLogs.reduce((total, food) => total + numberValue(food.kcal), 0);
  const stepProgress = profile
    ? calculateStepProgress(
      Number(stepCount || 0),
      activities.map((activity) => numberValue(activity.steps)),
      profile.height_cm,
      profile.sex,
      profile.weight_kg,
    )
    : { totalSteps: Number(stepCount || 0), activitySteps: 0, additionalSteps: 0, additionalCalories: 0 };
  const stepCalories = Math.round(stepProgress.additionalCalories);
  const movementCalories = activityCalories + workoutCalories + stepCalories;
  const calorieBudget = targets
    ? dailyBudget(targets.calorieTarget, profile?.eat_back_percent ?? 50, movementCalories)
    : 0;
  const caloriesRemaining = calorieBudget - consumedCalories;
  const dailyStepGoal = profile?.daily_step_goal ?? 8000;
  const stepProgressPercent = Math.min(100, Math.round((stepProgress.totalSteps / dailyStepGoal) * 100));

  async function signOut() {
    const client = getSupabaseClient();
    if (!client) {
      toast.error('Authentication is not configured.');
      return;
    }
    try {
      const { error } = await client.auth.signOut();
      if (error) toast.error('Unable to sign out', { description: error.message });
      else navigate('/signin', { replace: true });
    } catch (error) {
      toast.error('Unable to sign out', {
        description: error instanceof Error ? error.message : 'Please try again.',
      });
    }
  }

  async function connectSpotify() {
    setSpotifyBusy(true);
    setSpotifyError(null);
    try {
      const { authorizeUrl } = await callSpotify<{ authorizeUrl: string }>('start', {
        redirectTo: `${window.location.origin}/app`,
      });
      const parsed = new URL(authorizeUrl);
      if (parsed.origin !== 'https://accounts.spotify.com') {
        throw new Error('Received an invalid Spotify authorization URL.');
      }
      oauthHandled.current = false;
      window.location.assign(parsed.toString());
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Please try again.';
      setSpotifyError(message);
      toast.error('Unable to start Spotify connection', { description: message });
      setSpotifyBusy(false);
    }
  }

  async function fetchSpotifyPlaylists(offset: number, append: boolean) {
    setSpotifyError(null);
    const page = await callSpotify<SpotifyPlaylistPage>('playlists', { offset });
    setSpotifyPlaylists((current) => append ? [...current, ...page.items] : page.items);
    setSpotifyTotal(page.total);
    setSpotifyNextOffset(page.nextOffset);
    return page;
  }

  async function refreshSpotifyPlaylists(offset = 0, append = false) {
    setSpotifyBusy(true);
    setSpotifyError(null);
    try {
      const page = await fetchSpotifyPlaylists(offset, append);
      toast.success(append ? 'More Spotify playlists loaded.' : 'Spotify playlists refreshed.');
      return page;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Please try again.';
      setSpotifyError(message);
      toast.error('Unable to load Spotify playlists', { description: message });
      return null;
    } finally {
      setSpotifyBusy(false);
    }
  }

  async function disconnectSpotify() {
    setSpotifyBusy(true);
    setSpotifyError(null);
    try {
      await callSpotify('disconnect');
      setSpotifyStatus({ connected: false });
      setSpotifyPlaylists([]);
      setSpotifyTotal(0);
      setSpotifyNextOffset(null);
      spotifyPlaylistsLoaded.current = false;
      toast.success('Spotify disconnected from Noctivrex.');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Please try again.';
      setSpotifyError(message);
      toast.error('Unable to disconnect Spotify', { description: message });
    } finally {
      setSpotifyBusy(false);
    }
  }

  function startWorkout(plan: WorkoutPlan) {
    setActiveWorkout(plan);
    setCompletedExercises([]);
    setWorkoutStartedAt(Date.now());
    setElapsedSeconds(0);
  }

  function cancelWorkout() {
    setActiveWorkout(null);
    setCompletedExercises([]);
    setWorkoutStartedAt(null);
    setElapsedSeconds(0);
  }

  async function finishWorkout() {
    if (!activeWorkout || !profile || !user || workoutStartedAt === null) return;
    if (!activeWorkout.exercises.every((exercise) => completedExercises.includes(exercise.id))) {
      toast.error('Complete each exercise before saving the workout.');
      return;
    }

    const duration = Math.max(1, Math.ceil((Date.now() - workoutStartedAt) / 60_000));
    if (duration > 180) {
      toast.error('Workout duration exceeded 3 hours. Cancel and restart the session to log it.');
      return;
    }
    const calories = estimateWorkoutCalories(profile.weight_kg, activeWorkout.met, duration);

    await submitLog(async () => {
      const client = getSupabaseClient();
      if (!client) throw new Error('Authentication is not configured.');
      const { error } = await client.from('workout_logs').insert({
        user_id: user.id,
        workout_type: activeWorkout.kind,
        workout_name: activeWorkout.title,
        duration_minutes: duration,
        kcal_estimate: calories,
      });
      if (error) throw error;
    }, `Workout saved. About ${calories} kcal estimated.`, cancelWorkout);
  }

  async function saveSteps(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = Number(stepCount);
    if (!Number.isInteger(value) || value < 0 || value > 100000) {
      toast.error('Enter a valid step count between 0 and 100,000.');
      return;
    }
    await submitLog(async () => {
      const client = getSupabaseClient();
      if (!client || !user) throw new Error('Authentication is not configured.');
      const { error } = await client.from('step_logs').upsert({
        user_id: user.id,
        logged_on: today,
        manual_steps: value,
      }, { onConflict: 'user_id,logged_on' });
      if (error) throw error;
    }, 'Steps saved.');
  }

  async function saveWeight(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = Number(weightValue);
    if (!Number.isFinite(value) || value < 30 || value > 250) {
      toast.error('Enter a weight between 30 and 250 kg.');
      return;
    }
    await submitLog(async () => {
      const client = getSupabaseClient();
      if (!client || !user) throw new Error('Authentication is not configured.');
      const { error: logError } = await client.from('weight_logs').upsert({
        user_id: user.id,
        logged_on: today,
        weight_kg: value,
      }, { onConflict: 'user_id,logged_on' });
      if (logError) throw logError;

      const { error: profileError } = await client.from('profiles')
        .update({ weight_kg: value })
        .eq('id', user.id);
      if (profileError) throw profileError;
    }, 'Weight check-in saved.');
  }

  async function saveFood(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const calories = Number(foodCalories);
    if (!foodName.trim() || foodName.trim().length > 120 || !Number.isInteger(calories) || calories < 0 || calories > 10000) {
      toast.error('Enter a food name and a valid calorie amount.');
      return;
    }
    await submitLog(async () => {
      const client = getSupabaseClient();
      if (!client || !user) throw new Error('Authentication is not configured.');
      const { error } = await client.from('food_logs').insert({
        user_id: user.id,
        logged_on: today,
        meal_slot: mealSlot,
        food_name: foodName.trim(),
        source: 'custom',
        kcal: calories,
      });
      if (error) throw error;
    }, 'Food logged.', () => {
      setFoodName('');
      setFoodCalories('');
    });
  }

  async function saveActivity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const distance = Number(distanceKm) * 1000;
    const minutes = durationMinutes === '' ? null : Number(durationMinutes);
    if (!Number.isFinite(distance) || distance <= 0 || distance > 100000) {
      toast.error('Enter a distance greater than 0 and no more than 100 km.');
      return;
    }
    if (minutes !== null && (!Number.isFinite(minutes) || minutes <= 0 || minutes > 1440)) {
      toast.error('Enter a duration between 1 and 1,440 minutes.');
      return;
    }
    if (!profile) return;

    const steps = stepsFromDistance(distance, profile.height_cm, profile.sex, activityType);
    const calories = Math.round(kcalBurned(distance, profile.weight_kg, activityType));
    await submitLog(async () => {
      const client = getSupabaseClient();
      if (!client || !user) throw new Error('Authentication is not configured.');
      const { error } = await client.from('activities').insert({
        user_id: user.id,
        type: activityType,
        source: 'manual',
        started_at: new Date().toISOString(),
        duration_s: minutes === null ? null : Math.round(minutes * 60),
        distance_m: distance,
        steps,
        kcal: calories,
      });
      if (error) throw error;
    }, `${activityType === 'walk' ? 'Walk' : 'Run'} saved. Calories are an estimate.`, () => {
      setDistanceKm('');
      setDurationMinutes('');
    });
  }

  async function submitLog(
    save: () => Promise<void>,
    successMessage: string,
    afterSuccess?: () => void,
  ) {
    setSubmitting(true);
    try {
      await save();
      afterSuccess?.();
      toast.success(successMessage);
      setRefreshKey((key) => key + 1);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Please try again.';
      toast.error('Unable to save entry', { description: message });
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <div className="skeleton" />;

  return (
    <div className="app-page">
      <PageHeader actions={
        <button className="button button-quiet header-signout" type="button" onClick={signOut}>
          Sign out
        </button>
      } />
      <main className="app-content page-width">
        <section className="dashboard-welcome">
          <div>
            <p className="eyebrow">{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
            <h1>Keep your rhythm{profile?.display_name ? `, ${profile.display_name.split(' ')[0]}` : ''}.</h1>
            <p>Small, steady check-ins add up. Here’s your day so far.</p>
          </div>
          <span className="dashboard-badge">YOUR TRACKER</span>
        </section>

        {pageError && <p className="form-alert" role="alert">{pageError}</p>}

        {targets && profile && (
          <>
            <section className="stats-grid" aria-label="Today's progress">
              <article className="stat-card stat-card-primary">
                <span>Calories remaining</span>
                <strong>{caloriesRemaining.toLocaleString()}</strong>
                <small>of {calorieBudget.toLocaleString()} kcal · estimate</small>
              </article>
              <article className="stat-card">
                <span>Calories eaten</span>
                <strong>{consumedCalories.toLocaleString()}</strong>
                <small>of {targets.calorieTarget.toLocaleString()} suggested kcal · {foodLogs.length} food {foodLogs.length === 1 ? 'entry' : 'entries'}</small>
              </article>
              <article className="stat-card">
                <span>Activity burn</span>
                <strong>{movementCalories.toLocaleString()}</strong>
                <small>~{activityCalories.toLocaleString()} walks/runs · ~{workoutCalories.toLocaleString()} workouts · ~{stepCalories.toLocaleString()} extra steps</small>
              </article>
              <article className="stat-card">
                <span>Steps</span>
                <strong>{stepProgress.totalSteps.toLocaleString()}</strong>
                <small>goal {dailyStepGoal.toLocaleString()}</small>
                <div
                  className="step-progress-track"
                  role="progressbar"
                  aria-label="Daily step goal progress"
                  aria-valuemin={0}
                  aria-valuemax={dailyStepGoal}
                  aria-valuenow={Math.min(stepProgress.totalSteps, dailyStepGoal)}
                >
                  <span style={{ width: `${stepProgressPercent}%` }} />
                </div>
              </article>
            </section>

            <section className="target-strip" aria-label="Daily nutrition targets">
              <div>
                <span>Suggested daily calories</span>
                <strong>{targets.calorieTarget.toLocaleString()} <small>kcal</small></strong>
              </div>
              <div>
                <span>Protein</span>
                <strong>{targets.proteinG} <small>g</small></strong>
              </div>
              <div>
                <span>Carbs</span>
                <strong>{targets.carbsG} <small>g</small></strong>
              </div>
              <div>
                <span>Fat</span>
                <strong>{targets.fatG} <small>g</small></strong>
              </div>
              <p>Estimated from your age, height, weight, sex, activity level, and goal. Food eaten starts at 0; your suggested target is personalized. The allowance includes {profile.eat_back_percent ?? 50}% of estimated activity. Not medical advice.</p>
            </section>

            <section className="workout-section" aria-labelledby="workout-title">
              <div className="workout-section-heading">
                <div>
                  <span className="eyebrow">TRAINING / PERSONALIZED START</span>
                  <h2 id="workout-title">Build strength at your pace.</h2>
                </div>
                <p>{recommendedSets(profile.activity_level)} sets per exercise, based on your selected activity level. Choose a bodyweight or gym session.</p>
              </div>
              {workoutError && <p className="form-alert" role="alert">{workoutError}</p>}
              <div className="workout-plan-grid">
                {workoutPlans.map((plan) => (
                  <article className="workout-plan-card" key={plan.id}>
                    <span className="workout-kind">{plan.kind === 'bodyweight' ? 'NO GYM NEEDED' : 'GYM SESSION'}</span>
                    <h3>{plan.title}</h3>
                    <p>{plan.description}</p>
                    <ul>
                      {plan.exercises.map((exercise) => (
                        <li key={exercise.id}>{exercise.name}<span>{exercise.prescription}</span></li>
                      ))}
                    </ul>
                    <button
                      className="button button-dark account-submit"
                      type="button"
                      onClick={() => startWorkout(plan)}
                      disabled={Boolean(activeWorkout) || Boolean(workoutError) || submitting}
                    >
                      {activeWorkout?.id === plan.id ? 'Workout in progress' : 'Start this workout'}
                    </button>
                  </article>
                ))}
              </div>

              {activeWorkout && (
                <section className="workout-session" aria-labelledby="active-workout-title">
                  <div className="workout-session-heading">
                    <div>
                      <span className="eyebrow">SESSION IN PROGRESS</span>
                      <h3 id="active-workout-title">{activeWorkout.title}</h3>
                    </div>
                    <span className="workout-timer" aria-live="off">
                      {Math.floor(elapsedSeconds / 60)}:{String(elapsedSeconds % 60).padStart(2, '0')}
                    </span>
                  </div>
                  <p className="workout-safety-note">Complete each exercise at a comfortable pace; rest 45–90 seconds between sets. Start light, take breaks, and stop if something hurts.</p>
                  <div className="workout-exercise-list">
                    {activeWorkout.exercises.map((exercise) => (
                      <label className="workout-exercise" key={exercise.id}>
                        <input
                          type="checkbox"
                          checked={completedExercises.includes(exercise.id)}
                          onChange={(event) => {
                            setCompletedExercises((current) => event.target.checked
                              ? [...current, exercise.id]
                              : current.filter((id) => id !== exercise.id));
                          }}
                        />
                        <span className="workout-exercise-copy">
                          <strong>{exercise.name} <small>{recommendedSets(profile.activity_level)} × {exercise.prescription}</small></strong>
                          <span>{exercise.coaching}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                  <div className="workout-session-actions">
                    <button
                      className="button button-dark"
                      type="button"
                      onClick={finishWorkout}
                      disabled={submitting || completedExercises.length !== activeWorkout.exercises.length}
                    >
                      {submitting ? 'Saving workout…' : 'Finish and save'}
                    </button>
                    <button className="button button-quiet" type="button" onClick={cancelWorkout} disabled={submitting}>
                      Cancel session
                    </button>
                  </div>
                </section>
              )}

              {workoutLogs.length > 0 && (
                <div className="workout-history">
                  <h3>Recent sessions</h3>
                  <ul className="log-list">
                    {workoutLogs.map((workout) => (
                      <li key={workout.id}>
                        <span>
                          <strong>{workout.workout_name}</strong>
                          <small>{new Date(workout.completed_at).toLocaleDateString()} · {workout.duration_minutes} min</small>
                        </span>
                        <span className="log-value">~{workout.kcal_estimate} kcal</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

            <section className="spotify-panel" aria-labelledby="spotify-title">
              <div className="spotify-panel-heading">
                <div>
                  <span className="eyebrow">YOUR MUSIC / YOUR ACCOUNT</span>
                  <h2 id="spotify-title">Your Spotify playlists.</h2>
                  <p>Connect your own Spotify account to browse your playlists and open them in Spotify.</p>
                </div>
                <div className="spotify-actions">
                  {spotifyStatus.connected ? (
                    <>
                      <button className="button button-dark" type="button" onClick={() => void refreshSpotifyPlaylists()} disabled={spotifyBusy || submitting}>
                        {spotifyBusy ? 'Loading…' : 'Refresh playlists'}
                      </button>
                      <button className="button button-quiet" type="button" onClick={disconnectSpotify} disabled={spotifyBusy || submitting}>
                        Disconnect
                      </button>
                    </>
                  ) : (
                    <button className="button button-dark" type="button" onClick={connectSpotify} disabled={spotifyBusy || submitting}>
                      {spotifyBusy ? 'Connecting…' : 'Connect Spotify'}
                    </button>
                  )}
                </div>
              </div>
              {spotifyError && <p className="integration-error" role="status">{spotifyError}</p>}
              {spotifyStatus.connected && (
                <>
                  <p className="spotify-account-note">Connected to your signed-in Spotify account. Noctivrex only requests permission to read your playlists.</p>
                  {spotifyPlaylists.length > 0 ? (
                    <>
                      <div className="spotify-playlist-grid">
                        {spotifyPlaylists.map((playlist) => (
                          <article className="spotify-playlist" key={playlist.id}>
                            {playlist.imageUrl
                              ? <img src={playlist.imageUrl} alt="" loading="lazy" />
                              : <div className="spotify-playlist-placeholder" aria-hidden="true">♫</div>}
                            <div className="spotify-playlist-copy">
                              <h3>{playlist.name}</h3>
                              <p>{playlist.trackCount} tracks{playlist.description ? ` · ${playlist.description}` : ''}</p>
                              <a href={playlist.spotifyUrl} target="_blank" rel="noopener noreferrer">
                                Open in Spotify <span aria-hidden="true">↗</span>
                              </a>
                            </div>
                          </article>
                        ))}
                      </div>
                      <p className="spotify-count">Showing {spotifyPlaylists.length} of {spotifyTotal} playlists.</p>
                    </>
                  ) : (
                    <p className="spotify-account-note">
                      {spotifyBusy ? 'Loading your private playlists…' : 'No playlists found yet. Refresh to check your Spotify account.'}
                    </p>
                  )}
                  {spotifyNextOffset !== null && (
                    <button
                      className="button button-quiet spotify-more"
                      type="button"
                      onClick={() => void refreshSpotifyPlaylists(spotifyNextOffset, true)}
                      disabled={spotifyBusy}
                    >
                      Load more playlists
                    </button>
                  )}
                </>
              )}
            </section>

            <section className="tracker-grid">
              <article className="tracker-card">
                <div className="tracker-card-heading">
                  <span className="eyebrow">01 / Movement</span>
                  <h2>Log a walk or run</h2>
                </div>
                <form className="tracker-form" onSubmit={saveActivity}>
                  <label>
                    Activity
                    <select value={activityType} onChange={(event) => setActivityType(event.target.value as 'walk' | 'run')}>
                      <option value="walk">Walk</option>
                      <option value="run">Run</option>
                    </select>
                  </label>
                  <label>
                    Distance (km)
                    <input type="number" min="0.1" max="100" step="0.1" required value={distanceKm} onChange={(event) => setDistanceKm(event.target.value)} />
                  </label>
                  <label>
                    Duration (minutes)
                    <input type="number" min="1" max="1440" step="1" value={durationMinutes} onChange={(event) => setDurationMinutes(event.target.value)} />
                  </label>
                  <p className="field-hint">Calories and steps are estimates based on distance and your profile.</p>
                  <button className="button button-dark account-submit" type="submit" disabled={submitting}>Save activity</button>
                </form>
                {activities.length > 0 && (
                  <ul className="log-list">
                    {activities.map((activity) => (
                      <li key={activity.id}>
                        <span><strong>{activity.type === 'walk' ? 'Walk' : 'Run'}{activity.source === 'strava' ? ' · Imported' : ''}</strong><small>{(numberValue(activity.distance_m) / 1000).toFixed(1)} km · {numberValue(activity.steps).toLocaleString()} estimated steps</small></span>
                        <span className="log-value">~{Math.round(numberValue(activity.kcal))} kcal</span>
                      </li>
                    ))}
                  </ul>
                )}
              </article>

              <article className="tracker-card">
                <div className="tracker-card-heading">
                  <span className="eyebrow">02 / Nutrition</span>
                  <h2>Log what you ate</h2>
                </div>
                <form className="tracker-form" onSubmit={saveFood}>
                  <label>
                    Food
                    <input type="text" maxLength={120} required value={foodName} onChange={(event) => setFoodName(event.target.value)} placeholder="e.g. oatmeal" />
                  </label>
                  <div className="form-row">
                    <label>
                      Meal
                      <select value={mealSlot} onChange={(event) => setMealSlot(event.target.value as Slot)}>
                        {Object.entries(mealNames).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
                      </select>
                    </label>
                    <label>
                      Calories (kcal)
                      <input type="number" min="0" max="10000" step="1" required value={foodCalories} onChange={(event) => setFoodCalories(event.target.value)} />
                    </label>
                  </div>
                  <button className="button button-dark account-submit" type="submit" disabled={submitting}>Add food</button>
                </form>
                {foodLogs.length > 0 && (
                  <ul className="log-list">
                    {foodLogs.map((food) => (
                      <li key={food.id}>
                        <span><strong>{food.food_name}</strong><small>{mealNames[food.meal_slot]}</small></span>
                        <span className="log-value">{Math.round(numberValue(food.kcal))} kcal</span>
                      </li>
                    ))}
                  </ul>
                )}
              </article>

              <article className="tracker-card">
                <div className="tracker-card-heading">
                  <span className="eyebrow">03 / Check-in</span>
                  <h2>Update your weight</h2>
                </div>
                <form className="tracker-form compact-form" onSubmit={saveWeight}>
                  <label>
                    Current weight (kg)
                    <input type="number" min="30" max="250" step="0.1" required value={weightValue} onChange={(event) => setWeightValue(event.target.value)} />
                  </label>
                  <button className="button button-dark account-submit" type="submit" disabled={submitting}>Save weight</button>
                </form>
                {weightLogs.length > 0 && (
                  <ul className="log-list">
                    {weightLogs.map((log) => (
                      <li key={log.logged_on}>
                        <span><strong>{new Date(`${log.logged_on}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</strong></span>
                        <span className="log-value">{numberValue(log.weight_kg).toFixed(1)} kg</span>
                      </li>
                    ))}
                  </ul>
                )}
              </article>

              <article className="tracker-card">
                <div className="tracker-card-heading">
                  <span className="eyebrow">04 / Daily movement</span>
                  <h2>Phone or watch steps</h2>
                </div>
                <form className="tracker-form compact-form" onSubmit={saveSteps}>
                  <label>
                    Total steps today
                    <input type="number" min="0" max="100000" step="1" required value={stepCount} onChange={(event) => setStepCount(event.target.value)} placeholder="0" />
                  </label>
                  <button className="button button-dark account-submit" type="submit" disabled={submitting}>Save steps</button>
                </form>
                <p className="step-calorie-estimate">~{stepCalories.toLocaleString()} additional kcal estimate included in today’s activity allowance.</p>
                <p className="tracker-note">Enter your all-day phone/watch total. We compare it with logged activity steps and only estimate extra step calories, avoiding double-counting. Without a device total, logged activity steps still count toward your step goal.</p>
              </article>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
