'use strict';
const ACT = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725, very_active: 1.9 };
const OFF = { male: 5, female: -161, other: -78 };
const FLOOR = { male: 1500, female: 1200, other: 1200 };
const PROT = { lose: 1.8, maintain: 1.4, gain: 1.6 };
const ALLOWED = {
  vegan: ['vegan'], vegetarian: ['vegan', 'vegetarian'],
  eggetarian: ['vegan', 'vegetarian', 'eggetarian'],
  pescatarian: ['vegan', 'vegetarian', 'pescatarian'],
  non_veg: ['vegan', 'vegetarian', 'eggetarian', 'pescatarian', 'non_veg']
};
const SPLIT = {
  3: [['breakfast', .3], ['lunch', .35], ['dinner', .35]],
  4: [['breakfast', .25], ['lunch', .3], ['snack', .15], ['dinner', .3]],
  5: [['breakfast', .25], ['snack', .1], ['lunch', .3], ['snack', .1], ['dinner', .25]]
};
const $ = (s) => document.querySelector(s);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

function calcTargets(p) {
  const bmr = Math.round(10 * p.weight + 6.25 * p.height - 5 * p.age + OFF[p.sex]);
  const tdee = Math.round(bmr * ACT[p.activity]);
  let cal = tdee;
  if (!p.health && p.goal === 'gain') cal = Math.round(tdee + p.pace * 1100);
  if (!p.health && p.goal === 'lose') {
    cal = Math.round(Math.max(tdee - Math.min(p.pace * 1100, tdee * .25), FLOOR[p.sex]));
  }
  const protein = Math.round(PROT[p.goal] * p.weight);
  const fat = Math.round(cal * .25 / 9);
  const carbs = Math.max(100, Math.round((cal - protein * 4 - fat * 9) / 4));
  return { bmr, tdee, cal, protein, carbs, fat, water: Math.round(35 * p.weight) };
}

const snap = (s) => Math.min(2, Math.max(.5, Math.round(s * 4) / 4));
const toMeal = (m, i) => ({ id: i, name: m[0], slot: m[1], diet: m[2], al: m[3], cuisine: m[4], kcal: m[5], p: m[6], c: m[7], f: m[8] });
const scale = (m, s) => ({ meal: m, s, kcal: Math.round(m.kcal * s), p: Math.round(m.p * s), c: Math.round(m.c * s), f: Math.round(m.f * s) });

function genDay(pool, t, mpd, recent) {
  let best = [], bestErr = Infinity;
  for (let a = 0; a < 30; a++) {
    const items = [];
    for (const [slot, share] of SPLIT[mpd]) {
      const sk = t.cal * share, sp = t.protein * share;
      const top = pool.filter((m) => m.slot === slot).map((m) => {
        const it = scale(m, snap(sk / m.kcal));
        const score = Math.abs(it.kcal - sk) / sk + 2 * Math.abs(it.p - sp) / sp + (recent.has(m.id) ? .5 : 0);
        return { it, score };
      }).sort((x, y) => x.score - y.score).slice(0, 5);
      if (top.length) items.push(top[Math.floor(Math.random() * top.length)].it);
    }
    const kc = items.reduce((n, i) => n + i.kcal, 0), pr = items.reduce((n, i) => n + i.p, 0);
    const okK = Math.abs(kc - t.cal) / t.cal <= .05, okP = pr >= t.protein * .9;
    if (okK && okP) return items;
    const err = Math.abs(kc - t.cal) / t.cal + (okP ? 0 : 1);
    if (err < bestErr) { best = items; bestErr = err; }
  }
  return best;
}

let state = null;

function buildWeek() {
  const { pool, t, mpd } = state;
  const week = [];
  for (let d = 0; d < 7; d++) {
    const recent = new Set(week.slice(-3).flat().map((i) => i.meal.id));
    week.push(genDay(pool, t, mpd, recent));
  }
  state.week = week;
}

