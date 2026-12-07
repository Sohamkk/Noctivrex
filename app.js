'use strict';

const ACT = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725, very_active: 1.9 };
const OFF = { male: 5, female: -161, other: -78 };
const FLOOR = { male: 1500, female: 1200, other: 1200 };
const PROT = { lose: 1.8, maintain: 1.4, gain: 1.6 };
const ALLOWED = {
  vegan: ['vegan'],
  vegetarian: ['vegan', 'vegetarian'],
  eggetarian: ['vegan', 'vegetarian', 'eggetarian'],
  pescatarian: ['vegan', 'vegetarian', 'pescatarian'],
  non_veg: ['vegan', 'vegetarian', 'eggetarian', 'pescatarian', 'non_veg']
};
const SPLIT = {
  3: [['breakfast', .3], ['lunch', .35], ['dinner', .35]],
  4: [['breakfast', .25], ['lunch', .3], ['snack', .15], ['dinner', .3]],
  5: [['breakfast', .25], ['snack', .1], ['lunch', .3], ['snack', .1], ['dinner', .25]]
};
const PLANS = {
  monthly: { label: 'Monthly', amount: '₹199', period: 'per month' },
  yearly: { label: 'Yearly', amount: '₹1,199', period: 'per year' }
};
const WORKOUTS = [
  {
    id: 'bodyweight-full-body', title: 'Full-body foundations', kind: 'BODYWEIGHT', met: 4, premium: false,
    description: 'A balanced, low-equipment session for building a steady routine.',
    exercises: ['Chair squat · 8–12 reps', 'Incline push-up · 6–12 reps', 'Glute bridge · 10–15 reps', 'Bird dog · 6–10 each side', 'Calf raise · 10–15 reps']
  },
  {
    id: 'gym-full-body', title: 'Full-body strength', kind: 'GYM SESSION', met: 5, premium: false,
    description: 'A simple machine-and-dumbbell circuit for the whole body.',
    exercises: ['Leg press · 8–12 reps', 'Chest press · 8–12 reps', 'Seated row · 8–12 reps', 'Dumbbell hip hinge · 8–12 reps', 'Dead bug · 6–10 each side']
  },
  {
    id: 'bodyweight-lower-body', title: 'Lower-body control', kind: 'BODYWEIGHT', met: 4, premium: true,
    description: 'A focused lower-body session using bodyweight and stable support.',
    exercises: ['Supported squat · 8–12 reps', 'Supported reverse lunge · 6–10 each side', 'Marching glute bridge · 6–10 each side', 'Side-lying leg raise · 10–15 each side', 'Standing calf raise · 12–18 reps']
  },
  {
    id: 'gym-upper-body', title: 'Upper-body strength', kind: 'GYM SESSION', met: 5, premium: true,
    description: 'A measured push-and-pull session with machines and light dumbbells.',
    exercises: ['Lat pulldown · 8–12 reps', 'Incline chest press · 8–12 reps', 'Seated cable row · 8–12 reps', 'Dumbbell lateral raise · 8–12 reps', 'Cable triceps press · 8–12 reps']
  },
  {
    id: 'bodyweight-mobility-core', title: 'Mobility and core', kind: 'LOW IMPACT', met: 3.2, premium: true,
    description: 'A gentle session for steady movement and comfortable range of motion.',
    exercises: ['Cat-cow · 6–10 slow cycles', 'Dead bug · 6–10 each side', 'Bird dog · 6–8 each side', 'Wall slide · 8–12 reps', 'Slow breathing · 5 calm breaths']
  }
];
const $ = (selector) => document.querySelector(selector);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const state = {
  supabase: null,
  user: null,
  profile: null,
  membership: { active: false, status: null, plan: null, currentPeriodEnd: null, cancelAtCycleEnd: false },
  membershipError: null,
  profileForCalc: null,
  plan: null,
  screen: 'landing',
  panel: 'overview',
  authMode: 'signin',
  routingUserId: null,
  routingPromise: null,
  selectedPlan: null,
  plansReturnToDashboard: false,
  weekStart: null,
  pool: [],
  targets: null,
  week: null,
  selectedDay: 0
};

function calcTargets(profile) {
  const bmr = Math.round(10 * profile.weight + 6.25 * profile.height - 5 * profile.age + OFF[profile.sex]);
  const tdee = Math.round(bmr * ACT[profile.activity]);
  let calories = tdee;
  if (!profile.health && profile.goal === 'gain') calories = Math.round(tdee + profile.pace * 1100);
  if (!profile.health && profile.goal === 'lose') {
    calories = Math.round(Math.max(tdee - Math.min(profile.pace * 1100, tdee * .25), FLOOR[profile.sex]));
  }
  const protein = Math.round(PROT[profile.goal] * profile.weight);
  const fat = Math.round(calories * .25 / 9);
  const carbs = Math.max(100, Math.round((calories - protein * 4 - fat * 9) / 4));
  return { bmr, tdee, cal: calories, protein, carbs, fat, water: Math.round(35 * profile.weight) };
}

