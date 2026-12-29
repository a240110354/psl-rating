import { handleScore } from "./score.mjs";
// The site's own API surface, mounted before the static asset fallback in
// worker.mjs. Order inside handleShipsiteApi:
//   1. platform auth kit      (lib/shipsite-auth.mjs — /api/auth/*, unified-status)
//   2. platform payment relay (lib/shipsite-relay.mjs — /api/pay/relay)
//   3. this site's routes:    POST /api/report/generate   (paid written report,
//                             metered: 1 free/day per visitor, hard cap)
//                             GET  /api/pay/plan          (per-tier allowances)
//                             POST /api/_site/contact     (contact form storage)
//                             POST /api/_site/events      (measurement events)
// The site launches free-first (freeFirstLaunch in lib/site-config.json): no
// sign-in and no checkout is reachable, so the pay paths answer a clean error
// and no page links into them.
import { handleShipsiteAuth } from "../lib/shipsite-auth.mjs";
import { handleShipsiteRelay } from "../lib/shipsite-relay.mjs";

const FREE_REPORTS_PER_DAY = 1; // anonymous hard cap (backend contract be-2)
const REPORTS_PER_HOUR_PER_IP = 3;
const CONTACT_PER_HOUR_PER_IP = 5;
const MAX_EVENTS_PER_VISITOR = 300;
const MAX_PHOTO_BASE64_CHARS = 6_000_000; // ~4 MB photo; used transiently, not stored

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
const fail = (status, code, message) => json({ error: code, message }, status);

