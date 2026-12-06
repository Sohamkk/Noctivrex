import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { PageHeader } from '../../components/brand/PageHeader';
import { useAuth } from '../../lib/auth/AuthProvider';
import {
  callBilling,
  loadRazorpayCheckout,
  type SubscriptionPlan,
  type SubscriptionStatus,
} from '../../lib/billing';
import { localDateKey, localDayBounds } from '../../lib/dates';
import { dailyBudget, kcalBurned, stepsFromDistance } from '../../lib/engine/activity';
import { ageFromDob } from '../../lib/engine/schemas';
import { eligibleMeals, generateWeek, thinSlots } from '../../lib/engine/planner';
import { calculateStepProgress } from '../../lib/engine/stepProgress';
import { calcTargets } from '../../lib/engine/targets';
import type { ActivityLevel, DietType, Goal, Meal, PlanItem, Sex, Slot } from '../../lib/engine/types';
import { callSpotify, type SpotifyPlaylist, type SpotifyPlaylistPage, type SpotifyStatus } from '../../lib/spotify';
import { getSupabaseClient } from '../../lib/supabase/client';
import type { Json } from '../../lib/supabase/database.types';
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

const dietNames: Record<DietType, string> = {
  vegan: 'Vegan',
  vegetarian: 'Vegetarian',
  eggetarian: 'Eggetarian',
  pescatarian: 'Pescatarian',
  non_veg: 'Non-vegetarian',
};

interface PlannedMeal extends PlanItem {
  name: string;
  ingredients: string[];
  allergens: string[];
}

interface PlannedDay {
  date: string;
  meals: PlannedMeal[];
}

function numberValue(value: number | string | null | undefined): number {
  return Number(value ?? 0);
}

function mondayDate(date = new Date()): string {
  const monday = new Date(date);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return localDateKey(monday);
}

function isSlot(value: string): value is Slot {
  return value === 'breakfast' || value === 'lunch' || value === 'dinner' || value === 'snack';
}