const snap = (value) => Math.min(2, Math.max(.5, Math.round(value * 4) / 4));
const toMeal = (meal, index) => ({
  id: index, name: meal[0], slot: meal[1], diet: meal[2], allergens: meal[3],
  cuisine: meal[4], kcal: meal[5], protein: meal[6], carbs: meal[7], fat: meal[8]
});
const scaleMeal = (meal, servings) => ({
  meal, servings, kcal: Math.round(meal.kcal * servings), protein: Math.round(meal.protein * servings),
  carbs: Math.round(meal.carbs * servings), fat: Math.round(meal.fat * servings)
});

function genDay(pool, targets, mealsPerDay, recent) {
  let best = [];
  let bestError = Infinity;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const items = [];
    for (const [slot, share] of SPLIT[mealsPerDay]) {
      const slotCalories = targets.cal * share;
      const slotProtein = targets.protein * share;
      const top = pool.filter((meal) => meal.slot === slot).map((meal) => {
        const item = scaleMeal(meal, snap(slotCalories / meal.kcal));
        const score = Math.abs(item.kcal - slotCalories) / slotCalories +
          2 * Math.abs(item.protein - slotProtein) / slotProtein +
          (recent.has(meal.id) ? .5 : 0);
        return { item, score };
      }).sort((left, right) => left.score - right.score).slice(0, 5);
      if (top.length) items.push(top[Math.floor(Math.random() * top.length)].item);
    }
    const calories = items.reduce((sum, item) => sum + item.kcal, 0);
    const protein = items.reduce((sum, item) => sum + item.protein, 0);
    const caloriesMatch = Math.abs(calories - targets.cal) / targets.cal <= .05;
    const proteinMatches = protein >= targets.protein * .9;
    if (caloriesMatch && proteinMatches) return items;
    const error = Math.abs(calories - targets.cal) / targets.cal + (proteinMatches ? 0 : 1);
    if (error < bestError) {
      best = items;
      bestError = error;
    }
  }
  return best;
}

function currentWeekStart() {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

function ageFromDob(value) {
  const birth = new Date(`${value}T00:00:00`);
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const beforeBirthday = today.getMonth() < birth.getMonth() ||
    (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate());
  if (beforeBirthday) age -= 1;
  return age;
}

function profileForCalories(profile) {
  return {
    sex: profile.sex || 'other',
    age: ageFromDob(profile.date_of_birth),
    height: Number(profile.height_cm),
    weight: Number(profile.weight_kg),
    goal: profile.goal || 'maintain',
    pace: Number(profile.pace_kg_per_week) || 0,
    activity: profile.activity_level || 'light',
    health: Boolean(profile.health_flag)
  };
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char]));
}

function setScreen(screen) {
  state.screen = screen;
  document.querySelectorAll('[data-screen]').forEach((view) => {
    view.hidden = view.dataset.screen !== screen;
  });
  $('#publicHeader').hidden = screen !== 'landing';
  $('#appHeader').hidden = !['onboarding', 'plans', 'dashboard'].includes(screen);
  $('#publicFooter').hidden = screen !== 'landing';
  if (screen === 'dashboard') setPanel(state.panel);
  if (screen === 'plans') renderPlanChoices();
  window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
}

function renderPlanChoices() {
  const active = state.membership.active;
  $('#plansBack').textContent = state.plansReturnToDashboard ? '← Back to dashboard' : '← Back to profile';
  document.querySelectorAll('.js-select-plan')
    .forEach((button) => { button.disabled = active; });
  if (active) {
    const end = state.membership.currentPeriodEnd
      ? new Date(state.membership.currentPeriodEnd).toLocaleDateString()
      : 'the current billing period';
    showNotice(`Premium is active until ${end}. To change plans, cancel renewal in Plans & billing and choose another plan after this period ends.`, 'notice notice-warn');
  }
}