function hex(len) {
  const bytes = new Uint8Array(len / 2);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function visitorIp(request) {
  return (
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "0.0.0.0"
  );
}

// Stable anonymous visitor id in a cookie, so the daily report allowance is
// per visitor, not per request. Fresh ids are set on the response that used
// them (applyVisitor only writes Set-Cookie when it minted a new id).
function visitorId(request, url) {
  const cookie = request.headers.get("cookie") ?? "";
  const match = cookie.match(/(?:^|;\s*)psl_vid=([0-9a-f]{16,32})(?:;|$)/);
  if (match) return { vid: match[1], fresh: false };
  const vid = hex(16);
  const secure = url.protocol === "https:" ? "; Secure" : "";
  return { vid, fresh: true, cookie: `psl_vid=${vid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${secure}` };
}

function withCookie(response, cookie) {
  if (!cookie) return response;
  response.headers.append("Set-Cookie", cookie);
  return response;
}

function utcDay(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

function db(env) {
  if (!env.DB) throw new Error("db_unbound");
  return env.DB;
}

// Schema-ensure: the Worker owns no migration step, so the three tables its
// queries name are created on first use. The promise is cached at module
// level, so the batch runs once per isolate; concurrent requests await the
// same promise. Throws db_unbound like db() does, so the routes' existing
// try/catch handling stays intact.
let schemaReady = null;
function ensureSchema(env) {
  if (!schemaReady) {
    schemaReady = db(env).batch([
      db(env).prepare(
        "CREATE TABLE IF NOT EXISTS shipsite_contact_messages (id TEXT PRIMARY KEY, path TEXT, payload TEXT, created_at TEXT)"
      ),
      db(env).prepare(
        "CREATE TABLE IF NOT EXISTS report_usage (id TEXT PRIMARY KEY, visitor_id TEXT, ip_hash TEXT, day TEXT, report_id TEXT, created_at TEXT)"
      ),
      db(env).prepare(
        "CREATE TABLE IF NOT EXISTS deep_reports (id TEXT PRIMARY KEY, visitor_id TEXT, score_data TEXT, report_text TEXT, created_at TEXT)"
      ),
    ]);
  }
  return schemaReady;
}

async function countRows(env, sql, params) {
  const { results } = await db(env).prepare(sql).bind(...params).all();
  return results?.[0]?.n ?? 0;
}

export async function handleShipsiteApi(request, env, ctx) {
  let path = "/";
  try {
    path = new URL(request.url).pathname.replace(/\/+$/, "") || "/";
  } catch {
    return null;
  }
  if (!path.startsWith("/api/")) return null;

  // Platform kits first: the Google sign-in bridge answers /api/auth/* (and
  // reports whether sign-in is configured), the relay owns /api/pay/relay.
  try {
    const authed = await handleShipsiteAuth(request, env, { projectId: env.SHIPSITE_PROJECT_ID ?? null });
    if (authed) return authed;
  } catch { /* An auth kit failure never takes the site's own routes down. */ }
  try {
    const relayed = await handleShipsiteRelay(request, env, { projectId: env.SHIPSITE_PROJECT_ID ?? null });
    if (relayed) return relayed;
  } catch { /* Same for the relay. */ }

  if (path === "/api/psl-face-rating" && request.method === "POST") return handleScore(request);
  if (path === "/api/report/generate" && request.method === "POST") return generateReport(request, env);
  if (path === "/api/pay/plan" && request.method === "GET") return planStatus(request, env);
  if (path === "/api/_site/contact" && request.method === "POST") return contactMessage(request, env);
  if (path === "/api/_site/events" && request.method === "POST") return siteEvent(request, env);

  if (path === "/api/pay/status") {
    return json({ keysBound: false, mode: "setup", project: env.SHIPSITE_PROJECT_ID ?? null, products: [] });
  }
  if (path.startsWith("/api/pay/")) {
    // Payments are deferred on this launch; nothing links here and checkout
    // is not started. A probe gets a quiet, honest answer, not a 500.
    return fail(404, "payments_unavailable", "Payments are not available yet.");
  }
  return null; // unknown /api path falls through to the built 404 page
}

// ---------------------------------------------------------------- report ---
// POST /api/report/generate — the written Full Report. Body: score, tier,
// subScores, measurements (the server receives the photo but forwards only numbers and tier),
// optional clientRequestId. Errors: 400 invalid_request, 401 turnstile_failed,
// 402 allowance_exceeded, 413 file_too_large, 429 rate_limited,
// 503 api_key_missing / ai_unavailable.
async function generateReport(request, env) {
  if (!env.LLM_API_KEY) {
    // The owner has not connected the model key yet: the route answers 503
    // and the page keeps its not-connected state (backend contract be-1).
    return fail(503, "api_key_missing", "The written report isn't connected yet. The free score works without it.");
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return fail(400, "invalid_request", "Send JSON with score, tier, subScores and measurements.");
  }
  const score = body?.score;
  if (typeof score !== "number" || !Number.isFinite(score) || score < 0 || score > 8 ||
      typeof body?.tier !== "string" || body.tier.length > 64 ||
      typeof body?.subScores !== "object" || body.subScores === null ||
      typeof body?.measurements !== "object" || body.measurements === null) {
    return fail(400, "invalid_request", "Send score (0–8), tier, subScores and measurements.");
  }
  const tier = body.tier;
  if (typeof body?.photoDataUrl === "string" && body.photoDataUrl.length > MAX_PHOTO_BASE64_CHARS) {
    return fail(413, "file_too_large", "Keep the photo under 4 MB.");
  }

  const url = new URL(request.url);
  const { vid, fresh, cookie } = visitorId(request, url);
  const ipHash = await sha256Hex(`report:${visitorIp(request)}:${env.SHIPSITE_PROJECT_ID ?? ""}`);

  // No Turnstile provider is authorized for this operation. Fail closed
  // if a deployment requests verification without an approved verifier.
  if (env.TURNSTILE_SECRET_KEY) return fail(503, "verification_unavailable", "Report verification is not available yet.");

  try {
    await ensureSchema(env);
    const day = utcDay();
    const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
    const [usedToday, usedHour] = await Promise.all([
      countRows(env, "SELECT COUNT(*) AS n FROM report_usage WHERE visitor_id = ?1 AND day = ?2", [vid, day]),
      countRows(env, "SELECT COUNT(*) AS n FROM report_usage WHERE ip_hash = ?1 AND created_at >= ?2", [ipHash, hourAgo]),
    ]);
    if (usedHour >= REPORTS_PER_HOUR_PER_IP) {
      return withCookie(fail(429, "rate_limited", "Too many reports from this connection. Try again later."), cookie);
    }
    if (usedToday >= FREE_REPORTS_PER_DAY) {
      return withCookie(fail(402, "allowance_exceeded", "That's today's written report used. Yours resets tomorrow (UTC)."), cookie);
    }

    // The report text is generated from the measurements; nothing identifies
    // the visitor beyond the metering ids, and no photo is stored.
    const llmBase = (env.LLM_BASE_URL ?? "https://api.openai.com/v1").replace(/\/+$/, "");
    const llmModel = env.LLM_MODEL ?? "gpt-4o-mini";
    const prompt = JSON.stringify({ score, tier, subScores: body.subScores, measurements: body.measurements });
    let reportText = "";
    let generated = false;
    try {
      const completion = await fetch(`${llmBase}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.LLM_API_KEY}` },
        body: JSON.stringify({
          model: llmModel,
          temperature: 0.4,
          messages: [
            { role: "system", content:
              "You write a PSL (Potential Scale of Look) facial-analysis report for the visitor, " +
              "in clear English, second person, 250-400 words. Structure: one-line verdict with the " +
              "score and tier; the three strongest dimensions with their numbers; the two weakest and " +
              "what each measures; two concrete, safe, non-surgical suggestions tied to those weakest " +
              "dimensions; a closing line that the score is a geometric measurement, not a verdict on " +
              "the person. Never invent measurements that are not in the data. Never give medical advice." },
            { role: "user", content: `Write the report from this data: ${prompt}` },
          ],
        }),
      });
      if (completion.ok) {
        const payload = await completion.json();
        reportText = payload?.choices?.[0]?.message?.content ?? "";
        generated = reportText.trim().length > 0;
      }
    } catch { generated = false; }
    if (!generated) {
      return withCookie(fail(503, "ai_unavailable", "The report service didn't answer. Nothing was charged and your daily report is not used — try again."), cookie);
    }

    const reportId = `rep_${hex(16)}`;
    const now = new Date().toISOString();
    const statements = [
      db(env).prepare(
        "INSERT INTO deep_reports (id, visitor_id, score_data, report_text, created_at) VALUES (?1, ?2, ?3, ?4, ?5)"
      ).bind(reportId, vid, JSON.stringify({ score, tier, subScores: body.subScores, measurements: body.measurements }), reportText, now),
      db(env).prepare(
        "INSERT INTO report_usage (id, visitor_id, ip_hash, day, report_id, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)"
      ).bind(`use_${hex(16)}`, vid, ipHash, day, reportId, now),
    ];
    await db(env).batch(statements);
    return withCookie(json({ reportId, reportText, anonymousDailyRemaining: 0 }), cookie ?? (fresh ? visitorId(request, url).cookie : undefined));
  } catch (error) {
    if (String(error?.message ?? error).includes("db_unbound")) {
      return fail(503, "storage_unavailable", "The report storage isn't connected yet.");
    }
    return fail(503, "storage_unavailable", "The report storage didn't answer. Nothing was charged — try again.");
  }
}

