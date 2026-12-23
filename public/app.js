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

// --- generation wait state ---------------------------------------------------
// One tap = one song: while a generation is in flight, Create and Regenerate
// stay disabled so impatient repeat taps cannot burn extra free songs.
const GENERATE_LABEL = $('#generate').textContent;
const REGENERATE_LABEL = $('#regenerate').textContent;
let generationInFlight = false;

function setGenerationBusy(busy) {
  generationInFlight = busy;
  const gen = $('#generate'), reg = $('#regenerate');
  gen.disabled = busy; reg.disabled = busy;
  gen.textContent = busy ? 'Making your song…' : GENERATE_LABEL;
  reg.textContent = busy ? 'Making your song…' : REGENERATE_LABEL;
}

const POLL_INTERVAL_MS = 4000;
const POLL_MAX_WAIT_MS = 3 * 60 * 1000; // ~3 minutes stuck = offer the exit
const POLL_MAX_FAILURES = 3; // consecutive dropped checks before the same exit

// Cat video: lives inside the Step 2 wait card and may only be on screen
// (and playing) while a generation is actually in flight. It is toggled at
// exactly the points where #generating-note is shown or hidden.
function setWaitCat(show) {
  const wrap = $('#wait-cat'); if (!wrap) return;
  wrap.hidden = !show;
  const v = wrap.querySelector('video');
  if (!v) return;
  if (show) { const p = v.play(); if (p && p.catch) p.catch(() => {}); }
  else v.pause();
}
setWaitCat(false); // autoplay must not start it behind the hidden card on page load

function showGenerationStuck() {
  $('#generating-note').hidden = true;
  setWaitCat(false);
  $('#takes').innerHTML = '<p class="err">This is taking longer than it should, and we are not getting updates on your song. Please tap Regenerate to try again.</p>';
  $('#regenerate').hidden = false;
  setGenerationBusy(false);
}

async function pollGeneration(id) {
  $('#step2').hidden = false;
  $('#generating-note').hidden = false;
  setWaitCat(true);
  $('#generating-note').textContent = 'Your song is being generated — usually under a minute. Stay on this page.';
  $('#takes').innerHTML = ''; $('#regenerate').hidden = true;
  const startedAt = Date.now();
  let failures = 0;
  for (;;) {
    let data = null;
    try {
      const res = await fetch(`/api/generation/${id}`);
      data = await res.json();
      if (!res.ok) throw new Error('status check failed');
      failures = 0;
    } catch (e) {
      failures += 1;
      if (failures >= POLL_MAX_FAILURES || Date.now() - startedAt > POLL_MAX_WAIT_MS) { showGenerationStuck(); return; }
    }
    if (data) {
      if (data.status === 'ready') { setGenerationBusy(false); renderTakes(data); return; }
      if (data.status === 'failed') {
        setGenerationBusy(false);
        $('#generating-note').hidden = true;
        setWaitCat(false);
        $('#takes').innerHTML = `<p class="err">${data.error || 'That generation did not finish.'} You can try again — it does not use one of your free songs.</p>`;
        $('#regenerate').hidden = false;
        return;
      }
      if (Date.now() - startedAt > POLL_MAX_WAIT_MS) { showGenerationStuck(); return; }
    }
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
  }
}

function renderTakes(data) {
  $('#generating-note').hidden = true;
  setWaitCat(false);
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
  $('#takes').scrollIntoView({ behavior: 'smooth' });
}

