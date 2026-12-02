// Gecko Pit Radar, browser version. Same six checks as radar.py.
// Uses the free keyless GeckoTerminal API, so no API key is stored on this site.
const BASE = "https://api.geckoterminal.com/api/v2/networks/solana";
const DELAY_MS = 1500;   // pause between token lookups to respect rate limits
const CACHE_MS = 60000;  // the data refreshes about once a minute anyway
const cache = new Map();
const $ = s => document.querySelector(s);
const out = $("#out");
const num = (x, d = null) => { const n = parseFloat(x); return Number.isFinite(n) ? n : d; };
const usd = x => "$" + Math.round(x).toLocaleString("en-US");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const C = (name, status, points, detail) => ({ name, status, points, detail });
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;

async function getJSON(path) {
  const hit = cache.get(path);
  if (hit && Date.now() - hit.t < CACHE_MS) return hit.v;
  let res;
  try { res = await fetch(BASE + path); }
  catch (e) { throw new Error("Your browser could not reach the data source. It may be blocking cross-site requests, or you are offline. Try the sample scan to see how results look."); }
  if (res.status === 429) throw new Error("The free data source is limiting this connection. Wait a minute, then try again.");
  if (res.status === 404) throw new Error("Nothing found for that token address on Solana.");
  if (!res.ok) throw new Error("The data source returned an error (" + res.status + ").");
  const v = await res.json();
  cache.set(path, { t: Date.now(), v });
  return v;
}