function setPanel(panel) {
  state.panel = panel;
  document.querySelectorAll('.dashboard-panel').forEach((view) => {
    view.hidden = view.id !== `panel-${panel}`;
  });
  document.querySelectorAll('.side-link[data-panel]').forEach((button) => {
    button.classList.toggle('active', button.dataset.panel === panel);
    if (button.dataset.panel === panel) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  if (panel === 'workouts') renderWorkouts();
  if (panel === 'billing') renderBilling();
}

function setAuthMode(mode) {
  state.authMode = mode;
  const signUp = mode === 'signup';
  $('#authTitle').textContent = signUp ? 'Start with the basics.' : 'Welcome back.';
  $('#authDescription').textContent = signUp
    ? 'Create your account, then build a plan around you.'
    : 'Sign in to pick up where you left off.';
  $('#authNameWrap').hidden = !signUp;
  $('#authName').required = signUp;
  $('#authPassword').setAttribute('autocomplete', signUp ? 'new-password' : 'current-password');
  $('#authSubmit').textContent = signUp ? 'Create account' : 'Sign in';
  $('#forgotPassword').hidden = signUp;
  $('#authSwitchText').innerHTML = signUp
    ? 'Already have an account? <button id="authSwitch" class="text-button" type="button">Sign in</button>'
    : 'New to Noctivrex? <button id="authSwitch" class="text-button" type="button">Create an account</button>';
  $('#authError').textContent = '';
  $('#authPassword').value = '';
  $('#authSwitch').addEventListener('click', () => setAuthMode(signUp ? 'signin' : 'signup'), { once: true });
}

function setAuthError(message) {
  $('#authError').textContent = message;
}

function setBusy(button, busy, busyText, idleText) {
  button.disabled = busy;
  button.textContent = busy ? busyText : idleText;
}

function reportError(error, fallback) {
  if (error instanceof Error && error.message) return error.message;
  if (error && typeof error.message === 'string') return error.message;
  return fallback;
}

function showNotice(message, className) {
  const notice = $('#planNotice');
  notice.hidden = !message;
  notice.className = className || 'notice';
  notice.textContent = message || '';
}

async function getMembership() {
  const { data, error } = await state.supabase.functions.invoke('billing', { body: { action: 'status' } });
  if (error) throw error;
  const result = data && data.data;
  if (!result || typeof result.active !== 'boolean') {
    throw new Error('Membership status returned an unexpected response. Check the Supabase billing function deployment.');
  }
  return result;
}

async function routeAuthenticatedUser(user) {
  if (!user || !state.supabase) return;
  if (state.routingPromise && state.routingUserId === user.id) return state.routingPromise;
  state.routingUserId = user.id;
  state.routingPromise = (async () => {
    state.user = user;
    state.plansReturnToDashboard = false;
    $('#signedInEmail').textContent = user.email || '';
    setScreen('loading');
    const { data: profile, error } = await state.supabase.from('profiles')
      .select('*').eq('id', user.id).maybeSingle();
    if (error) throw error;
    state.profile = profile;
    let membershipError = null;
    try {
      state.membership = await getMembership();
      state.membershipError = null;
    } catch (error_) {
      membershipError = error_;
      state.membershipError = error_;
      state.membership = { active: false, status: null, plan: null, currentPeriodEnd: null, cancelAtCycleEnd: false };
    }
    if (!profile || !profile.onboarding_completed) {
      fillProfileForm(profile, user);
      setScreen('onboarding');
    } else if (state.membership.active) {
      await openDashboard(membershipError);
    } else if (!profile.plan_choice) {
      showNotice('', 'notice');
      setScreen('plans');
      if (membershipError) showNotice(`Free access is available, but membership status could not be loaded: ${reportError(membershipError, 'Check billing setup.')}`, 'notice notice-warn');
    } else {
      await openDashboard(membershipError);
    }
  })();
  try {
    await state.routingPromise;
  } catch (error) {
    setAuthError(reportError(error, 'Could not load your account. Please try again.'));
    setScreen('auth');
    throw error;
  } finally {
    state.routingPromise = null;
  }
}

function fillProfileForm(profile, user) {
  const form = $('#profileForm');
  form.elements.name.value = profile?.display_name || user.user_metadata?.display_name || user.user_metadata?.full_name || '';
  if (profile?.date_of_birth) form.elements.dob.value = profile.date_of_birth;
  if (profile?.sex) form.elements.sex.value = profile.sex;
  if (profile?.height_cm) form.elements.height.value = profile.height_cm;
  if (profile?.weight_kg) form.elements.weight.value = profile.weight_kg;
  if (profile?.goal) form.elements.goal.value = profile.goal;
  if (profile?.pace_kg_per_week) form.elements.pace.value = profile.pace_kg_per_week;
  if (profile?.activity_level) form.elements.activity.value = profile.activity_level;
  if (profile?.diet_type) form.elements.diet.value = profile.diet_type;
  if (profile?.meals_per_day) form.elements.mpd.value = profile.meals_per_day;
  const allergies = new Set(profile?.allergies || []);
  form.querySelectorAll('input[name="allergies"]').forEach((input) => { input.checked = allergies.has(input.value); });
  form.elements.health.checked = Boolean(profile?.health_flag);
}

async function refreshMembership(messageTarget) {
  try {
    state.membership = await getMembership();
    state.membershipError = null;
    $('#premiumBadge').hidden = !state.membership.active;
    if (messageTarget) messageTarget.textContent = '';
    return state.membership;
  } catch (error) {
    state.membershipError = error;
    if (messageTarget) messageTarget.textContent = reportError(error, 'Could not load membership status.');
    $('#premiumBadge').hidden = true;
    state.membership = { active: false, status: null, plan: null, currentPeriodEnd: null, cancelAtCycleEnd: false };
    return state.membership;
  }
}

async function openDashboard(membershipError) {
  if (!state.profile) return;
  membershipError = membershipError || state.membershipError;
  state.profileForCalc = profileForCalories(state.profile);
  state.targets = calcTargets(state.profileForCalc);
  state.pool = [];
  state.week = null;
  state.weekStart = currentWeekStart();
  state.selectedDay = 0;
  $('#welcomeTitle').textContent = `Welcome, ${(state.profile.display_name || 'back').split(' ')[0]}.`;
  $('#todayChip').textContent = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' }).format(new Date());
  $('#premiumBadge').hidden = !state.membership.active;
  $('#billingWarning').hidden = !membershipError;
  $('#billingWarning').textContent = membershipError
    ? `Membership status is unavailable. Premium features stay locked until billing is confirmed: ${reportError(membershipError, 'Check your Supabase function setup.')}`
    : '';
  renderTargets();
  renderMealControls();
  await loadSavedPlan();
  renderOverviewPlan();
  state.panel = 'overview';
  setScreen('dashboard');
  setPanel('overview');
}

function renderTargets() {
  const target = state.targets;
  const cells = [['Calories', target.cal, 'kcal'], ['Protein', target.protein, 'g'], ['Carbs', target.carbs, 'g'], ['Fat', target.fat, 'g'], ['Water', target.water, 'ml']];
  $('#targets').innerHTML = cells.map(([label, amount, unit], index) =>
    `<div class="target-cell"><span class="target-index">0${index + 1}</span><b class="num">${amount}<small> ${unit}</small></b><span>${label}</span></div>`
  ).join('');
  $('#plantools').textContent = state.profileForCalc.health
    ? 'Your calorie estimate is set to maintenance. Talk to a doctor or dietitian about a personalized plan.'
    : 'Estimates are based on your profile and selected goal.';
}

function renderOverviewPlan() {
  $('#overviewPlanTitle').textContent = state.week ? 'Your week is ready' : 'Your meal plan';
  $('#overviewPlanText').textContent = state.week
    ? `A 7-day plan is saved for the week starting ${state.weekStart}.`
    : 'Build this week’s plan to see meals matched to your preferences.';
}

function renderMealControls() {
  const active = state.membership.active;
  $('#mealMembershipBadge').textContent = active ? 'PREMIUM' : 'FREE PLAN';
  $('#generatePlan').hidden = Boolean(state.week);
  $('#regen').hidden = !state.week || !active;
  $('#csv').hidden = !state.week || !active;
  $('#mealPlanState').textContent = state.week
    ? 'Your weekly plan is saved.'
    : 'Build a week that fits your routine.';
  $('#planLimit').textContent = active
    ? 'Premium: refresh your meal plan any time this week.'
    : state.week
      ? 'Free: this is your saved meal plan for the week. A new plan is available next week.'
      : 'Free includes one saved meal plan each week.';
  $('#tabs').hidden = !state.week;
  $('#day').hidden = !state.week;
}

function renderDay(index) {
  if (!state.week) return;
  state.selectedDay = index;
  document.querySelectorAll('#tabs button').forEach((button, dayIndex) => {
    button.setAttribute('aria-selected', dayIndex === index);
  });
  const items = state.week[index] || [];
  const totals = items.reduce((sum, item) => ({ kcal: sum.kcal + item.kcal, protein: sum.protein + item.protein }), { kcal: 0, protein: 0 });
  $('#day').innerHTML = items.map((item) => `
    <article class="card meal">
      <div><span class="meal-slot">${escapeHtml(item.meal.slot)}</span><h3>${escapeHtml(item.meal.name)}</h3><small>${item.servings} serving${item.servings === 1 ? '' : 's'} · ${escapeHtml(item.meal.cuisine)}</small></div>
      <div class="meal-nutrition"><b class="num">${item.kcal} <small>kcal</small></b><span><i class="p">P ${item.protein}</i><i class="c">C ${item.carbs}</i><i class="f">F ${item.fat}</i></span></div>
    </article>`
  ).join('') + `<p class="note day-total">Day total: ${totals.kcal} kcal · ${totals.protein} g protein (target ${state.targets.cal} kcal)</p>`;
}

function renderWeek() {
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  $('#tabs').innerHTML = days.map((day, index) =>
    `<button role="tab" type="button" data-day="${index}" aria-selected="${index === state.selectedDay}">${day}</button>`
  ).join('');
  document.querySelectorAll('#tabs button').forEach((button) => {
    button.addEventListener('click', () => renderDay(Number(button.dataset.day)));
  });
  renderDay(state.selectedDay);
}

async function loadSavedPlan() {
  const { data, error } = await state.supabase.from('app_plan_snapshots')
    .select('week_start, targets, plan').eq('user_id', state.user.id).maybeSingle();
  if (error) {
    $('#mealError').textContent = `Unable to load your saved meal plan: ${error.message}`;
    return;
  }
  if (data?.week_start === state.weekStart && Array.isArray(data.plan) && data.plan.length === 7) {
    state.targets = data.targets;
    state.week = data.plan;
    renderTargets();
    renderWeek();
  }
  renderMealControls();
}

function eligibleMealPool() {
  const allowed = ALLOWED[state.profile.diet_type] || ALLOWED.non_veg;
  const allergies = new Set(state.profile.allergies || []);
  const pool = (window.MEALS || []).map(toMeal).filter((meal) =>
    allowed.includes(meal.diet) && !meal.allergens.some((allergen) => allergies.has(allergen))
  );
  const slots = [...new Set(SPLIT[state.profile.meals_per_day].map(([slot]) => slot))];
  if (slots.some((slot) => pool.filter((meal) => meal.slot === slot).length < 3)) {
    throw new Error('Not enough meals match your restrictions yet. Remove an allergy or change your diet preference.');
  }
  return pool;
}

function generateWeek() {
  const week = [];
  for (let day = 0; day < 7; day += 1) {
    const recent = new Set(week.slice(-3).flat().map((item) => item.meal.id));
    week.push(genDay(state.pool, state.targets, state.profile.meals_per_day, recent));
  }
  return week;
}

async function saveGeneratedWeek() {
  const previousWeek = state.week;
  const previousTargets = state.targets;
  $('#mealError').textContent = '';
  $('#generatePlan').disabled = true;
  $('#regen').disabled = true;
  try {
    state.pool = eligibleMealPool();
    state.week = generateWeek();
    const { data, error } = await state.supabase.rpc('save_app_plan_snapshot', {
      p_week_start: state.weekStart,
      p_targets: state.targets,
      p_plan: state.week
    });
    if (error) throw error;
    if (data !== true) {
      state.week = previousWeek;
      state.targets = previousTargets;
      await loadSavedPlan();
      if (!state.week) throw new Error($('#mealError').textContent || 'Your free weekly plan was already used. Try again next week or explore Premium.');
      $('#mealError').textContent = 'Your free plan for this week was already created, so the saved plan has been restored.';
    } else {
      renderWeek();
      renderMealControls();
      renderOverviewPlan();
      $('#mealError').textContent = '';
    }
  } catch (error) {
    state.week = previousWeek;
    state.targets = previousTargets;
    $('#mealError').textContent = reportError(error, 'Unable to save this week’s plan. Please try again.');
  } finally {
    $('#generatePlan').disabled = false;
    $('#regen').disabled = false;
  }
}

function estimateWorkoutCalories(weightKg, met, minutes) {
  return Math.round((met * 3.5 * weightKg * minutes) / 200);
}

function renderWorkouts() {
  const minutes = Number($('#workoutDuration').value) || 30;
  const weight = Number(state.profile.weight_kg);
  $('#workoutList').innerHTML = WORKOUTS.map((workout) => {
    const locked = workout.premium && !state.membership.active;
    const calories = estimateWorkoutCalories(weight, workout.met, minutes);
    return `<article class="card workout-card ${locked ? 'workout-locked' : ''}">
      <div class="workout-card-top"><span class="eyebrow">${workout.kind}${workout.premium ? ' / PREMIUM' : ' / FREE'}</span>${locked ? '<span class="lock-label">LOCKED</span>' : `<span class="calorie-estimate">~${calories} kcal</span>`}</div>
      <h2>${workout.title}</h2><p class="note">${workout.description}</p>
      ${locked
        ? '<p class="locked-copy">Unlock this guided session with Premium.</p><button class="ghost" type="button" data-open-plans>Explore Premium</button>'
        : `<details><summary>View session</summary><ul class="exercise-list">${workout.exercises.map((exercise) => `<li>${exercise}</li>`).join('')}</ul></details>`}
    </article>`;
  }).join('');
  document.querySelectorAll('[data-open-plans]').forEach((button) => button.addEventListener('click', () => {
    state.plansReturnToDashboard = true;
    showNotice('', 'notice');
    setScreen('plans');
  }));
}

async function renderBilling() {
  $('#billingError').textContent = '';
  const status = await refreshMembership($('#billingError'));
  $('#billingPlanTitle').textContent = status.active
    ? `${PLANS[status.plan]?.label || 'Premium'} Premium`
    : 'Free';
  if (status.active) {
    const end = status.currentPeriodEnd ? new Date(status.currentPeriodEnd).toLocaleDateString() : 'the current period';
    $('#billingStatus').textContent = status.cancelAtCycleEnd
      ? `Renewal is cancelled. Premium remains active until ${end}.`
      : `Premium is active until ${end}. Your subscription renews automatically.`;
  } else {
    $('#billingStatus').textContent = 'Your account is on the Free plan.';
  }
  $('#cancelSubscription').hidden = !status.active || status.cancelAtCycleEnd;
}

async function invokeBilling(body) {
  const { data, error } = await state.supabase.functions.invoke('billing', { body });
  if (error) throw error;
  if (!data || typeof data !== 'object') throw new Error('Billing function returned an unexpected response.');
  if (data.error) throw new Error(data.error);
  return data.data;
}

function toast(message) {
  const element = document.createElement('div');
  element.className = 'toast';
  element.setAttribute('role', 'status');
  element.textContent = message;
  document.body.appendChild(element);
  setTimeout(() => element.remove(), 5000);
}

async function loadRazorpay() {
  if (window.Razorpay) return;
  await new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = resolve;
    script.onerror = () => reject(new Error('Could not load Razorpay checkout. Check your connection and try again.'));
    document.head.appendChild(script);
  });
}

