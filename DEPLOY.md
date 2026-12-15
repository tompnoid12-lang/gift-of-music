# Deploying The Gift of Music (public hosting)

This folder is a complete standalone version of the store — same pages, same
flow, same $19.99 price — that runs on a normal web host so it can live at
**sendgiftofmusic.com**. Everything below is written for Render; Fly.io notes
are at the bottom as the alternative.

> **Golden rule:** secret keys are pasted **only into the host's own
> environment-variable settings** (step 3). Never into chat, never into this
> folder, never into a file you upload anywhere else.

---

## Step 1 — Put this code where the host can build it

Easiest: create a free GitHub account (if you don't have one), make a
**private** repository, and upload the contents of this `hosting/` folder to
it. Render builds straight from the repo using the included `Dockerfile` and
`render.yaml`.

(If you'd rather not use GitHub, Fly.io can deploy this folder directly from
your computer with `fly launch` — see the Fly notes.)

## Step 2 — Create the service on Render

1. Sign up at **render.com**.
2. **New → Web Service**, connect the GitHub repo from step 1.
3. Render reads `render.yaml`: Docker service, a 5 GB persistent disk mounted
   at `/app/data` (this holds the order database and the song files — do not
   skip the disk or orders vanish on redeploy), health check at `/healthz`.
4. Pick the **Starter** plan (a running instance + disk; free instances sleep
   and would make song generation feel broken).

## Step 3 — Paste the environment variables (Render dashboard → your service → Environment)

Set each of these. Values marked 🔑 are secrets you paste yourself:

| Variable | Value |
|---|---|
| `PUBLIC_BASE_URL` | `https://sendgiftofmusic.com` |
| `STRIPE_PRICE_ID` | `price_1UmxyrHwm3T6HAJXbqYKx0k7` (already set in render.yaml) |
| 🔑 `BEATAPI_API_KEY` | Your BeatAPI key (the same one the Muse connector uses — from your BeatAPI account page) |
| 🔑 `STRIPE_SECRET_KEY` | From your **live** Stripe account: Dashboard → Developers → API keys → **Secret key** (`sk_live_…`). **You paste this into Render yourself — never send it to Muse or anyone in chat.** |
| `STRIPE_PUBLISHABLE_KEY` | The matching `pk_live_…` publishable key (safe to share, but set it here too) |
| 🔑 `LOB_API_KEY` | Your **live** Lob key (`live_…`) from Lob → Settings → API Keys (Live) |
| `RETURN_NAME` | `The Gift of Music` |
| `RETURN_STREET` | Your return street address (e.g. `1951 Lenox St Apt D`) |
| `RETURN_CITY` | `Harrisburg` |
| `RETURN_STATE` | `PA` |
| `RETURN_ZIP` | `17104` |
| 🔑 `OWNER_TOKEN` | A password **you invent** for the "My letters" owner page |

Deploy. When Render says the service is live, open its `onrender.com` URL and
check the home page loads, the ad video plays, and Bonnie's example plays.

## Step 4 — Point sendgiftofmusic.com at it (Porkbun)

1. In Render: your service → **Settings → Custom Domains → Add** →
   `sendgiftofmusic.com` and also `www.sendgiftofmusic.com`. Render shows you
   the exact DNS values to use — copy from there.
2. In **Porkbun** → your domain → **DNS records**:
   - For `www`: add a **CNAME** record, host `www`, pointing to the value
     Render gave you (your `….onrender.com` hostname).
   - For the bare domain (`sendgiftofmusic.com`): add the **ALIAS/ANAME**
     record Render specifies (Porkbun supports ALIAS at the root). If Render
     instead gives you an **A record** IP, add that as an A record with an
     empty host.
   - Delete any old/parking records that conflict (Porkbun's default parking
     A records).
3. Wait for DNS to propagate (minutes to a few hours). Render issues the
   HTTPS certificate automatically once DNS resolves.

## Step 5 — Prove it with one real order

Before announcing anything, place one real order on
**https://sendgiftofmusic.com** yourself: make a song, pay the real $19.99
with your own card, confirm (a) the order appears under **My letters** (use
your `OWNER_TOKEN`), (b) the Lob letter is created (check the proof link),
and (c) the code on the letter opens the song page and plays your chosen
take. That is the whole chain with real money, exactly like a customer's.

---

## Fly.io alternative (brief)

1. Install the Fly CLI, run `fly launch` in this folder (it reads the
   `Dockerfile`), app name e.g. `gift-of-music`.
2. `fly volumes create gom_data --size 5` and mount it at `/app/data` in
   `fly.toml` (`[mounts] source="gom_data" destination="/app/data"`).
3. Set the same environment variables as secrets: `fly secrets set
   BEATAPI_API_KEY=… STRIPE_SECRET_KEY=… …` (again, typed by you, locally).
4. `fly deploy`, then attach the domain: `fly certs add sendgiftofmusic.com`
   and add the A/AAAA (or CNAME) records Fly prints into Porkbun DNS.

---

## How the pieces map

| Piece | Env var(s) | Notes |
|---|---|---|
| Song generation (Suno v6 via BeatAPI) | `BEATAPI_API_KEY` | 2 takes per song; finished MP3s are downloaded into the data disk immediately. Stuck generations self-heal on read; failures are honest and don't use a visitor's free songs (3 free per visitor, then an email unlocks more). |
| Payments (Stripe Checkout, embedded form) | `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_PRICE_ID` | Uses your existing live $19.99 price. An order is created **only** after the server verifies Stripe reports the session paid for exactly $19.99. |
| Letters (Lob) | `LOB_API_KEY`, `RETURN_*` | Paid orders auto-create a color First Class letter; the QR on it encodes `https://sendgiftofmusic.com/song/<code>`. Letter HTML is kept under Lob's 10,000-character limit with a compact QR. Status (printing → in the mail → delivered) refreshes when you open My letters. |
| Owner page | `OWNER_TOKEN` | `/owner.html` — type your token to see orders and letter proofs. |
| Storage | `DATA_DIR` (default `/app/data`) | One SQLite database + song files on the persistent disk. Back up by copying the disk contents. |