async function startGeneration() {
  if (generationInFlight) return; // one tap = one song
  const err = $('#gen-error'); err.hidden = true;
  setGenerationBusy(true);
  // A fresh generation orphans any earlier pick: clear the selection, close
  // Step 3 and drop any mounted checkout, so payment can never point at a
  // take from a previous generation.
  state.selectedTakeId = null;
  $('#step3').hidden = true;
  resetCheckout();
  try {
    const res = await fetch('/api/generate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(brief()) });
    const data = await res.json();
    if (res.status === 402) { $('#unlock').hidden = false; err.textContent = 'Add your email below to keep creating.'; err.hidden = false; setGenerationBusy(false); return; }
    if (!res.ok) { err.textContent = data.error || 'Something went wrong.'; err.hidden = false; setGenerationBusy(false); return; }
    state.generationId = data.generationId;
    // pollGeneration unhides Step 2 in its synchronous first lines; scroll
    // only after that — scrolling a still-hidden card does nothing.
    pollGeneration(data.generationId);
    document.getElementById('step2').scrollIntoView({ behavior: 'smooth' });
  } catch (e) {
    err.textContent = 'Something went wrong. Please check your connection and try again.';
    err.hidden = false;
    setGenerationBusy(false);
  }
}
$('#generate').addEventListener('click', startGeneration);
$('#regenerate').addEventListener('click', startGeneration);
$('#unlock-btn').addEventListener('click', async () => {
  const res = await fetch('/api/unlock', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: $('#unlock-email').value }) });
  if (res.ok) { $('#unlock').hidden = true; startGeneration(); }
});

// --- payment step ------------------------------------------------------------
// Same dead-tap class fixed for generation: lock the button while checkout
// is being prepared (one tap = one checkout), never fail silently, bring the
// payment form into view once it mounts, and if she edits the letter/address
// after it mounts, drop the stale checkout so payment always matches what's
// on screen.
const PAY_LABEL = $('#pay').textContent;
let checkoutMounted = false;
let payInFlight = false;

function resetCheckout() {
  checkoutMounted = false;
  payInFlight = false;
  $('#checkout').innerHTML = '';
  const pay = $('#pay');
  pay.disabled = false;
  pay.textContent = PAY_LABEL;
}

['senderName', 'relationship', 'message', 'recipientName', 'street', 'city', 'state', 'zip']
  .forEach((id) => document.getElementById(id).addEventListener('input', () => {
    if (checkoutMounted) resetCheckout();
  }));

$('#pay').addEventListener('click', async () => {
  if (payInFlight || checkoutMounted) return; // one tap = one checkout
  const err = $('#pay-error'); err.hidden = true;
  const payload = {
    generationId: state.generationId, takeId: state.selectedTakeId,
    message: $('#message').value, senderName: $('#senderName').value, relationship: $('#relationship').value,
    recipientName: $('#recipientName').value, street: $('#street').value, city: $('#city').value,
    state: $('#state').value, zip: $('#zip').value,
  };
  if (!payload.senderName.trim()) {
    err.textContent = 'Please add your name — it signs the letter.';
    err.hidden = false;
    err.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }
  payInFlight = true;
  const pay = $('#pay');
  pay.disabled = true;
  pay.textContent = 'Getting payment ready…';
  try {
    const res = await fetch('/api/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const data = await res.json();
    if (!res.ok) {
      err.textContent = data.error || 'Something went wrong. Please try again.';
      err.hidden = false;
      err.scrollIntoView({ behavior: 'smooth', block: 'center' });
      resetCheckout();
      return;
    }
    const stripe = Stripe(data.publishableKey);
    const checkout = await stripe.initEmbeddedCheckout({ clientSecret: data.clientSecret });
    checkout.mount('#checkout');
    checkoutMounted = true;
    payInFlight = false;
    pay.textContent = 'Payment is ready below';
    document.getElementById('checkout').scrollIntoView({ behavior: 'smooth' });
  } catch (e) {
    err.textContent = 'Something went wrong. Please check your connection and try again.';
    err.hidden = false;
    err.scrollIntoView({ behavior: 'smooth', block: 'center' });
    resetCheckout();
  }
});

$('#code-go').addEventListener('click', () => {
  const code = $('#code-entry').value.trim().toUpperCase();
  if (code) window.location.href = `/song/${encodeURIComponent(code)}`;
});