async function pollMembership() {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const status = await refreshMembership();
    if (status.active) return status;
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  return state.membership;
}

async function beginCheckout(plan) {
  if (!PLANS[plan] || state.membership.active) return;
  state.selectedPlan = plan;
  $('#coSummary').textContent = `${PLANS[plan].label} plan · ${PLANS[plan].amount} ${PLANS[plan].period}. Renews automatically until cancelled.`;
  $('#coErr').textContent = '';
  $('#checkout').showModal();
}

async function completeCheckout() {
  const button = $('#coPay');
  setBusy(button, true, 'Opening checkout…', 'Continue to Razorpay');
  $('#coErr').textContent = '';
  try {
    const subscription = await invokeBilling({ action: 'create', plan: state.selectedPlan });
    if (!subscription?.keyId || !subscription?.subscriptionId) {
      throw new Error('Billing returned an unexpected checkout response.');
    }
    await loadRazorpay();
    await new Promise((resolve, reject) => {
      const checkout = new window.Razorpay({
        key: subscription.keyId,
        subscription_id: subscription.subscriptionId,
        name: 'Noctivrex',
        description: `${PLANS[state.selectedPlan].label} Premium`,
        prefill: {
          name: state.profile?.display_name || state.user?.user_metadata?.full_name || '',
          email: state.user?.email || ''
        },
        theme: { color: '#C6FF00' },
        handler: async (result) => {
          try {
            const verified = await invokeBilling({
              action: 'verify',
              paymentId: result.razorpay_payment_id,
              subscriptionId: result.razorpay_subscription_id,
              signature: result.razorpay_signature
            });
            if (!verified?.verified) throw new Error('Razorpay payment could not be verified.');
            resolve();
          } catch (error) {
            reject(error);
          }
        },
        modal: { ondismiss: () => reject(new Error('Checkout closed. If you completed payment, refresh membership status before trying again.')) }
      });
      checkout.on('payment.failed', (result) => {
        reject(new Error(result.error?.description || 'Payment failed. Please try again.'));
      });
      checkout.open();
    });
    $('#checkout').close();
    showNotice('Payment verified. Confirming your Premium access…', 'notice');
    state.membership = await pollMembership();
    if (state.membership.active) {
      const { error } = await state.supabase.from('profiles')
        .update({ plan_choice: state.selectedPlan }).eq('id', state.user.id);
      if (error) toast(`Premium is active, but the selected plan could not be saved to your profile: ${error.message}`);
      showNotice('', 'notice');
      await openDashboard();
      toast('Premium is active. Welcome aboard.');
    } else {
      const statusMessage = state.membershipError
        ? `Membership status could not be refreshed: ${reportError(state.membershipError, 'Check the billing function setup.')}`
        : 'Razorpay is still activating your membership.';
      showNotice(`Payment was verified. ${statusMessage} Refresh this page shortly. Premium features stay locked until activation is confirmed.`, 'notice notice-warn');
    }
  } catch (error) {
    $('#coErr').textContent = reportError(error, 'Unable to start checkout. Please try again.');
  } finally {
    setBusy(button, false, 'Opening checkout…', 'Continue to Razorpay');
  }
}

