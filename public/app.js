'use strict';
const $ = (s) => document.querySelector(s);

$('#bonnie-choices').innerHTML = ['Girl', 'Age 9', 'Golden hair', 'Space and planets', 'Two little sisters', 'Dreams of a puppy', 'Big bright smile', 'Heart of the home', 'Pop']
  .map((v) => `<span class="chip" aria-pressed="true">${v}</span>`).join('');

const state = { generationId: null, selectedTakeId: null };

// --- about-text parsing ------------------------------------------------------
// The form now takes one free-text "Tell us about them" box instead of tap
// chips. The song builder on the server still works with the structured
// fields it has always used, so we read the familiar words out of her text
// and fill those fields in. Her exact words ALSO go through untouched as
// extraDetails, which the song sings as its own verse line either way — so
// nothing she writes is lost, and the words below only decide which theme
// and details the song is built around. Matches are returned in the order
// she mentions them: the first interest she names still drives the song's
// theme, exactly like the first chip she used to tap.
const INTEREST_WORDS = [
  [/\bspace\b|\bplanets?\b|\brockets?\b|\bstars?\b|\bmoon\b/, 'Space and planets'],
  [/\bdinosaurs?\b|\bdinos?\b|\bt-?rex\b/, 'Dinosaurs'],
  [/\bsoccer\b|\bfootball\b/, 'Soccer'],
  [/\bdanc\w*\b|\bballet\b/, 'Dancing'],
  [/\bdraw\w*\b|\bpaint\w*\b|\bcoloring\b|\bcrayons?\b/, 'Drawing'],
  [/\banimals?\b|\bdogs?\b|\bcats?\b|\bpupp\w+\b|\bhorses?\b|\bkittens?\b/, 'Animals'],
  [/\bsuperhero\w*\b|\bsuper hero\w*\b/, 'Superheroes'],
  [/\bmusic\b|\bsing\w*\b|\bpiano\b|\bguitar\b/, 'Music'],
  [/\bread\w*\b|\bbooks?\b|\bstory\b|\bstories\b/, 'Reading'],
  [/\bswim\w*\b/, 'Swimming'],
  [/\btrains?\b/, 'Trains'],
  [/\bcook\w*\b|\bbak\w*\b/, 'Cooking'],
  [/\bminecraft\b|\bvideo games?\b|\bgaming\b|\bgamer\b|\bfortnite\b|\broblox\b|\bnintendo\b|\bplaystation\b|\bxbox\b|\bzelda\b|\bmario\b|\bpokemon\b/, 'Video games'],
  [/\bpizza\b/, 'Pizza'],
  [/\bbikes?\b|\bbicycles?\b|\bcycling\b/, 'Riding bikes'],
  [/\bschool\b|\bkindergarten\b|\bclassroom\b|\bteacher\b/, 'School'],
];

const SPECIAL_WORDS = [
  [/\bheart of (the|our) home\b/, 'Heart of the home'],
  [/\bdreams? of a puppy\b|\bwants a puppy\b|\bwish\w* for a puppy\b/, 'Dreams of a puppy'],
  [/\bsmile\b/, 'Big bright smile'],
  [/\blaugh\w*\b/, 'Loves to laugh'],
  [/\bbrave\b|\bkind\b/, 'Brave and kind'],
  [/\bhugs?\b/, 'Best hug giver'],
  [/\bbig sister\b/, 'Has a big sister'],
  [/\bbig brother\b/, 'Has a big brother'],
  [/\blittle sister\b/, 'Has a little sister'],
  [/\blittle brother\b/, 'Has a little brother'],
];

function scanWords(text, table) {
  const lower = text.toLowerCase();
  const found = [];
  for (const [re, value] of table) {
    const m = re.exec(lower);
    if (m) found.push({ at: m.index, value });
  }
  found.sort((a, b) => a.at - b.at);
  return found.map((f) => f.value);
}

// Hair / eye colors used to be tap chips with a fixed set of values. If she
// writes them ("brown hair", "her eyes are blue") we recover the same values;
// if she doesn't mention them, the fields stay blank and the song uses its
// built-in no-color lines, exactly as it did when the chips were left untapped.
function scanColor(text, kind) {
  const colors = kind === 'hair' ? ['brown', 'black', 'blonde', 'golden', 'red'] : ['brown', 'blue', 'green', 'hazel'];
  const lower = text.toLowerCase();
  const nouns = kind === 'hair' ? 'hair' : 'eyes?';
  let m = new RegExp('\\b(' + colors.join('|') + ')\\s+' + nouns + '\\b').exec(lower);
  if (!m) m = new RegExp('\\b' + nouns + '\\s+(?:is|are|was)\\s+(' + colors.join('|') + ')\\b').exec(lower);
  return m ? m[1].charAt(0).toUpperCase() + m[1].slice(1) : '';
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
  document.querySelectorAll('input[name="gender"]').forEach((r) => { r.checked = false; });
  $('#childName').value = '';
  $('#ageSelect').value = '';
  $('#extraDetails').value = '';
  $('#styleSelect').value = 'pop';
  document.getElementById('create').scrollIntoView({ behavior: 'smooth' });
});

function brief() {
  const about = $('#extraDetails').value.trim();
  const genderEl = document.querySelector('input[name="gender"]:checked');
  const ageVal = $('#ageSelect').value;
  return {
    childName: $('#childName').value.trim(),
    gender: genderEl ? genderEl.value : '',
    childAge: ageVal ? parseInt(ageVal, 10) : null,
    hairColor: scanColor(about, 'hair'),
    eyeColor: scanColor(about, 'eyes'),
    interests: scanWords(about, INTEREST_WORDS),
    special: scanWords(about, SPECIAL_WORDS),
    extraDetails: about,
    style: $('#styleSelect').value,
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
  $('#takes').innerHTML = '<p><strong>Have a listen — then send the one you love:</strong></p>' + data.takes.map((t) => `
    <div class="take" data-take="${t.takeId}">
      <p style="margin:0 0 6px"><strong>${t.title || 'Your song'}</strong> — version ${t.idx + 1}</p>
      <audio controls controlsList="nodownload" src="${t.audioUrl}"></audio>
      <button class="btn small choose cart-btn" type="button" data-take="${t.takeId}" aria-label="Send this one — go to checkout" title="Send this one — go to checkout"><svg class="cart-ico" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg></button>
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