// ------------------------------------------------------------------ plan ---
// GET /api/pay/plan — allowances per tier, anonymous. Free-first: no purchase
// is possible, so reportsRemaining (purchased credits) is null and the paid
// plans list their contract numbers as not-yet-available.
async function planStatus(request, env) {
  const url = new URL(request.url);
  const { vid, cookie } = visitorId(request, url);
  let usedToday = 0;
  try {
    await ensureSchema(env);
    usedToday = await countRows(env, "SELECT COUNT(*) AS n FROM report_usage WHERE visitor_id = ?1 AND day = ?2", [vid, utcDay()]);
  } catch (error) {
    if (String(error?.message ?? error).includes("db_unbound")) {
      return json({ paid: false, plan: "free", tier: "free", reportsRemaining: null, anonymousDailyRemaining: null });
    }
    return fail(503, "storage_unavailable", "The allowance storage didn't answer.");
  }
  return withCookie(json({
    paid: false,
    plan: "free",
    tier: "free",
    reportsRemaining: null, // purchased report credits: purchases are not open yet
    anonymousDailyRemaining: Math.max(0, FREE_REPORTS_PER_DAY - usedToday),
    limits: { writtenReportsPerDay: FREE_REPORTS_PER_DAY, photoScore: "unlimited" },
    used: { writtenReportsToday: usedToday },
    plans: {
      free: { price: null, period: "free", limits: { writtenReportsPerDay: FREE_REPORTS_PER_DAY, photoScore: "unlimited" } },
      "report-single": { price: 4.99, period: "once", available: false, limits: { writtenReportsTotal: 1 } },
      "report-pack": { price: 9.99, period: "once", available: false, limits: { writtenReportsTotal: 5 } },
    },
  }), cookie);
}