async function saveFreeChoice() {
  const button = document.querySelector('[data-plan="free"]');
  setBusy(button, true, 'Saving…', 'Continue with Free');
  showNotice('', 'notice');
  try {
    const { error } = await state.supabase.from('profiles').update({ plan_choice: 'free' }).eq('id', state.user.id);
    if (error) throw error;
    state.profile.plan_choice = 'free';
    state.plansReturnToDashboard = false;
    await openDashboard();
  } catch (error) {
    showNotice(reportError(error, 'Could not save your plan choice.'), 'notice notice-warn');
  } finally {
    setBusy(button, false, 'Saving…', 'Continue with Free');
  }
}

async function cancelRenewal() {
  const button = $('#cancelSubscription');
  if (!window.confirm('Cancel renewal at the end of your current billing period?')) return;
  setBusy(button, true, 'Updating…', 'Cancel renewal');
  $('#billingError').textContent = '';
  try {
    await invokeBilling({ action: 'cancel' });
    await renderBilling();
    toast('Renewal cancelled. Your Premium access remains until the billing period ends.');
  } catch (error) {
    $('#billingError').textContent = reportError(error, 'Could not cancel renewal. Please try again.');
  } finally {
    button.disabled = false;
    button.textContent = 'Cancel renewal';
  }
}

