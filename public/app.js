'use strict';
const $ = (s) => document.querySelector(s);

const INTERESTS = ['Space and planets', 'Dinosaurs', 'Soccer', 'Dancing', 'Drawing', 'Animals', 'Superheroes', 'Music', 'Reading', 'Swimming', 'Trains', 'Cooking'];
const SPECIAL = ['Big bright smile', 'Heart of the home', 'Dreams of a puppy', 'Loves to laugh', 'Brave and kind', 'Best hug giver', 'Has a big sister', 'Has a big brother', 'Has a little sister', 'Has a little brother'];

function chipHtml(values) { return values.map((v) => `<button type="button" class="chip" data-value="${v}">${v}</button>`).join(''); }
$('#interest-chips').innerHTML = chipHtml(INTERESTS);
$('#special-chips').innerHTML = chipHtml(SPECIAL);
$('#age-chips').innerHTML = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18].map((a) => `<button type="button" class="chip" data-value="${a}">${a}</button>`).join('');
$('#bonnie-choices').innerHTML = ['Girl', 'Age 9', 'Golden hair', 'Space and planets', 'Two little sisters', 'Dreams of a puppy', 'Big bright smile', 'Heart of the home', 'Pop']
  .map((v) => `<span class="chip" aria-pressed="true">${v}</span>`).join('');

const state = { gender: '', age: null, hair: '', eyes: '', interests: new Set(), special: new Set(), style: '', generationId: null, selectedTakeId: null };

document.querySelectorAll('.chips[data-group]').forEach((group) => {
  group.addEventListener('click', (e) => {
    const btn = e.target.closest('.chip'); if (!btn) return;
    const name = group.dataset.group, single = group.dataset.single === '1', val = btn.dataset.value;
    if (single) {
      group.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', 'false'));
      btn.setAttribute('aria-pressed', 'true');
      if (name === 'gender') state.gender = val;
      if (name === 'age') state.age = parseInt(val, 10);
      if (name === 'hair') state.hair = val;
      if (name === 'eyes') state.eyes = val;
      if (name === 'style') state.style = val;
    } else {
      const set = name === 'interests' ? state.interests : state.special;
      if (set.has(val)) { set.delete(val); btn.setAttribute('aria-pressed', 'false'); }
      else { set.add(val); btn.setAttribute('aria-pressed', 'true'); }
    }
  });
});