// ---------- the six checks ----------
function checkLiquidity(p) {
  const N = "Liquidity", l = num(p.reserve_in_usd);
  if (l === null) return C(N, "UNKNOWN", 8, "No liquidity data returned");
  if (l <= 0) return C(N, "FAIL", 25, "Reported liquidity is zero or negative");
  if (l < 5000) return C(N, "FAIL", 25, "Only " + usd(l) + " in the pool, easy to drain");
  if (l < 25000) return C(N, "WARN", 15, usd(l) + " in the pool, thin");
  if (l < 100000) return C(N, "WARN", 5, usd(l) + " in the pool, moderate");
  return C(N, "PASS", 0, usd(l) + " in the pool");
}
function checkHolders(i) {
  const N = "Holder concentration";
  if (!i) return C(N, "UNKNOWN", 8, "Token info unavailable");
  const h = i.holders || {}, t = num((h.distribution_percentage || {}).top_10);
  if (t === null) return C(N, "UNKNOWN", 8, "No holder data yet (common for brand-new tokens)");
  const d = "Top 10 wallets hold " + t.toFixed(1) + "%" + (Number.isInteger(h.count) ? ", " + h.count.toLocaleString("en-US") + " holders" : "") + " (may include the pool itself)";
  return t > 80 ? C(N, "FAIL", 25, d) : t > 60 ? C(N, "WARN", 15, d) : t > 40 ? C(N, "WARN", 6, d) : C(N, "PASS", 0, d);
}
function checkAuth(i) {
  const N = "Mint and freeze authority";
  if (!i) return C(N, "UNKNOWN", 5, "Token info unavailable");
  const st = v => { v = String(v ?? "unknown").trim().toLowerCase(); return v === "no" ? "off" : ["unknown", "", "none", "null"].includes(v) ? "unknown" : "on"; };
  const m = st(i.mint_authority), f = st(i.freeze_authority);
  let pts = 0; const n = [];
  if (m === "on") { pts += 15; n.push("creator can mint more tokens"); } else if (m === "unknown") pts += 3;
  if (f === "on") { pts += 10; n.push("creator can freeze wallets"); } else if (f === "unknown") pts += 2;
  if (n.length) return C(N, "FAIL", pts, cap(n.join("; ")));
  if (m === "unknown" && f === "unknown") return C(N, "UNKNOWN", pts, "Authority status not reported");
  return C(N, "PASS", pts, "Creator has given up mint and freeze powers");
}
function checkAge(p, now = Date.now()) {
  const N = "Pool age", t = Date.parse(p.pool_created_at);
  if (Number.isNaN(t)) return C(N, "UNKNOWN", 3, "Creation time not reported");
  const h = Math.max(0, (now - t) / 36e5);
  const lab = h < 48 ? h.toFixed(1) + " hours old" : (h / 24).toFixed(1) + " days old";
  return h < 1 ? C(N, "FAIL", 10, "Only " + lab) : h < 6 ? C(N, "WARN", 6, lab) : h < 24 ? C(N, "WARN", 3, lab) : C(N, "PASS", 0, lab);
}
function checkSocials(i) {
  const N = "Token info and socials";
  if (!i) return C(N, "UNKNOWN", 5, "Token info unavailable");
  const links = (i.websites || []).filter(Boolean).length + ["twitter_handle", "telegram_handle", "discord_url"].filter(k => i[k]).length;
  return links === 0 ? C(N, "FAIL", 10, "No website or social links listed") : links === 1 ? C(N, "WARN", 5, "Only one link listed") : C(N, "PASS", 0, links + " links listed");
}
function checkTrading(p) {
  const N = "Trading pattern", tx = (p.transactions || {}).h24 || {};
  const buys = tx.buys, sells = tx.sells, buyers = tx.buyers;
  if (buys == null && sells == null) return C(N, "UNKNOWN", 3, "No trade data");
  const vol = num((p.volume_usd || {}).h24, 0), liq = num(p.reserve_in_usd, 0), pc = p.price_change_percentage || {};
  const h1 = num(pc.h1), h6 = num(pc.h6);
  let pts = 0; const n = [];
  if ((buys || 0) >= 20 && (sells || 0) === 0) { pts += 15; n.push("many buys but zero sells (possible honeypot)"); }
  if (liq > 0 && vol / liq > 50) { pts += 10; n.push("24h volume is over 50x liquidity (possible wash trading)"); }
  if ((h1 !== null && h1 <= -50) || (h6 !== null && h6 <= -60)) { pts += 10; n.push("price already collapsing"); }
  if (buyers != null && buyers < 10 && vol > 10000) { pts += 5; n.push("high volume from very few wallets"); }
  const s = cap(n.join("; "));
  return pts >= 15 ? C(N, "FAIL", pts, s) : pts > 0 ? C(N, "WARN", pts, s) : C(N, "PASS", 0, buys + " buys and " + sells + " sells in 24h, no red flags");
}
function scorePool(p, i, now) {
  const checks = [checkLiquidity(p), checkHolders(i), checkAuth(i), checkAge(p, now), checkSocials(i), checkTrading(p)];
  const score = Math.min(100, checks.reduce((a, c) => a + c.points, 0));
  return { pool: p.name, score, level: score < 35 ? "LOW" : score < 65 ? "MEDIUM" : "HIGH", checks };
}

// ---------- data ----------
const baseToken = item => { const id = (((item.relationships || {}).base_token || {}).data || {}).id || ""; return id.includes("_") ? id.split("_").slice(1).join("_") : null; };
async function fetchInfo(addr) {
  try { return (await getJSON("/tokens/" + addr + "/info")).data.attributes; } catch (e) { return null; }
}
async function scanNew(limit) {
  const items = (await getJSON("/new_pools")).data.slice(0, limit), res = [];
  for (let k = 0; k < items.length; k++) {
    out.replaceChildren(el("div", "msg", "Scanning pool " + (k + 1) + " of " + items.length + "…"));
    const a = baseToken(items[k]), info = a ? await fetchInfo(a) : null;
    const r = scorePool(items[k].attributes, info); r.token = a; res.push(r);
    if (k < items.length - 1) await sleep(DELAY_MS);
  }
  return res;
}
async function scanToken(addr) {
  const pools = (await getJSON("/tokens/" + addr + "/pools")).data;
  if (!pools.length) throw new Error("No pools found for that token.");
  const best = pools.reduce((a, b) => num(b.attributes.reserve_in_usd, 0) > num(a.attributes.reserve_in_usd, 0) ? b : a);
  const r = scorePool(best.attributes, await fetchInfo(addr)); r.token = addr; return [r];
}
function sampleScan() {
  const now = Date.now(), ago = h => new Date(now - h * 36e5).toISOString();
  const rug = scorePool({ name: "SAMPLE-A / SOL", pool_created_at: ago(0.5), reserve_in_usd: "1200", price_change_percentage: { h1: "-60", h6: "-60" }, transactions: { h24: { buys: 80, sells: 0, buyers: 6 } }, volume_usd: { h24: "90000" } },
    { websites: [], holders: { count: 40, distribution_percentage: { top_10: "92.0" } }, mint_authority: "yes", freeze_authority: "yes" }, now);
  const ok = scorePool({ name: "SAMPLE-B / SOL", pool_created_at: ago(288), reserve_in_usd: "850000", price_change_percentage: { h1: "1.2", h6: "3.0" }, transactions: { h24: { buys: 900, sells: 850, buyers: 400 } }, volume_usd: { h24: "300000" } },
    { websites: ["https://example.com"], twitter_handle: "example", telegram_handle: "example", holders: { count: 12000, distribution_percentage: { top_10: "22.0" } }, mint_authority: "no", freeze_authority: "no" }, now);
  return [rug, ok];
}

