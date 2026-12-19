# Hevy Labs submission draft (not submitted)

**Project name:** Check, Please!
**Category:** Funniest idea
**One line:** Every Hevy workout, served as a restaurant bill.

**What it does:**
Connect your Hevy account once. Every workout you save is printed as a restaurant receipt within a minute: each exercise becomes a dish, each working set is on the tab, and the total is the weight you really lifted. New personal bests get a red "Chef's Special" stamp, the chef leaves notes from your real numbers (skipped legs, 6 a.m. starts, 25-set buffets), and a loyalty card gives you a free rest day every 10th visit. Download the bill as an image to share.

**Why people come back:** a new bill after every workout, a loyalty card that fills up, and records that get stamped.

**Live link:** https://check-please-production.up.railway.app
**Repository:** https://github.com/kipster254/check-please (private until you make it public)

**Testing instructions for judges:**
1. Open the live link and press Connect with Hevy.
2. Tick the consent box, then approve on Hevy.
3. You land on the bill for your most recent workout.
4. Go to Your bills to bill any of your last workouts, or log a new workout in Hevy: its bill appears by itself within a minute.
5. Press Download image to get the PNG.
6. Settings: switch kg / lbs. Disconnect deletes all your data.

**Privacy / technical:**
- Scopes: read-workout, read-exercise, read-profile. Never writes to Hevy.
- Data kept: Hevy user id, username, unit, time zone, encrypted tokens, printed bills. Kept only while connected; deleted on disconnect or within 24 hours of removing the app in Hevy.
- Hosting: Railway (app and Postgres). No AI providers, no analytics, no public sharing links, no data combined across users.
- Stack: Node.js, TypeScript, Express, Postgres, resvg.

**Screenshots (3):** landing page with sample bill, a real bill page, the bills list.