// --------------------------------------------------------------- contact ---
// POST /api/_site/contact — the contact form's storage. Body: {message,
// email, path?}; kept in shipsite_contact_messages; 5 per hour per IP.
async function contactMessage(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return fail(400, "invalid_request", "Write your message (up to 4000 characters) and your email so we can reply.");
  }
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  const email = typeof body?.email === "string" ? body.email.trim() : "";
  const path = typeof body?.path === "string" ? body.path.split("?")[0].slice(0, 200) : "";
  if (message.length < 1 || message.length > 4000 || email.length < 3 || email.length > 254 || !email.includes("@")) {
    return fail(400, "invalid_request", "Write your message (up to 4000 characters) and your email so we can reply.");
  }
  const ipHash = await sha256Hex(`contact:${visitorIp(request)}:${env.SHIPSITE_PROJECT_ID ?? ""}`);
  try {
    await ensureSchema(env);
    const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
    const usedHour = await countRows(
      env,
      "SELECT COUNT(*) AS n FROM shipsite_contact_messages WHERE payload LIKE ?1 AND created_at >= ?2",
      [`%"_ip":"${ipHash}"%`, hourAgo],
    );
    if (usedHour >= CONTACT_PER_HOUR_PER_IP) {
      return fail(429, "rate_limited", "Too many messages from this connection. Try again later.");
    }
    const id = `msg_${hex(16)}`;
    await db(env).prepare(
      "INSERT INTO shipsite_contact_messages (id, path, payload, created_at) VALUES (?1, ?2, ?3, ?4)"
    ).bind(id, path, JSON.stringify({ message, email, _ip: ipHash }), new Date().toISOString());
    return json({ ok: true, stored: true, id });
  } catch (error) {
    if (String(error?.message ?? error).includes("db_unbound")) {
      return fail(503, "storage_unavailable", "The message storage isn't connected yet. Write to the address on the pricing page meanwhile.");
    }
    return fail(503, "storage_unavailable", "The message storage didn't answer. Your message was not stored — please try again.");
  }
}

// ---------------------------------------------------------------- events ---
// POST /api/_site/events — the measurement kit's ingestion. Accepts the kit's
// single {name, path, props, sid}; empty sid means aggregate mode (stored
// without a session id). Probe requests are answered, not stored.
async function siteEvent(request, env) {
  const isProbe = request.headers.has("x-shipsite-probe");
  let body;
  try {
    body = await request.json();
  } catch {
    return new Response(null, { status: 204 });
  }
  const name = typeof body?.name === "string" ? body.name : "";
  if (!/^[a-z][a-z0-9_]{1,39}$/.test(name) || name.startsWith("evs_")) {
    return isProbe ? new Response(null, { status: 204 }) : fail(400, "invalid_event", "Unknown event name.");
  }
  if (isProbe) return new Response(null, { status: 204 });
  let path = typeof body?.path === "string" ? body.path : "";
  try { path = new URL(path, request.url).pathname.slice(0, 200); } catch { path = ""; }
  let props = {};
  if (typeof body?.props === "object" && body.props !== null && !Array.isArray(body.props)) props = body.props;
  if (request.headers.has("x-shipsite-qa-visit")) props = { ...props, probe: 1 };
  const propsJson = JSON.stringify(props).slice(0, 2000);
  const sid = typeof body?.sid === "string" && body.sid.length <= 64 ? body.sid : null;
  try {
    const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
    const ipHash = await sha256Hex(`events:${visitorIp(request)}:${env.SHIPSITE_PROJECT_ID ?? ""}`);
    const used = await countRows(
      env,
      "SELECT COUNT(*) AS n FROM shipsite_events WHERE props LIKE ?1 AND occurred_at >= ?2",
      [`%"_v":"${ipHash}"%`, dayAgo],
    );
    if (used >= MAX_EVENTS_PER_VISITOR) return new Response(null, { status: 204 });
    await db(env).prepare(
      "INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?1, ?2, ?3, ?4, ?5, ?6)"
    ).bind(`evt_${hex(16)}`, name, path, JSON.stringify({ ...props, _v: ipHash }), new Date().toISOString(), sid);
    return json({ ok: true });
  } catch {
    // Measurement never breaks the page: a failed write is swallowed.
    return json({ ok: true });
  }
}
