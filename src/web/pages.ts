// Server-rendered HTML. No front-end build step on purpose.

import type { Bill } from "../bill/build.js";
import type { HevyWorkout } from "../hevy/types.js";
import type { BillRecord } from "../store/index.js";

export function esc(s: unknown): string {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

export const FONT_CSS = `
@font-face { font-family: "Courier Prime"; src: url("/fonts/CourierPrime_400Regular.ttf") format("truetype"); font-weight: 400; font-display: swap; }
@font-face { font-family: "Courier Prime"; src: url("/fonts/CourierPrime_700Bold.ttf") format("truetype"); font-weight: 700; font-display: swap; }`;

const CSS = `
${FONT_CSS}
:root { --ink: #2b2a28; --paper: #fbf7ee; --red: #b3261e; --bg: #1f1d1a; --muted: #b9b2a3; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: #f3eee4; font: 17px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; }
a { color: #ffd59a; }
main { max-width: 980px; margin: 0 auto; padding: 28px 20px 64px; }
header.top { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
.brand { font-family: "Courier Prime", monospace; font-weight: 700; font-size: 26px; color: #fff; text-decoration: none; }
.brand span { color: var(--red); background: var(--paper); padding: 0 6px; margin-left: 4px; }
.hero { display: grid; grid-template-columns: 1.1fr 1fr; gap: 40px; align-items: start; margin-top: 36px; }
.hero.bill-layout { grid-template-columns: minmax(0, 480px) 1fr; }
@media (max-width: 820px) { .hero, .hero.bill-layout { grid-template-columns: 1fr; } }
h1 { font-family: "Courier Prime", monospace; font-size: 44px; line-height: 1.1; margin: 0 0 16px; }
h2 { font-family: "Courier Prime", monospace; font-size: 26px; margin: 36px 0 12px; }
p.lead { font-size: 20px; color: #e8e1d3; }
.muted { color: var(--muted); font-size: 15px; }
.btn { display: inline-block; border: 0; cursor: pointer; background: #ffd59a; color: #1f1d1a; font-weight: 700; font-size: 17px;
  padding: 13px 22px; border-radius: 10px; text-decoration: none; font-family: inherit; }
.btn.secondary { background: transparent; color: #ffd59a; border: 1.5px solid #ffd59a; }
.btn.small { padding: 8px 14px; font-size: 15px; }
.btn.danger { background: transparent; color: #ff9b8f; border: 1.5px solid #ff9b8f; }
.receipt { filter: drop-shadow(0 18px 30px rgba(0,0,0,.45)); max-width: 480px; width: 100%; }
.receipt svg { width: 100%; height: auto; display: block; }
ul.steps { padding-left: 20px; } ul.steps li { margin: 6px 0; }
table.list { width: 100%; border-collapse: collapse; margin-top: 8px; }
table.list td { padding: 12px 8px; border-bottom: 1px solid #3a3631; vertical-align: middle; }
table.list td.when { color: var(--muted); font-size: 15px; white-space: nowrap; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 18px; }
.card { background: #2a2723; border-radius: 12px; padding: 14px; text-decoration: none; color: inherit; display: block; }
.card .name { font-family: "Courier Prime", monospace; font-weight: 700; font-size: 18px; color: #fff; }
.card .meta { color: var(--muted); font-size: 14px; }
.card .total { font-family: "Courier Prime", monospace; font-size: 20px; color: #ffd59a; margin-top: 6px; }
.notice { background: #2f3b2a; border-radius: 10px; padding: 12px 16px; margin: 18px 0; }
.error { background: #4a2420; }
footer { margin-top: 56px; color: var(--muted); font-size: 14px; border-top: 1px solid #3a3631; padding-top: 16px; }
.actions { display: flex; gap: 12px; flex-wrap: wrap; margin: 18px 0; }
form.inline { display: inline; }
label.unit { margin-right: 16px; }
`;

function layout(title: string, body: string, opts: { signedIn?: boolean } = {}): string {
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="Every Hevy workout, served as a restaurant bill.">
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🧾</text></svg>">
<style>${CSS}</style>
</head><body><main>
<header class="top">
  <a class="brand" href="/">Check,<span>Please!</span></a>
  <nav>${opts.signedIn ? `<a href="/bills">Your bills</a>` : `<a href="/privacy">Privacy</a>`}</nav>
</header>
${body}
<footer>
  Check, Please! is an independent app that works with Hevy. It is not made, run or endorsed by Hevy.
  &nbsp;·&nbsp; <a href="/privacy">Privacy</a>
</footer>
</main></body></html>`;
}

const TZ_SCRIPT = `<script>
(function () {
  var tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  document.querySelectorAll("a[data-connect]").forEach(function (a) { a.href = "/connect?tz=" + encodeURIComponent(tz); });
})();
</script>`;

export function landingPage(sampleSvg: string, signedIn: boolean, error?: string, msg?: string): string {
  return layout("Check, Please! Your Hevy workout, served as a restaurant bill", `
${error ? `<div class="notice error">${esc(error)}</div>` : ""}
${msg ? `<div class="notice">${esc(msg)}</div>` : ""}
<section class="hero">
  <div>
    <h1>Your workout,<br>itemised.</h1>
    <p class="lead">Finish a workout in Hevy and Check, Please! serves it back as a restaurant bill. Every exercise is a dish. Every set is on the tab. The chef has notes.</p>
    <ul class="steps">
      <li>Your real sets, reps and weights, priced in kilos (or pounds).</li>
      <li>New personal bests get the <b>Chef's Special</b> stamp.</li>
      <li>Skipped legs? The legs leave a one-star review.</li>
      <li>A loyalty card: every 10th visit earns a free rest day.</li>
      <li>Download the bill as an image to share wherever you like.</li>
    </ul>
    <div class="actions">
      ${signedIn
        ? `<a class="btn" href="/bills">See your bills</a>`
        : `<a class="btn" data-connect href="/connect">Connect with Hevy</a>`}
    </div>
    <p class="muted">Works with a free or Pro Hevy account. We only read your workouts and exercises. We never change anything in Hevy. You can disconnect at any time, and your bills are deleted when you do.</p>
  </div>
  <div class="receipt" aria-label="A sample bill">${sampleSvg}</div>
</section>
${TZ_SCRIPT}`, { signedIn });
}

export interface WorkoutRow { workout: HevyWorkout; billed: boolean; tableNumber: number | null }

function shortDate(iso: string | undefined | null, timeZone: string): string {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

export function dashboardPage(opts: {
  username: string | null; bills: BillRecord[]; rows: WorkoutRow[]; timeZone: string; unit: "kg" | "lbs";
  notice?: string; page: number; pageCount: number;
}): string {
  const { bills, rows, timeZone } = opts;
  const billCards = bills.length
    ? `<div class="grid">${bills.map((b) => `
      <a class="card" href="/bills/${encodeURIComponent(b.workoutId)}">
        <div class="name">${esc(b.bill.restaurant.name)}</div>
        <div class="meta">${esc(b.bill.title)} · ${esc(shortDate(b.workoutStart, timeZone))}</div>
        <div class="total">${esc(b.bill.volumeLabel)}</div>
        ${b.bill.totals.records > 0 ? `<div class="meta" style="color:#ff9b8f">★ Chef's Special</div>` : ""}
      </a>`).join("")}</div>`
    : `<p class="muted">No bills yet. Pick a workout below, or log one in Hevy and the bill arrives on its own.</p>`;

  const list = rows.length
    ? `<table class="list">${rows.map((r) => `
      <tr>
        <td><b>${esc(r.workout.title ?? "Workout")}</b></td>
        <td class="when">${esc(shortDate(r.workout.start_time, timeZone))}</td>
        <td style="text-align:right">${r.billed
          ? `<a class="btn small secondary" href="/bills/${encodeURIComponent(r.workout.id ?? "")}">View bill</a>`
          : `<form class="inline" method="post" action="/bills/${encodeURIComponent(r.workout.id ?? "")}">
               <input type="hidden" name="table" value="${r.tableNumber ?? ""}">
               <button class="btn small" type="submit">Get the bill</button></form>`}</td>
      </tr>`).join("")}</table>
      <div class="actions">
        ${opts.page > 1 ? `<a class="btn small secondary" href="/bills?page=${opts.page - 1}">Newer</a>` : ""}
        ${opts.page < opts.pageCount ? `<a class="btn small secondary" href="/bills?page=${opts.page + 1}">Older</a>` : ""}
      </div>`
    : `<p class="muted">No workouts found in your Hevy account yet.</p>`;

  return layout("Your bills · Check, Please!", `
<h1 style="margin-top:28px">Your table${opts.username ? `, ${esc(opts.username)}` : ""}</h1>
${opts.notice ? `<div class="notice">${esc(opts.notice)}</div>` : ""}
<p class="muted">New workouts you save in Hevy are billed by themselves within a minute.</p>
<h2>Recent bills</h2>
${billCards}
<h2>Your Hevy workouts</h2>
${list}
<h2>Settings</h2>
<form method="post" action="/settings" class="actions" style="align-items:center">
  <label class="unit"><input type="radio" name="unit" value="kg" ${opts.unit === "kg" ? "checked" : ""}> kg</label>
  <label class="unit"><input type="radio" name="unit" value="lbs" ${opts.unit === "lbs" ? "checked" : ""}> lbs</label>
  <input type="hidden" name="tz" id="tz" value="${esc(timeZone)}">
  <span class="muted">Time zone: <span id="tzlabel">${esc(timeZone)}</span></span>
  <button class="btn small secondary" type="submit">Save</button>
</form>
<form method="post" action="/disconnect" onsubmit="return confirm('Disconnect and delete all your bills?')">
  <button class="btn small danger" type="submit">Disconnect and delete my data</button>
</form>
<p class="muted">You can also remove Check, Please! in Hevy under Settings, then Apps and AI plugins.</p>
<script>
(function () {
  var tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (tz) { document.getElementById("tz").value = tz; document.getElementById("tzlabel").textContent = tz; }
})();
</script>`, { signedIn: true });
}

export function billPage(record: BillRecord, svg: string): string {
  const b: Bill = record.bill;
  const id = encodeURIComponent(record.workoutId);
  const fileDate = (record.workoutStart ?? "").slice(0, 10) || "workout";
  return layout(`${b.restaurant.name} · Check, Please!`, `
<div class="hero bill-layout">
  <div class="receipt">${svg}</div>
  <div>
    <h2 style="margin-top:0">${esc(b.title)}</h2>
    <p class="muted">${b.items.length} dishes, ${b.totals.sets} working sets, ${esc(b.volumeLabel)} on the tab.</p>
    <div class="actions">
      <a class="btn" href="/bills/${id}.png" download="check-please-${esc(fileDate)}.png">Download image</a>
      <form class="inline" method="post" action="/bills/${id}?redo=1"><button class="btn secondary" type="submit">Reprint</button></form>
      <a class="btn secondary" href="/bills">All bills</a>
    </div>
    <p class="muted">The image is yours to share. Nothing is posted anywhere unless you post it.</p>
    <p class="muted">Edited the workout in Hevy? Press Reprint to bill it again.</p>
  </div>
</div>`, { signedIn: true });
}

export function privacyPage(baseUrl: string): string {
  return layout("Privacy · Check, Please!", `
<h1 style="margin-top:28px">Privacy</h1>
<p>Check, Please! turns your Hevy workouts into restaurant bills. This page says what it reads, keeps and shares.</p>
<h2>What we read from Hevy</h2>
<ul class="steps">
  <li>Your workouts and exercise history (scope <code>read-workout</code>), to list the dishes and spot new personal bests.</li>
  <li>Exercise details (scope <code>read-exercise</code>), to know which muscle each dish is for.</li>
  <li>Your profile (scope <code>read-profile</code>), only for your username and kg or lbs setting.</li>
</ul>
<p>We never write to your Hevy account, and we can't see your email, password or payment details.</p>
<h2>What we keep</h2>
<ul class="steps">
  <li>Your Hevy user id, username, time zone, unit setting and access tokens. Tokens are encrypted at rest.</li>
  <li>The bills we print, which include exercise names, sets, reps and weights from those workouts.</li>
</ul>
<p>We keep these only while you are connected. When you press <b>Disconnect and delete my data</b>, your account record and bills are deleted at once. If you remove the app in Hevy instead, we find out within 24 hours and delete them then. Database backups held by our host are purged on its normal backup cycle.</p>
<h2>Who sees it</h2>
<p>Only you. Bills are visible only when you are signed in. There are no public links, leaderboards, ads or trackers, and no AI service receives your data. We never sell data, never combine it with other users' data, and never use it to train AI models.</p>
<p>The app is hosted on Railway (servers and database). It is not made or endorsed by Hevy.</p>
<h2>Legal basis</h2>
<p>We process your data to provide the service you ask for when you connect your account. Workout data can say something about your health, so we ask for your explicit consent on the connect screen and you can withdraw it at any time by disconnecting.</p>
<h2>Contact</h2>
<p>Questions or deletion requests: see the contact details at <a href="${esc(baseUrl)}">${esc(baseUrl)}</a> or in the project's code repository.</p>
`);
}

export function consentPage(tz: string): string {
  return layout("Connect · Check, Please!", `
<h1 style="margin-top:28px">Before you connect</h1>
<p>Check, Please! will read your Hevy workouts, exercise history, exercise details and profile, so it can print a bill for each workout.</p>
<ul class="steps">
  <li>Workout data can say something about your health. We use it only to print your bills.</li>
  <li>Only you can see your bills. Nothing is posted or shared, and no AI service gets your data.</li>
  <li>Disconnect at any time and your data is deleted. Details are on the <a href="/privacy">privacy page</a>.</li>
</ul>
<form method="post" action="/connect">
  <input type="hidden" name="tz" value="${esc(tz)}">
  <p><label><input type="checkbox" name="consent" value="yes" required> I agree that Check, Please! may use my workout data to print my bills.</label></p>
  <button class="btn" type="submit">Continue to Hevy</button>
</form>`);
}

export function errorPage(message: string): string {
  return layout("Something went wrong · Check, Please!", `
<h1 style="margin-top:28px">The kitchen dropped a plate</h1>
<div class="notice error">${esc(message)}</div>
<p><a href="/">Back to the front of house</a></p>`);
}