function dateForAgeLimit() {
  const date = new Date();
  date.setFullYear(date.getFullYear() - 18);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function attachEvents() {
  document.querySelectorAll('[data-open-auth]').forEach((button) => {
    button.addEventListener('click', () => {
      setAuthMode(button.dataset.openAuth);
      setScreen('auth');
    });
  });
  document.querySelector('[data-back-home]').addEventListener('click', () => setScreen('landing'));
  document.querySelectorAll('[data-panel]').forEach((button) => {
    button.addEventListener('click', () => setPanel(button.dataset.panel));
  });
  $('#sidebarPlans').addEventListener('click', () => {
    state.plansReturnToDashboard = true;
    showNotice('', 'notice');
    setScreen('plans');
  });
  $('#plansBack').addEventListener('click', () => {
    if (state.plansReturnToDashboard) {
      setScreen('dashboard');
      setPanel('billing');
    } else {
      setScreen('onboarding');
    }
  });
  $('#changePlan').addEventListener('click', () => {
    state.plansReturnToDashboard = true;
    showNotice('', 'notice');
    setScreen('plans');
  });
  $('#forgotPassword').addEventListener('click', async () => {
    const email = $('#authEmail').value.trim();
    if (!email) return setAuthError('Enter your email address first.');
    if (!state.supabase) return setAuthError('Authentication is not configured. Add Supabase settings in Vercel.');
    const { error } = await state.supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
    setAuthError(error ? error.message : 'If an account exists for this address, a password-reset email has been sent.');
  });
  $('#authForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!state.supabase) return setAuthError('Authentication is not configured. Add Supabase settings in Vercel.');
    const button = $('#authSubmit');
    const mode = state.authMode;
    const name = $('#authName').value.trim();
    const email = $('#authEmail').value.trim();
    const password = $('#authPassword').value;
    setAuthError('');
    if (!/^\S+@\S+\.\S+$/.test(email)) return setAuthError('Enter a valid email address.');
    if (mode === 'signup' && password.length < 8) return setAuthError('Use a password with at least 8 characters.');
    setBusy(button, true, mode === 'signup' ? 'Creating account…' : 'Signing in…', mode === 'signup' ? 'Create account' : 'Sign in');
    try {
      let result;
      if (mode === 'signup') {
        result = await state.supabase.auth.signUp({
          email, password,
          options: { data: { display_name: name }, emailRedirectTo: window.location.origin }
        });
        if (result.error) throw result.error;
        if (!result.data.session) {
          throw new Error('Your account was created, but Supabase did not start a session. Turn off Confirm email in Supabase Auth settings to use immediate sign-in.');
        }
      } else {
        result = await state.supabase.auth.signInWithPassword({ email, password });
        if (result.error) throw result.error;
      }
      if (!result.data.user) throw new Error('Authentication did not return an account.');
      await routeAuthenticatedUser(result.data.user);
    } catch (error) {
      setAuthError(reportError(error, 'Unable to authenticate. Please try again.'));
    } finally {
      setBusy(button, false, 'Signing in…', state.authMode === 'signup' ? 'Create account' : 'Sign in');
    }
  });
  $('#googleAuth').addEventListener('click', async () => {
    if (!state.supabase) return setAuthError('Authentication is not configured. Add Supabase settings in Vercel.');
    $('#authError').textContent = '';
    $('#googleAuth').disabled = true;
    try {
      const { error } = await state.supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin }
      });
      if (error) throw error;
    } catch (error) {
      setAuthError(reportError(error, 'Google sign-in is unavailable. Check the Google provider setup in Supabase.'));
      $('#googleAuth').disabled = false;
    }
  });
  $('#signOut').addEventListener('click', async () => {
    const { error } = await state.supabase.auth.signOut();
    if (error) {
      toast(`Unable to sign out: ${error.message}`);
      return;
    }
    state.user = null;
    state.profile = null;
    setScreen('landing');
  });
  $('#profileForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const button = $('#saveProfile');
    const errorBox = $('#profileError');
    errorBox.textContent = '';
    const dob = String(values.get('dob') || '');
    const age = ageFromDob(dob);
    const height = Number(values.get('height'));
    const weight = Number(values.get('weight'));
    const bmi = weight / ((height / 100) ** 2);
    if (!values.get('terms')) return void (errorBox.textContent = 'Accept the Terms and Health Disclaimer to continue.');
    if (!dob || !Number.isFinite(age) || age < 18 || age > 120) return void (errorBox.textContent = 'Noctivrex is for adults 18 and over. Enter a valid date of birth.');
    if (!(height >= 120 && height <= 230)) return void (errorBox.textContent = 'Height must be between 120 and 230 cm.');
    if (!(weight >= 30 && weight <= 250)) return void (errorBox.textContent = 'Weight must be between 30 and 250 kg.');
    if (bmi < 16) return void (errorBox.textContent = 'Please speak to a doctor before starting a plan.');
    const pace = values.get('goal') === 'maintain' ? 0 : Number(values.get('pace'));
    const profile = {
      id: state.user.id,
      display_name: String(values.get('name') || '').trim(),
      sex: String(values.get('sex')),
      date_of_birth: dob,
      height_cm: height,
      weight_kg: weight,
      goal: String(values.get('goal')),
      pace_kg_per_week: pace,
      activity_level: String(values.get('activity')),
      diet_type: String(values.get('diet')),
      allergies: values.getAll('allergies').map(String),
      meals_per_day: Number(values.get('mpd')),
      health_flag: Boolean(values.get('health')),
      onboarding_completed: true
    };
    if (!profile.display_name) return void (errorBox.textContent = 'Enter your name to continue.');
    setBusy(button, true, 'Saving profile…', 'Save profile and choose a plan');
    try {
      const { error } = await state.supabase.from('profiles').upsert(profile, { onConflict: 'id' });
      if (error) throw error;
      state.profile = { ...state.profile, ...profile };
      state.profileForCalc = profileForCalories(state.profile);
      state.targets = calcTargets(state.profileForCalc);
      showNotice('', 'notice');
      setScreen('plans');
    } catch (error) {
      errorBox.textContent = reportError(error, 'Unable to save your profile.');
    } finally {
      setBusy(button, false, 'Saving profile…', 'Save profile and choose a plan');
    }
  });
  document.querySelectorAll('.js-select-plan').forEach((button) => {
    button.addEventListener('click', () => {
      if (button.dataset.plan === 'free') void saveFreeChoice();
      else void beginCheckout(button.dataset.plan);
    });
  });
  $('#coCancel').addEventListener('click', () => $('#checkout').close());
  $('#coPay').addEventListener('click', () => void completeCheckout());
  $('#generatePlan').addEventListener('click', () => void saveGeneratedWeek());
  $('#regen').addEventListener('click', () => void saveGeneratedWeek());
  $('#csv').addEventListener('click', () => {
    if (!state.week || !state.membership.active) return;
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const rows = [['Day', 'Meal', 'Slot', 'Servings', 'kcal', 'Protein g', 'Carbs g', 'Fat g']];
    state.week.forEach((items, dayIndex) => items.forEach((item) => {
      rows.push([days[dayIndex], item.meal.name, item.meal.slot, item.servings, item.kcal, item.protein, item.carbs, item.fat]);
    }));
    const csv = rows.map((row) => row.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(',')).join('\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    link.download = 'noctivrex-week-plan.csv';
    link.click();
    URL.revokeObjectURL(link.href);
  });
  $('#workoutDuration').addEventListener('change', renderWorkouts);
  $('#cancelSubscription').addEventListener('click', () => void cancelRenewal());
}