function renderTargets() {
  const t = state.t;
  const cells = [['Calories', t.cal], ['Protein g', t.protein], ['Carbs g', t.carbs], ['Fat g', t.fat], ['Water ml', t.water]];
  $('#targets').innerHTML = cells.map(([l, v]) => `<div><b class="num">${v}</b><span>${l}</span></div>`).join('');
  if (state.health) {
    $('#plantools').textContent = 'Your target is set to maintenance. Please talk to a doctor or dietitian.';
  } else $('#plantools').textContent = '';
}

function renderDay(i) {
  state.sel = i;
  document.querySelectorAll('#tabs button').forEach((b, k) => b.setAttribute('aria-selected', k === i));
  const items = state.week[i];
  const tot = items.reduce((a, x) => ({ k: a.k + x.kcal, p: a.p + x.p }), { k: 0, p: 0 });
  $('#day').innerHTML = items.map((x) => `
    <div class="card meal"><div><h4>${x.meal.name}</h4><small>${x.meal.slot} · ${x.s} serving${x.s === 1 ? '' : 's'}</small></div>
    <div class="num"><b>${x.kcal} kcal</b> <small><span class="p">P ${x.p}</span> <span class="c">C ${x.c}</span> <span class="f">F ${x.f}</span></small></div></div>`).join('') +
    `<p class="note num">Day total: ${tot.k} kcal, ${tot.p} g protein (target ${state.t.cal} kcal)</p>`;
}

function renderWeek() {
  $('#tabs').innerHTML = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
    .map((d, i) => `<button role="tab" type="button" data-i="${i}">${d}</button>`).join('');
  document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => renderDay(+b.dataset.i)));
  renderDay(state.sel || 0);
}

$('#form').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  const p = {
    sex: f.get('sex'), age: +f.get('age'), height: +f.get('height'), weight: +f.get('weight'),
    goal: f.get('goal'), pace: +f.get('pace'), activity: f.get('activity'), health: !!f.get('health')
  };
  const bmi = p.weight / (p.height / 100) ** 2;
  const err = $('#err');
  err.textContent = '';
  if (!f.get('terms')) return void (err.textContent = 'Please accept the Terms and Health Disclaimer.');
  if (!(p.age >= 18)) return void (err.textContent = 'Noctivrex is for adults 18 and over.');
  if (!(p.height >= 120 && p.height <= 230)) return void (err.textContent = 'Height must be 120-230 cm.');
  if (!(p.weight >= 30 && p.weight <= 250)) return void (err.textContent = 'Weight must be 30-250 kg.');
  if (bmi < 16) return void (err.textContent = 'Please speak to a doctor before starting a plan.');
  const allergies = f.getAll('al'), mpd = +f.get('mpd');
  const pool = window.MEALS.map(toMeal).filter((m) => ALLOWED[f.get('diet')].includes(m.diet) && !m.al.some((a) => allergies.includes(a)));
  const slots = [...new Set(SPLIT[mpd].map((s) => s[0]))];
  if (slots.some((s) => pool.filter((m) => m.slot === s).length < 3)) {
    return void (err.textContent = 'Not enough meals match your restrictions yet. Review your food preferences.');
  }
  state = { t: calcTargets(p), pool, mpd, health: p.health };
  buildWeek();
  $('#result').hidden = false;
  renderTargets();
  renderWeek();
  $('#result').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
});

$('#regen').addEventListener('click', () => { buildWeek(); renderWeek(); });

// Hero ring: fills to 72% and counts kcal down. Final state is already readable without animation.
(function hero() {
  const ring = $('#heroRing'), num = $('#heroKcal');
  if (reduce) { ring.setAttribute('stroke-dasharray', '72 100'); num.textContent = '1456'; return; }
  requestAnimationFrame(() => ring.setAttribute('stroke-dasharray', '72 100'));
  const t0 = performance.now();
  (function tick(now) {
    const k = Math.min(1, (now - t0) / 1200);
    num.textContent = Math.round(2083 - 627 * (1 - Math.pow(1 - k, 3)));
    if (k < 1) requestAnimationFrame(tick);
  })(t0);
})();