function press(groupName, value) {
  document.querySelectorAll(`.chips[data-group="${groupName}"] .chip`).forEach((c) => {
    const on = Array.isArray(value) ? value.includes(c.dataset.value) : c.dataset.value === String(value);
    c.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}

// Hero CTA: anonymous funnel counter ping (loads -> taps -> generations).
// The anchor itself still just jumps to #create; this only counts the tap.
const heroCta = document.getElementById('hero-cta');
if (heroCta) heroCta.addEventListener('click', () => {
  try { navigator.sendBeacon('/api/cta-tap', new Blob(['{}'], { type: 'application/json' })); } catch (_) { /* counting must never break the jump */ }
});

$('#like-bonnie').addEventListener('click', () => {
  // Preset ONLY the music style (Pop). Everything else starts blank so the
  // visitor builds their own child's song, not a copy of the example.
  state.gender = ''; state.age = null; state.hair = ''; state.eyes = '';
  state.interests = new Set(); state.special = new Set(); state.style = 'pop';
  $('#childName').value = '';
  $('#extraDetails').value = '';
  press('gender', ''); press('age', ''); press('hair', ''); press('eyes', '');
  press('interests', []); press('special', []); press('style', 'pop');
  document.getElementById('create').scrollIntoView({ behavior: 'smooth' });
});

function brief() {
  return {
    childName: $('#childName').value.trim(),
    gender: state.gender,
    childAge: state.age,
    hairColor: state.hair,
    eyeColor: state.eyes,
    interests: [...state.interests],
    special: [...state.special],
    extraDetails: $('#extraDetails').value.trim(),
    style: state.style,
  };
}

async function pollGeneration(id) {
  $('#step2').hidden = false; $('#generating-note').hidden = false; $('#takes').innerHTML = ''; $('#regenerate').hidden = true;
  for (;;) {
    const res = await fetch(`/api/generation/${id}`);
    const data = await res.json();
    if (data.status === 'ready') { renderTakes(data); return; }
    if (data.status === 'failed') {
      $('#generating-note').hidden = true;
      $('#takes').innerHTML = `<p class="err">${data.error || 'That generation did not finish.'} You can try again — it does not use one of your free songs.</p>`;
      $('#regenerate').hidden = false;
      return;
    }
    await new Promise((r) => setTimeout(r, 4000));
  }
}

function renderTakes(data) {
  $('#generating-note').hidden = true;
  $('#regenerate').hidden = false;
  $('#takes').innerHTML = '<p><strong>Pick the one you love:</strong></p>' + data.takes.map((t) => `
    <div class="take" data-take="${t.takeId}">
      <p style="margin:0 0 6px"><strong>${t.title || 'Your song'}</strong> — version ${t.idx + 1}</p>
      <audio controls src="${t.audioUrl}"></audio>
      <button class="btn small choose" type="button" data-take="${t.takeId}">Choose this one</button>
    </div>`).join('');
  document.querySelectorAll('.choose').forEach((btn) => btn.addEventListener('click', () => {
    state.selectedTakeId = parseInt(btn.dataset.take, 10);
    document.querySelectorAll('.take').forEach((el) => el.classList.toggle('selected', parseInt(el.dataset.take, 10) === state.selectedTakeId));
    $('#step3').hidden = false;
    $('#step3').scrollIntoView({ behavior: 'smooth' });
  }));
  if (typeof data.freeLeft === 'number') $('#cap-note').textContent = data.freeLeft > 0 ? `Free songs left: ${data.freeLeft}` : '';
}

async function startGeneration() {
  const err = $('#gen-error'); err.hidden = true;
  const btn = $('#generate'); btn.disabled = true;
  try {
    const res = await fetch('/api/generate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(brief()) });
    const data = await res.json();
    if (res.status === 402) { $('#unlock').hidden = false; err.textContent = 'Add your email below to keep creating.'; err.hidden = false; return; }
    if (!res.ok) { err.textContent = data.error || 'Something went wrong.'; err.hidden = false; return; }
    state.generationId = data.generationId;
    document.getElementById('step2').scrollIntoView({ behavior: 'smooth' });
    pollGeneration(data.generationId);
  } finally { btn.disabled = false; }
}
$('#generate').addEventListener('click', startGeneration);
$('#regenerate').addEventListener('click', startGeneration);
$('#unlock-btn').addEventListener('click', async () => {
  const res = await fetch('/api/unlock', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: $('#unlock-email').value }) });
  if (res.ok) { $('#unlock').hidden = true; startGeneration(); }
});

$('#pay').addEventListener('click', async () => {
  const err = $('#pay-error'); err.hidden = true;
  const payload = {
    generationId: state.generationId, takeId: state.selectedTakeId,
    message: $('#message').value, senderName: $('#senderName').value, relationship: $('#relationship').value,
    recipientName: $('#recipientName').value, street: $('#street').value, city: $('#city').value,
    state: $('#state').value, zip: $('#zip').value,
  };
  if (!payload.senderName.trim()) { err.textContent = 'Please add your name — it signs the letter.'; err.hidden = false; return; }
  const res = await fetch('/api/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  const data = await res.json();
  if (!res.ok) { err.textContent = data.error || 'Something went wrong.'; err.hidden = false; return; }
  const stripe = Stripe(data.publishableKey);
  const checkout = await stripe.initEmbeddedCheckout({ clientSecret: data.clientSecret });
  checkout.mount('#checkout');
  $('#pay').disabled = true;
});

$('#code-go').addEventListener('click', () => {
  const code = $('#code-entry').value.trim().toUpperCase();
  if (code) window.location.href = `/song/${encodeURIComponent(code)}`;
});