async function initialize() {
  attachEvents();
  $('#profileDob').max = dateForAgeLimit();
  setAuthMode('signin');
  (function animateHero() {
    const ring = $('#heroRing');
    const number = $('#heroKcal');
    if (reduce) {
      ring.setAttribute('stroke-dasharray', '72 100');
      return;
    }
    requestAnimationFrame(() => ring.setAttribute('stroke-dasharray', '72 100'));
    const started = performance.now();
    (function tick(now) {
      const progress = Math.min(1, (now - started) / 1200);
      number.textContent = Math.round(2080 - 624 * (1 - Math.pow(1 - progress, 3))).toLocaleString();
      if (progress < 1) requestAnimationFrame(tick);
    })(started);
  })();

  try {
    if (!window.supabase?.createClient) throw new Error('The Supabase client could not load. Check your connection and try again.');
    const response = await fetch('/api/config');
    const config = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(config.error || 'Supabase is not configured.');
    state.supabase = window.supabase.createClient(config.url, config.anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
  } catch (error) {
    window.console.error(error);
    setAuthError(reportError(error, 'Authentication is not configured.'));
    return;
  }

  state.supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') {
      state.user = null;
      state.profile = null;
      state.membership = { active: false, status: null, plan: null, currentPeriodEnd: null, cancelAtCycleEnd: false };
      state.membershipError = null;
      state.plansReturnToDashboard = false;
      setScreen('landing');
    } else if (session?.user && ['INITIAL_SESSION', 'SIGNED_IN', 'USER_UPDATED'].includes(event)) {
      window.setTimeout(() => {
        void routeAuthenticatedUser(session.user).catch((error) => {
          window.console.error(error);
          setAuthError(reportError(error, 'Could not load your account.'));
        });
      }, 0);
    }
  });
  const { data, error } = await state.supabase.auth.getSession();
  if (error) {
    setAuthError(error.message);
    return;
  }
  if (data.session?.user) {
    try {
      await routeAuthenticatedUser(data.session.user);
    } catch (error_) {
      window.console.error(error_);
    }
  }
}

void initialize();
