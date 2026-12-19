# Check, Please! 🧾

**Every Hevy workout, served as a restaurant bill.**

Finish a workout in Hevy and Check, Please! prints it as a receipt. Each exercise is a dish, each working set is on the tab, and the total is the weight you really lifted. The chef leaves notes based on what you actually did.

<img src="docs/sample-bill.png" width="380" alt="A sample bill">

An entry for **Hevy Labs 2026**, category **Funniest idea**. Check, Please! is an independent app that works with Hevy. It is not made, run or endorsed by Hevy.

## What's on the bill

Everything comes from your real Hevy data:

- **Dishes:** each exercise becomes a dish ("Leg Extension Linguine", "Lat Pulldown Pappardelle", "Veal (Calf Raised)"). Unknown exercises get a dish for their muscle group.
- **Prices:** working-set volume (weight × reps) in kg or lbs. Bodyweight moves are priced in reps, timed ones in minutes, cardio in distance.
- **Warm-ups** are an amuse-bouche, on the house. **Drop sets** are an extra helping. **Failure sets** were sent back to the kitchen.
- **Chef's Special:** a red stamp for every exercise where you beat your heaviest weight from earlier workouts (checked against your Hevy exercise history).
- **The restaurant** depends on what you trained most: Osteria Quadricep for legs, Chez Pec for chest, The Lat Lounge for back, and so on.
- **Chef's notes:** honest roasts from the numbers. Skipped legs, a 6 a.m. start, a 110-minute stay, 25 working sets, a 22-rep calf set.
- **Total lifted**, compared to something real ("That's 2.9 adult elephants").
- **Loyalty card:** one stamp per workout. Every 10th visit earns a free rest day.
- **Table number** = your workout count in Hevy.

Bills arrive by themselves within a minute of saving a workout (Hevy app webhook). You can also bill any older workout from your list, reprint after editing, and download the bill as a PNG to share yourself.

## How it works

- Node.js + TypeScript + Express, server-rendered pages, no front-end build.
- Hevy OAuth (authorization code flow), with single-use refresh tokens refreshed one at a time per user.
- Hevy app webhook `workout.created`, HMAC-SHA256 signature checked on the raw body, answered with 200 at once, billed in the background.
- Postgres for users and bills (memory store for local runs). OAuth tokens are encrypted with AES-256-GCM.
- Receipts are drawn as SVG and turned into PNG with resvg, using the Courier Prime font (OFL).
- The joke engine is deterministic: the same workout always prints the same bill. No AI service is used.

Hevy scopes requested: `read-workout`, `read-exercise`, `read-profile`. The app never writes to Hevy.

## Run it locally

```bash
npm install
npm run demo        # renders out/sample-bill.png from a sample workout, no account needed
npm test            # unit tests and a full flow against a fake Hevy
npm run dev         # http://localhost:3000 (needs HEVY_CLIENT_ID and HEVY_CLIENT_SECRET to connect)
```

Copy `.env.example` to `.env` and fill it in. Create the OAuth app at developers.hevy.com with:

- Redirect URI: `<BASE_URL>/oauth/callback`
- Webhook URL: `<BASE_URL>/webhook/hevy`
- Scopes: `read-workout`, `read-exercise`, `read-profile`

## Deploy on Railway

1. New project from this repo, plus a Postgres database.
2. Set `BASE_URL`, `HEVY_CLIENT_ID`, `HEVY_CLIENT_SECRET`, `SESSION_SECRET`, `TOKEN_KEY`, `NODE_ENV=production`, and `DATABASE_URL` (reference the Postgres variable).
3. Health check: `/healthz`.

## Privacy

Bills are visible only to the signed-in user. No public links, leaderboards, ads, trackers or AI providers. Data is kept only while connected and deleted on disconnect (or within 24 hours of removing the app in Hevy). Full notice at `/privacy`.

## Licence

MIT. Courier Prime font under the SIL Open Font License 1.1.
