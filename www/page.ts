export default /* html */ `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>weatherstar — turn your Raspberry Pi into a weather channel</title>
<meta name="description" content="One command turns a headless Raspberry Pi into a WeatherStar 4000+ kiosk. The forecast shows full screen on your TV from boot.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Alfa+Slab+One&family=Barlow+Condensed:wght@500;600;700&display=swap" rel="stylesheet">
<style>
:root {
  --ground: #121a3d;
  --ground-deep: #0a1028;
  --ink: #fdf4e3;
  --ink-dim: rgba(253, 244, 227, .76);
  --line: rgba(253, 244, 227, .18);
  --accent: #ffcf33;
  --hot: #c8102e;
  --hot-deep: #7a0a1c;
  --paper: #f6ecd8;
  --paper-ink: #1c1a2e;
  --display: "Alfa Slab One", Rockwell, "Roboto Slab", Impact, "Arial Black", sans-serif;
  --label: "Barlow Condensed", "Arial Narrow", "Helvetica Neue", Arial, sans-serif;
  --body: system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  --mono: ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace;
  --s1: 8px;
  --s2: 16px;
  --s3: 24px;
  --s4: 32px;
  --s5: 48px;
  --s6: 64px;
  --star16: polygon(50.00% 0.00%, 57.80% 10.77%, 69.13% 3.81%, 72.22% 16.74%, 85.36% 14.64%, 83.26% 27.78%, 96.19% 30.87%, 89.23% 42.20%, 100.00% 50.00%, 89.23% 57.80%, 96.19% 69.13%, 83.26% 72.22%, 85.36% 85.36%, 72.22% 83.26%, 69.13% 96.19%, 57.80% 89.23%, 50.00% 100.00%, 42.20% 89.23%, 30.87% 96.19%, 27.78% 83.26%, 14.64% 85.36%, 16.74% 72.22%, 3.81% 69.13%, 10.77% 57.80%, 0.00% 50.00%, 10.77% 42.20%, 3.81% 30.87%, 16.74% 27.78%, 14.64% 14.64%, 27.78% 16.74%, 30.87% 3.81%, 42.20% 10.77%);
  --star8: polygon(50.00% 0.00%, 63.78% 16.74%, 85.36% 14.64%, 83.26% 36.22%, 100.00% 50.00%, 83.26% 63.78%, 85.36% 85.36%, 63.78% 83.26%, 50.00% 100.00%, 36.22% 83.26%, 14.64% 85.36%, 16.74% 63.78%, 0.00% 50.00%, 16.74% 36.22%, 14.64% 14.64%, 36.22% 16.74%);
  --ground-bg:
    radial-gradient(ellipse 80% 50% at 50% -10%, rgba(86, 112, 214, .55), transparent) no-repeat,
    radial-gradient(ellipse 90% 40% at 50% 110%, rgba(0, 0, 0, .55), transparent) no-repeat,
    radial-gradient(circle, rgba(253, 244, 227, .07) 1px, transparent 1.4px) repeat;
}

* { box-sizing: border-box; }

html { -webkit-text-size-adjust: 100%; }

body {
  margin: 0;
  min-height: 100vh;
  min-height: 100svh;
  display: flex;
  flex-direction: column;
  color: var(--ink);
  font: 1rem/1.5 var(--body);
  background: var(--ground);
  background-image: var(--ground-bg);
  background-size: auto, auto, 6px 6px;
  background-attachment: fixed, fixed, fixed;
}

a { color: var(--accent); }

:focus-visible {
  outline: 3px solid var(--accent);
  outline-offset: 3px;
}

/* ---------- top bar ---------- */

.topbar {
  display: flex;
  align-items: center;
  gap: var(--s3);
  padding: var(--s3) var(--s3) 0;
}

.wordmark {
  font-family: var(--display);
  font-size: 1.5rem;
  line-height: 1;
  color: var(--ink);
}

.onair {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-family: var(--label);
  font-weight: 600;
  font-size: .8125rem;
  letter-spacing: .16em;
  text-transform: uppercase;
  color: var(--ink-dim);
}

.onair i {
  flex: none;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--hot);
  box-shadow: 0 0 0 3px rgba(200, 16, 46, .35);
  animation: blink 1.6s ease-in-out infinite;
}

.onair__extra { display: none; }

/* ---------- stage ---------- */

.stage {
  flex: 1;
  display: flex;
  flex-direction: column;
  padding: 0 var(--s3) var(--s5);
}

.hero { order: 0; }
.order { order: 1; margin-top: var(--s4); }
.offer { order: 2; margin-top: var(--s4); }
.butwait { order: 3; }
.fineprint { order: 4; }

.kicker {
  display: flex;
  align-items: center;
  gap: var(--s2);
  margin: 0 0 var(--s2);
  font-family: var(--label);
  font-weight: 700;
  font-size: .9375rem;
  letter-spacing: .18em;
  text-transform: uppercase;
  color: var(--accent);
}

.kicker::after {
  content: "";
  flex: 1;
  height: 1px;
  background: var(--line);
}

/* ---------- hero ---------- */

.hero {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-areas:
    "title badge"
    "lede lede";
  gap: var(--s2) 12px;
  padding: var(--s3) 0;
}

.hero__title { grid-area: title; }
.hero__lede { grid-area: lede; }
.hero__badge { grid-area: badge; align-self: start; justify-self: end; }

.tag {
  display: inline-block;
  padding: 6px 12px;
  border-radius: 3px;
  background: var(--hot);
  color: var(--ink);
  font-family: var(--label);
  font-weight: 700;
  font-size: .8125rem;
  letter-spacing: .16em;
  text-transform: uppercase;
  transform: rotate(-2deg);
  box-shadow: 2px 2px 0 var(--ground-deep);
}

.hero h1 {
  margin: var(--s2) 0 0;
  font-family: var(--display);
  font-weight: 400;
  font-size: clamp(1.75rem, 1rem + 3.6vw, 3.25rem);
  line-height: 1.02;
  text-wrap: balance;
  color: var(--accent);
}

@supports ((-webkit-background-clip: text) or (background-clip: text)) {
  .hero h1 {
    background: linear-gradient(180deg, #fff0a8 0%, var(--accent) 48%, #f2a51d 100%);
    -webkit-background-clip: text;
    background-clip: text;
    -webkit-text-fill-color: transparent;
    filter: drop-shadow(0.05em 0.05em 0 var(--ground-deep));
  }
}

.lede {
  margin: 0;
  max-width: 36em;
  font-size: 1.0625rem;
  line-height: 1.5;
  color: var(--ink-dim);
}

.lede strong { color: var(--ink); font-weight: 600; }

/* ---------- starburst badge ---------- */

.burst {
  position: relative;
  width: 134px;
  height: 134px;
  display: grid;
  place-items: center;
  overflow: hidden;
}

.burst__rays {
  position: absolute;
  inset: 0;
  background: repeating-conic-gradient(from -90deg, rgba(255, 207, 51, .22) 0 7.5deg, transparent 7.5deg 15deg);
  -webkit-mask-image: radial-gradient(closest-side, #000 25%, transparent);
  mask-image: radial-gradient(closest-side, #000 25%, transparent);
  animation: spin 48s linear infinite;
}

.burst__wrap {
  position: relative;
  width: 118px;
  height: 118px;
  animation: wobble 3.2s ease-in-out infinite;
}

.burst__shadow,
.burst__rim,
.burst__star {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  text-align: center;
  clip-path: var(--star16);
}

.burst__shadow { background: var(--ground-deep); transform: translateY(6px) rotate(-8deg); }
.burst__rim { background: var(--hot); transform: scale(1.045) rotate(-8deg); }
.burst__star { background: var(--accent); transform: rotate(-8deg); }

.burst__price {
  display: block;
  font-family: var(--display);
  font-size: 2.25rem;
  line-height: 1;
  color: var(--ground);
}

.burst__plus {
  display: block;
  margin-top: 2px;
  font-family: var(--label);
  font-weight: 700;
  font-size: .6875rem;
  letter-spacing: .16em;
  text-transform: uppercase;
  color: var(--ground);
}

/* ---------- offer bullets ---------- */

.gets {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: var(--s2);
}

.get {
  padding: var(--s3);
  border: 2px solid var(--line);
  border-radius: 12px;
  background: rgba(253, 244, 227, .04);
}

.get__num {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  margin-bottom: var(--s2);
  clip-path: var(--star8);
  background: var(--accent);
  color: var(--ground);
  font-family: var(--display);
  font-size: .9375rem;
}

.get h3 {
  margin: 0 0 4px;
  font-family: var(--label);
  font-weight: 700;
  font-size: 1.375rem;
  letter-spacing: .04em;
  text-transform: uppercase;
  line-height: 1.1;
  color: var(--ink);
}

.get p {
  margin: 0;
  font-size: .95rem;
  line-height: 1.45;
  color: var(--ink-dim);
}

/* ---------- coupon ---------- */

.coupon {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  color: var(--paper-ink);
  background-color: var(--paper);
  background-image: radial-gradient(circle, rgba(28, 26, 46, .07) 1px, transparent 1.3px);
  background-size: 4px 4px;
  border-radius: 12px;
  box-shadow: 8px 8px 0 var(--ground-deep);
}

.coupon__code {
  min-width: 0;
  padding: 20px;
}

.coupon__label {
  display: block;
  font-family: var(--label);
  font-weight: 700;
  font-size: .75rem;
  letter-spacing: .2em;
  text-transform: uppercase;
  color: var(--hot);
}

.coupon code {
  display: block;
  margin-top: 8px;
  font-family: var(--mono);
  font-size: .875rem;
  line-height: 1.45;
  color: var(--paper-ink);
  overflow-wrap: break-word;
  user-select: all;
  -webkit-user-select: all;
  cursor: text;
}

.coupon code:focus-visible {
  outline: none;
  background: rgba(200, 16, 46, .12);
  box-shadow: 0 0 0 3px var(--hot);
}

.coupon__action {
  display: grid;
  gap: var(--s1);
  padding: 0 var(--s2) var(--s2);
}

.coupon__cut {
  height: 0;
  margin: 0 calc(var(--s2) * -1) var(--s1);
  border-top: 2px dashed rgba(28, 26, 46, .35);
}

/* Punched-out notches, painted with the page ground. */
.coupon__cut::before,
.coupon__cut::after {
  content: "";
  position: absolute;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--ground);
  background-image: var(--ground-bg);
  background-size: auto, auto, 6px 6px;
  background-attachment: fixed, fixed, fixed;
}

.coupon__cut::before { left: -12px; top: -12px; }
.coupon__cut::after { right: -12px; top: -12px; }

.coupon__btn {
  min-height: 52px;
  padding: 12px var(--s3);
  border: 0;
  border-radius: 10px;
  background: var(--hot);
  color: var(--ink);
  font-family: var(--label);
  font-weight: 700;
  font-size: 1.375rem;
  letter-spacing: .14em;
  text-transform: uppercase;
  cursor: pointer;
  box-shadow: 0 6px 0 var(--hot-deep);
  transition: transform .12s ease, box-shadow .12s ease, background-color .12s ease;
}

.coupon__btn:hover {
  transform: translateY(-2px);
  box-shadow: 0 8px 0 var(--hot-deep);
}

.coupon__btn:active {
  transform: translateY(6px);
  box-shadow: 0 0 0 var(--hot-deep);
}

.coupon__btn:focus-visible {
  outline: 3px solid var(--ground);
  outline-offset: 3px;
}

.coupon__btn.is-done {
  background: var(--ground);
  box-shadow: 0 6px 0 var(--ground-deep);
}

.coupon__btn.is-done span {
  display: block;
  color: var(--accent);
  animation: pop .25s ease-out;
}

/* ---------- but wait ---------- */

.butwait {
  margin: var(--s4) 0 0;
  padding: var(--s2) var(--s3);
  border-left: 4px solid var(--accent);
  background: rgba(253, 244, 227, .05);
  font-size: 1.0625rem;
  line-height: 1.5;
  color: var(--ink);
}

.butwait__lead {
  display: block;
  font-family: var(--display);
  font-size: 1.25rem;
  line-height: 1.2;
  color: var(--accent);
}

/* ---------- fine print ---------- */

.fineprint {
  margin-top: var(--s4);
  padding-top: var(--s3);
  border-top: 1px solid var(--line);
  font-family: var(--label);
  color: var(--ink-dim);
}

.fineprint p { margin: 0; }

.fineprint__req {
  font-weight: 600;
  font-size: 1rem;
  letter-spacing: .06em;
  text-transform: uppercase;
  color: var(--ink);
}

.fineprint__links {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s1) var(--s3);
  margin-top: var(--s2);
  font-weight: 600;
  font-size: 1rem;
  letter-spacing: .06em;
  text-transform: uppercase;
}

.fineprint__links a {
  color: var(--ink);
  text-decoration: underline;
  text-decoration-color: var(--accent);
  text-decoration-thickness: 2px;
  text-underline-offset: 4px;
}

.fineprint__links a:hover { color: var(--accent); }

.fineprint p.fineprint__legal {
  margin-top: var(--s2);
  font-size: .8125rem;
  line-height: 1.5;
  letter-spacing: .06em;
  text-transform: uppercase;
}

/* ---------- ticker ---------- */

.ticker {
  position: sticky;
  bottom: 0;
  overflow: hidden;
  background: var(--accent);
  color: var(--ground);
  border-top: 3px solid var(--ground-deep);
  font-family: var(--label);
  font-weight: 700;
  font-size: .9375rem;
  letter-spacing: .14em;
  text-transform: uppercase;
}

.ticker__track {
  display: flex;
  width: max-content;
  animation: ticker 32s linear infinite;
}

.ticker__track span {
  display: block;
  padding: 10px 0;
  white-space: nowrap;
}

/* ---------- motion ---------- */

@keyframes spin { to { transform: rotate(1turn); } }
@keyframes blink { 0%, 100% { opacity: 1; } 50% { opacity: .3; } }
@keyframes wobble {
  0%, 100% { transform: rotate(-2deg) scale(1); }
  50% { transform: rotate(2deg) scale(1.03); }
}
@keyframes ticker { to { transform: translateX(-50%); } }
@keyframes pop { from { transform: scale(.9); } to { transform: scale(1); } }

@media (prefers-reduced-motion: reduce) {
  .onair i,
  .burst__rays,
  .burst__wrap,
  .ticker__track,
  .coupon__btn.is-done span { animation: none; }
  .coupon__btn { transition: none; }
}

/* ---------- wide layout ---------- */

@media (min-width: 800px) {
  .topbar,
  .stage {
    width: 100%;
    max-width: 1120px;
    margin: 0 auto;
  }

  .topbar { padding: var(--s3) var(--s4) 0; }
  .stage { padding: 0 var(--s4) var(--s6); }
  .onair__extra { display: inline; }
  .kicker { margin-bottom: 12px; }
  .offer { order: 1; margin-top: var(--s3); }
  .order { order: 2; margin-top: var(--s3); }

  .hero {
    grid-template-columns: minmax(0, 1fr) 300px;
    grid-template-areas:
      "title badge"
      "lede badge";
    gap: var(--s2) var(--s4);
    align-items: center;
    padding: var(--s3) 0;
  }

  .hero__badge { align-self: center; justify-self: end; margin: -28px 0; }
  .lede { font-size: 1.125rem; }

  .burst { width: 300px; height: 300px; }
  .burst__wrap { width: 236px; height: 236px; }
  .burst__price { font-size: 4.75rem; }
  .burst__plus { font-size: .875rem; }

  .gets { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .get { padding: 18px 20px; }
  .get__num { margin-bottom: 12px; }

  .coupon { grid-template-columns: minmax(0, 1fr) 260px; }
  .coupon__code { padding: 18px 24px; }
  .coupon code { font-size: 1.125rem; }

  .coupon__action {
    position: relative;
    align-content: center;
    padding: 14px 16px;
  }

  .coupon__cut {
    position: absolute;
    left: 0;
    top: 14px;
    bottom: 14px;
    height: auto;
    margin: 0;
    border-top: 0;
    border-left: 2px dashed rgba(28, 26, 46, .35);
  }

  .coupon__cut::before { left: -12px; top: -25px; }
  .coupon__cut::after { left: -12px; right: auto; top: auto; bottom: -25px; }
}
</style>
</head>
<body>

<header class="topbar">
  <span class="wordmark">weatherstar</span>
  <span class="onair"><i aria-hidden="true"></i>Live<span class="onair__extra"> · late-night edition</span></span>
</header>

<main class="stage">

  <section class="hero">
    <div class="hero__title">
      <span class="tag">As seen on your TV</span>
      <h1>Turn your Raspberry Pi into a weather channel!</h1>
    </div>
    <p class="lede hero__lede">
      <strong>weatherstar</strong> turns a headless Raspberry Pi into a WeatherStar&nbsp;4000+ kiosk.
      The forecast shows full screen on your TV from boot.
    </p>
    <div class="hero__badge">
      <div class="burst">
        <div class="burst__rays" aria-hidden="true"></div>
        <div class="burst__wrap" role="img" aria-label="Price: zero dollars, plus a Raspberry Pi">
          <div class="burst__shadow" aria-hidden="true"></div>
          <div class="burst__rim" aria-hidden="true"></div>
          <div class="burst__star" aria-hidden="true">
            <span class="burst__price">$0</span>
            <span class="burst__plus">plus a Pi</span>
          </div>
        </div>
      </div>
    </div>
  </section>

  <section class="order">
    <h2 class="kicker">Here's how to order</h2>
    <div class="coupon">
      <div class="coupon__code">
        <span class="coupon__label" id="cmd-label">Redeem code</span>
        <code id="cmd" tabindex="0" aria-labelledby="cmd-label">curl -fsSL https://weatherstar.ryanwarner.xyz | sh</code>
      </div>
      <div class="coupon__action">
        <div class="coupon__cut" aria-hidden="true"></div>
        <button class="coupon__btn" id="copy" type="button"><span aria-live="polite">Copy now!</span></button>
      </div>
    </div>
  </section>

  <section class="offer">
    <h2 class="kicker">Yes! You get all this</h2>
    <ol class="gets">
      <li class="get">
        <span class="get__num" aria-hidden="true">1</span>
        <h3>The forecast, on your TV</h3>
        <p>Full screen from boot. No desktop, no login, nothing to click.</p>
      </li>
      <li class="get">
        <span class="get__num" aria-hidden="true">2</span>
        <h3>It comes back</h3>
        <p>After a crash or a power loss, the kiosk restarts itself.</p>
      </li>
      <li class="get">
        <span class="get__num" aria-hidden="true">3</span>
        <h3>One command</h3>
        <p>One line, a few prompts, and the installer builds everything.</p>
      </li>
    </ol>
  </section>

  <p class="butwait">
    <span class="butwait__lead">But wait, there's less!</span>
    No app. No account. No subscription. No remote to lose.
  </p>

  <footer class="fineprint">
    <p class="fineprint__req">Requires Debian 12 or Raspberry Pi OS, 64-bit.</p>
    <nav class="fineprint__links" aria-label="Links">
      <a href="https://github.com/ryan-warner/weatherstar">Source and docs</a>
      <a href="https://github.com/netbymatt/ws4kp">Powered by ws4kp</a>
    </nav>
    <p class="fineprint__legal">
      Not sold in stores; it is a URL. WeatherStar 4000+ is a fan homage by netbymatt
      and is not affiliated with any TV network.
    </p>
  </footer>

</main>

<div class="ticker" aria-hidden="true">
  <div class="ticker__track">
    <span>Weather, all night, on your TV&nbsp;&nbsp;★&nbsp;&nbsp;$0 plus a Pi&nbsp;&nbsp;★&nbsp;&nbsp;One command&nbsp;&nbsp;★&nbsp;&nbsp;Operators are not standing by&nbsp;&nbsp;★&nbsp;&nbsp;Not sold in stores&nbsp;&nbsp;★&nbsp;&nbsp;</span>
    <span>Weather, all night, on your TV&nbsp;&nbsp;★&nbsp;&nbsp;$0 plus a Pi&nbsp;&nbsp;★&nbsp;&nbsp;One command&nbsp;&nbsp;★&nbsp;&nbsp;Operators are not standing by&nbsp;&nbsp;★&nbsp;&nbsp;Not sold in stores&nbsp;&nbsp;★&nbsp;&nbsp;</span>
  </div>
</div>

<script>
(function () {
  var code = document.getElementById("cmd");
  var btn = document.getElementById("copy");
  var label = btn.querySelector("span");
  var resetTimer;

  function done() {
    label.textContent = "Copied!";
    btn.classList.add("is-done");
    clearTimeout(resetTimer);
    resetTimer = setTimeout(function () {
      label.textContent = "Copy now!";
      btn.classList.remove("is-done");
    }, 2000);
  }

  function selectCode() {
    var range = document.createRange();
    range.selectNodeContents(code);
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function legacyCopy() {
    selectCode();
    try {
      return document.execCommand("copy");
    } catch (e) {
      return false;
    }
  }

  function copy() {
    var text = code.textContent.trim();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () {
        legacyCopy() ? done() : selectCode();
      });
      return;
    }
    legacyCopy() ? done() : selectCode();
  }

  btn.addEventListener("click", copy);
  code.addEventListener("click", selectCode);
  code.addEventListener("keydown", function (e) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      copy();
    }
  });
})();
</script>

</body>
</html>
`;