// ---------- display (textContent only: token names come from outside) ----------
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function gauge(score, level) {
  const color = level === "HIGH" ? "#FF5A4E" : level === "LOW" ? "#B6F23C" : "#E8EFE9";
  const w = document.createElement("div");
  w.innerHTML = '<svg viewBox="0 0 200 120" width="170" role="img"><path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="#2A3A31" stroke-width="16" stroke-linecap="round" pathLength="100"/><path class="arc" d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="' + color + '" stroke-width="16" stroke-linecap="round" pathLength="100"/><text class="t" x="100" y="96" text-anchor="middle" font-family="Space Grotesk,sans-serif" font-weight="700" font-size="48" fill="#E8EFE9"></text></svg>';
  const svg = w.firstChild;
  svg.setAttribute("aria-label", "Risk score " + score + " out of 100, " + level + " risk");
  svg.querySelector(".arc").setAttribute("stroke-dasharray", Math.max(score, 1) + " 100");
  svg.querySelector(".t").textContent = score;
  return svg;
}
function render(results, note) {
  out.replaceChildren();
  if (note) out.append(el("p", "note", note));
  results.forEach(r => {
    const card = el("section", "res"), top = el("div", "top"), info = el("div", "info");
    info.append(el("h2", "", r.pool || "Unknown pool"));
    if (r.token) info.append(el("div", "addr", r.token));
    info.append(el("span", "badge " + r.level, cap(r.level.toLowerCase()) + " risk, " + r.score + " out of 100"));
    top.append(gauge(r.score, r.level), info); card.append(top);
    r.checks.forEach(c => {
      const row = el("div", "row");
      row.append(el("span", "st " + c.status, c.status), el("span", "", c.name), el("span", "det", c.detail));
      card.append(row);
    });
    out.append(card);
  });
}
async function run(label, fn, note) {
  const btns = document.querySelectorAll("button");
  btns.forEach(b => b.disabled = true);
  out.replaceChildren(el("div", "msg", label));
  try { render(await fn(), note); }
  catch (e) { out.replaceChildren(el("div", "msg err", e.message)); }
  finally { btns.forEach(b => b.disabled = false); }
}
const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,50}$/;
$("#scan").onclick = () => {
  const a = $("#addr").value.trim();
  if (!B58.test(a)) { out.replaceChildren(el("div", "msg err", "That does not look like a Solana token address. Paste the full address.")); return; }
  run("Scanning token…", () => scanToken(a));
};
$("#addr").addEventListener("keydown", e => { if (e.key === "Enter") $("#scan").click(); });
$("#new").onclick = () => run("Fetching the newest pools…", () => scanNew(parseInt($("#limit").value, 10)));
$("#demo").onclick = () => run("Building sample…", async () => sampleScan(), "This is a sample scan with made-up tokens, so you can see how results look.");