function stringArray(value: Json | null): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const today = localDateKey();
  const { start, end } = useMemo(() => localDayBounds(), []);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [activities, setActivities] = useState<ActivityLog[]>([]);
  const [subscription, setSubscription] = useState<SubscriptionStatus>({
    active: false,
    status: null,
    plan: null,
    currentPeriodEnd: null,
    cancelAtCycleEnd: false,
  });
  const [billingLoading, setBillingLoading] = useState(true);
  const [billingBusy, setBillingBusy] = useState(false);
  const [billingError, setBillingError] = useState<string | null>(null);
  const [mealPlan, setMealPlan] = useState<PlannedDay[] | null>(null);
  const [mealPlanLoading, setMealPlanLoading] = useState(true);
  const [mealPlanBusy, setMealPlanBusy] = useState(false);
  const [mealPlanError, setMealPlanError] = useState<string | null>(null);
  const [dietType, setDietType] = useState<DietType>('vegan');
  const [mealsPerDay, setMealsPerDay] = useState<3 | 4 | 5>(3);
  const [allergyText, setAllergyText] = useState('');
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
  const weekStart = useMemo(() => mondayDate(), []);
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
    if (!user) return;
    let active = true;
    setBillingLoading(true);
    setBillingError(null);
    void callBilling<SubscriptionStatus>('status')
      .then((status) => {
        if (active) setSubscription(status);
      })
      .catch((error: unknown) => {
        if (active) {
          setBillingError(error instanceof Error ? error.message : 'Unable to load subscription status.');
        }
      })
      .finally(() => {
        if (active) setBillingLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey, user]);

  useEffect(() => {
    if (!user) return;
    const userId = user.id;
    let active = true;
    setMealPlanLoading(true);
    setMealPlanError(null);

    async function loadMealPlan() {
      const client = getSupabaseClient();
      if (!client) throw new Error('Supabase authentication is not configured.');

      const { data: savedPlan, error: savedPlanError } = await client.from('meal_plans')
        .select('id')
        .eq('user_id', userId)
        .eq('week_start', weekStart)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (savedPlanError) throw savedPlanError;
      if (!savedPlan) {
        if (active) setMealPlan(null);
        return;
      }

      const { data: savedItems, error: savedItemsError } = await client.from('meal_plan_items')
        .select('plan_date, slot, meal_id, servings, kcal, protein_g, carbs_g, fat_g')
        .eq('plan_id', savedPlan.id)
        .order('plan_date', { ascending: true });
      if (savedItemsError) throw savedItemsError;
      const mealIds = [...new Set((savedItems ?? []).flatMap((item) => item.meal_id ? [item.meal_id] : []))];
      const mealsById = new Map<string, { name: string; ingredients: string[]; allergens: string[] }>();
      if (mealIds.length > 0) {
        const { data: meals, error: mealsError } = await client.from('meals')
          .select('id, name, ingredients, allergens')
          .in('id', mealIds);
        if (mealsError) throw mealsError;
        for (const meal of meals ?? []) {
          mealsById.set(meal.id, {
            name: meal.name,
            ingredients: stringArray(meal.ingredients),
            allergens: meal.allergens ?? [],
          });
        }
      }

      const mealsByDate = new Map<string, PlannedMeal[]>();
      for (const item of savedItems ?? []) {
        if (!isSlot(item.slot)) throw new Error(`Unknown meal slot in saved plan: ${item.slot}`);
        const meal = item.meal_id ? mealsById.get(item.meal_id) : undefined;
        if (!meal) throw new Error('A saved meal is no longer available. Generate a new plan to replace it.');
        const meals = mealsByDate.get(item.plan_date) ?? [];
        meals.push({
          slot: item.slot,
          mealId: item.meal_id ?? '',
          name: meal.name,
          ingredients: meal.ingredients,
          allergens: meal.allergens,
          servings: numberValue(item.servings) || 1,
          kcal: numberValue(item.kcal),
          proteinG: numberValue(item.protein_g),
          carbsG: numberValue(item.carbs_g),
          fatG: numberValue(item.fat_g),
        });
        mealsByDate.set(item.plan_date, meals);
      }

      const firstDay = new Date(`${weekStart}T12:00:00`);
      const days = Array.from({ length: 7 }, (_, index) => {
        const date = new Date(firstDay);
        date.setDate(firstDay.getDate() + index);
        const dateKey = localDateKey(date);
        return { date: dateKey, meals: mealsByDate.get(dateKey) ?? [] };
      });
      if (active) setMealPlan(days);
    }

    void loadMealPlan()
      .catch((error: unknown) => {
        if (active) setMealPlanError(error instanceof Error ? error.message : 'Unable to load your meal plan.');
      })
      .finally(() => {
        if (active) setMealPlanLoading(false);
      });

    return () => {
      active = false;
    };
  }, [refreshKey, user, weekStart]);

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

  async function subscribeToPlan(plan: SubscriptionPlan) {
    setBillingBusy(true);
    setBillingError(null);
    try {
      const { keyId, subscriptionId } = await callBilling<{
        keyId: string;
        subscriptionId: string;
      }>('create', { plan });
      await loadRazorpayCheckout();
      const Razorpay = window.Razorpay;
      if (!Razorpay) throw new Error('Razorpay Checkout is unavailable in this browser.');

      const checkout = new Razorpay({
        key: keyId,
        subscription_id: subscriptionId,
        name: 'Noctivrex',
        description: plan === 'monthly' ? 'Monthly Premium membership' : 'Yearly Premium membership',
        prefill: {
          name: profile?.display_name ?? undefined,
          email: user?.email,
        },
        handler: async (result) => {
          try {
            await callBilling('verify', {
              subscriptionId: result.razorpay_subscription_id,
              paymentId: result.razorpay_payment_id,
              signature: result.razorpay_signature,
            });
            let latestStatus: SubscriptionStatus | null = null;
            for (let attempt = 0; attempt < 6; attempt += 1) {
              latestStatus = await callBilling<SubscriptionStatus>('status');
              setSubscription(latestStatus);
              if (latestStatus.active) break;
              if (attempt < 5) await new Promise((resolve) => window.setTimeout(resolve, 2000));
            }
            if (latestStatus?.active) {
              toast.success('Noctivrex Premium is active.');
              setRefreshKey((key) => key + 1);
            } else {
              toast('Payment verified. Premium access will appear after Razorpay confirms your subscription.');
            }
          } catch (error) {
            const message = error instanceof Error ? error.message : 'Please try again.';
            setBillingError(message);
            toast.error('Unable to verify your subscription', { description: message });
          } finally {
            setBillingBusy(false);
          }
        },
        modal: { ondismiss: () => setBillingBusy(false) },
        theme: { color: '#193b32' },
      });
      checkout.on('payment.failed', (result) => {
        const message = result.error?.description ?? 'The payment did not complete. Please try again.';
        setBillingError(message);
        toast.error('Razorpay payment failed', { description: message });
        setBillingBusy(false);
      });
      checkout.open();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Please try again.';
      setBillingError(message);
      toast.error('Unable to start Razorpay Checkout', { description: message });
      setBillingBusy(false);
    }
  }

  async function cancelSubscription() {
    if (!window.confirm('Cancel renewal at the end of your current billing period?')) return;
    setBillingBusy(true);
    setBillingError(null);
    try {
      await callBilling('cancel');
      const status = await callBilling<SubscriptionStatus>('status');
      setSubscription(status);
      toast.success('Your subscription will not renew.');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Please try again.';
      setBillingError(message);
      toast.error('Unable to cancel subscription', { description: message });
    } finally {
      setBillingBusy(false);
    }
  }

  async function generateMealPlan() {
    if (!targets || !user) return;
    setMealPlanBusy(true);
    setMealPlanError(null);
    try {
      const client = getSupabaseClient();
      if (!client) throw new Error('Supabase authentication is not configured.');

      const { data: mealRows, error: mealsError } = await client.from('meals')
        .select('id, name, slot, diet_type, allergens, cuisine, kcal, protein_g, carbs_g, fat_g');
      if (mealsError) throw mealsError;

      const catalog: Meal[] = (mealRows ?? [])
        .filter((meal) => meal.kcal !== null && meal.kcal > 0)
        .map((meal) => ({
          id: meal.id,
          name: meal.name,
          slot: meal.slot,
          dietType: meal.diet_type,
          allergens: (meal.allergens ?? []).map((allergen) => allergen.toLowerCase()),
          cuisine: meal.cuisine ?? '',
          kcal: meal.kcal ?? 0,
          proteinG: numberValue(meal.protein_g),
          carbsG: numberValue(meal.carbs_g),
          fatG: numberValue(meal.fat_g),
        }));
      const allergies = [...new Set(
        allergyText.split(',').map((allergen) => allergen.trim().toLowerCase()).filter(Boolean),
      )];
      const prefs = { dietType, allergies, cuisines: [], mealsPerDay };
      const pool = eligibleMeals(catalog, prefs);
      const missingSlots = thinSlots(pool, mealsPerDay);
      if (missingSlots.length > 0) {
        throw new Error(`The meal catalog needs at least three ${dietNames[dietType].toLowerCase()} options for: ${missingSlots.map((slot) => mealNames[slot]).join(', ')}.`);
      }

      const generated = generateWeek(catalog, prefs, targets);
      if (generated.some((day) => day.length !== mealsPerDay)) {
        throw new Error('The available meals could not meet your daily targets. Try another meal pattern or ask support to expand the meal catalog.');
      }

      const firstDay = new Date(`${weekStart}T12:00:00`);
      const items = generated.flatMap((dayItems, dayIndex) => {
        const date = new Date(firstDay);
        date.setDate(firstDay.getDate() + dayIndex);
        const planDate = localDateKey(date);
        return dayItems.map((item) => ({
          plan_date: planDate,
          slot: item.slot,
          meal_id: item.mealId,
          servings: item.servings,
          kcal: item.kcal,
          protein_g: item.proteinG,
          carbs_g: item.carbsG,
          fat_g: item.fatG,
        }));
      });
      const { error: saveError } = await client.rpc('save_meal_plan', {
        p_week_start: weekStart,
        p_target_snapshot: {
          calorieTarget: targets.calorieTarget,
          proteinG: targets.proteinG,
          carbsG: targets.carbsG,
          fatG: targets.fatG,
        },
        p_items: items,
      });
      if (saveError) {
        if (saveError.message.includes('PLAN_GENERATION_LIMIT')) {
          throw new Error('Your free plan has been used this week. Upgrade to Premium for additional meal plans.');
        }
        throw saveError;
      }
      toast.success('Your weekly diet plan is ready.');
      setRefreshKey((key) => key + 1);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Please try again.';
      setMealPlanError(message);
      toast.error('Unable to generate your diet plan', { description: message });
    } finally {
      setMealPlanBusy(false);
    }
  }

  function startWorkout(plan: WorkoutPlan) {
    if (plan.premium && !subscription.active) {
      toast.error('Upgrade to Premium to start this workout.');
      return;
    }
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
    if (activeWorkout.premium && !subscription.active) {
      toast.error('Your Premium subscription is not active.');
      cancelWorkout();
      return;
    }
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
      <div className="app-layout page-width">
        <aside className="dashboard-sidebar" aria-label="Dashboard sidebar">
          <nav aria-label="Dashboard sections">
            <a href="#dashboard-overview">Overview</a>
            <a href="#diet-plan">Meal plans</a>
            <a href="#workouts">Workouts</a>
          </nav>
          <a className="button button-dark dashboard-subscription-link" href="#premium-membership">
            {subscription.active ? 'Manage subscription' : 'Get Premium'}
          </a>
        </aside>
        <main className="app-content">
        <section className="dashboard-welcome" id="dashboard-overview">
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

            <section className="subscription-panel" id="premium-membership" aria-labelledby="subscription-title">
              <div className="subscription-heading">
                <div>
                  <span className="eyebrow">NOCTIVREX / MEMBERSHIP</span>
                  <h2 id="subscription-title">Make room for more.</h2>
                  <p>Premium adds unlimited weekly meal-plan generations and three extra guided workouts. Your core tracker stays free.</p>
                </div>
                {subscription.active && <span className="premium-badge">PREMIUM ACTIVE</span>}
              </div>
              {billingError && <p className="form-alert" role="alert">{billingError}</p>}
              {billingLoading ? (
                <p className="subscription-note">Checking your membership…</p>
              ) : subscription.active ? (
                <div className="subscription-active">
                  <p>
                    Your {subscription.plan ?? 'Premium'} plan is active
                    {subscription.currentPeriodEnd
                      ? ` through ${new Date(subscription.currentPeriodEnd).toLocaleDateString()}.`
                      : '.'}
                  </p>
                  {subscription.cancelAtCycleEnd ? (
                    <p className="subscription-note">Your plan will end at the close of this billing period.</p>
                  ) : (
                    <button
                      className="button button-quiet"
                      type="button"
                      onClick={() => void cancelSubscription()}
                      disabled={billingBusy}
                    >
                      {billingBusy ? 'Updating…' : 'Cancel renewal'}
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <div className="subscription-options">
                    <article>
                      <h3>Monthly</h3>
                      <p>Renews monthly. Price shown securely at checkout.</p>
                      <button
                        className="button button-dark"
                        type="button"
                        onClick={() => void subscribeToPlan('monthly')}
                        disabled={billingBusy}
                      >
                        {billingBusy ? 'Opening checkout…' : 'Choose monthly'}
                      </button>
                    </article>
                    <article>
                      <h3>Yearly</h3>
                      <p>Renews yearly. Price shown securely at checkout.</p>
                      <button
                        className="button button-dark"
                        type="button"
                        onClick={() => void subscribeToPlan('yearly')}
                        disabled={billingBusy}
                      >
                        {billingBusy ? 'Opening checkout…' : 'Choose yearly'}
                      </button>
                    </article>
                  </div>
                  <p className="subscription-note">Razorpay shows the configured price at checkout. Subscriptions renew automatically until canceled; cancellation takes effect at the end of the billing period.</p>
                </>
              )}
            </section>

            <section className="diet-plan-section" id="diet-plan" aria-labelledby="diet-plan-title">
              <div className="diet-plan-heading">
                <div>
                  <span className="eyebrow">NUTRITION / YOUR WEEK</span>
                  <h2 id="diet-plan-title">A plan that fits your day.</h2>
                  <p>Build a seven-day meal outline from your calorie and protein targets. Nutrition values are estimates, not medical advice.</p>
                </div>
                <span className="diet-plan-week">WEEK OF {new Date(`${weekStart}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
              </div>
              <div className="diet-plan-controls">
                <label>
                  Eating style
                  <select value={dietType} onChange={(event) => setDietType(event.target.value as DietType)}>
                    {(Object.keys(dietNames) as DietType[]).map((type) => (
                      <option key={type} value={type}>{dietNames[type]}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Meals per day
                  <select
                    value={mealsPerDay}
                    onChange={(event) => setMealsPerDay(Number(event.target.value) as 3 | 4 | 5)}
                  >
                    <option value={3}>3 meals</option>
                    <option value={4}>3 meals + snack</option>
                    <option value={5}>3 meals + 2 snacks</option>
                  </select>
                </label>
                <label>
                  Allergens to exclude
                  <input
                    type="text"
                    maxLength={300}
                    placeholder="e.g. peanuts, sesame"
                    value={allergyText}
                    onChange={(event) => setAllergyText(event.target.value)}
                  />
                </label>
                <button
                  className="button button-dark"
                  type="button"
                  onClick={() => void generateMealPlan()}
                  disabled={mealPlanBusy || mealPlanLoading || !targets}
                >
                  {mealPlanBusy ? 'Building your week…' : mealPlan ? 'Generate another plan' : 'Generate weekly plan'}
                </button>
              </div>
              <p className="subscription-note">
                Free includes one plan generation each week. Premium unlocks additional generations. Enter allergens separated by commas; always verify ingredient labels. Starter nutrition values are estimates.
              </p>
              {mealPlanError && <p className="form-alert" role="alert">{mealPlanError}</p>}
              {mealPlanLoading ? (
                <p className="subscription-note">Loading your saved meal plan…</p>
              ) : mealPlan ? (
                <div className="meal-plan-days">
                  {mealPlan.map((day) => (
                    <article className="meal-plan-day" key={day.date}>
                      <h3>{new Date(`${day.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}</h3>
                      <p className="meal-plan-summary">
                        {day.meals.reduce((total, meal) => total + meal.kcal, 0)} kcal estimate · {day.meals.reduce((total, meal) => total + meal.proteinG, 0)}g protein
                      </p>
                      {day.meals.map((meal, index) => (
                        <div className="meal-plan-item" key={`${meal.mealId}-${meal.slot}-${index}`}>
                          <span className="meal-plan-slot">{mealNames[meal.slot]}</span>
                          <strong>{meal.name}</strong>
                          <small>{meal.servings} serving{meal.servings === 1 ? '' : 's'} · {meal.kcal} kcal · {meal.proteinG}g protein</small>
                          {meal.ingredients.length > 0 && <small>Ingredients: {meal.ingredients.join(', ')}</small>}
                          {meal.allergens.length > 0 && <small>Allergens: {meal.allergens.join(', ')}</small>}
                        </div>
                      ))}
                    </article>
                  ))}
                </div>
              ) : null}
            </section>

            <section className="workout-section" id="workouts" aria-labelledby="workout-title">
              <div className="workout-section-heading">
                <div>
                  <span className="eyebrow">TRAINING / PERSONALIZED START</span>
                  <h2 id="workout-title">Build strength at your pace.</h2>
                </div>
                <p>{recommendedSets(profile.activity_level)} sets per exercise, based on your selected activity level. Premium adds three guided sessions.</p>
              </div>
              {workoutError && <p className="form-alert" role="alert">{workoutError}</p>}
              <div className="workout-plan-grid">
                {workoutPlans.map((plan) => (
                  <article className="workout-plan-card" key={plan.id}>
                    <span className="workout-kind">
                      {plan.premium ? 'PREMIUM / ' : ''}{plan.kind === 'bodyweight' ? 'NO GYM NEEDED' : 'GYM SESSION'}
                    </span>
                    <h3>{plan.title}</h3>
                    <p>{plan.description}</p>
                    {plan.premium && !subscription.active ? (
                      <p className="premium-workout-locked">Unlock this guided session with a Premium membership.</p>
                    ) : (
                      <ul>
                        {plan.exercises.map((exercise) => (
                          <li key={exercise.id}>{exercise.name}<span>{exercise.prescription}</span></li>
                        ))}
                      </ul>
                    )}
                    <button
                      className="button button-dark account-submit"
                      type="button"
                      onClick={() => plan.premium && !subscription.active
                        ? void subscribeToPlan('monthly')
                        : startWorkout(plan)}
                      disabled={Boolean(activeWorkout) || Boolean(workoutError) || submitting}
                    >
                      {plan.premium && !subscription.active
                        ? 'Unlock with Premium'
                        : activeWorkout?.id === plan.id ? 'Workout in progress' : 'Start this workout'}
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
    </div>
  );
}
