const express = require("express");
const path = require("path");
require("dotenv").config();
const app = express();
const cors = require("cors");
const session = require("express-session");
const bodyParser = require("body-parser");
const rateLimit = require("express-rate-limit");
const approute = require("./route.js");
var MongoDBStore = require("connect-mongodb-session")(session);
const port = process.env.BACKEND_PORT || 3001;

const { SESSION_KEY, url, FRONTEND_URL } = require("./settings/env.js");
const helmet = require("helmet");

app.disable("x-powered-by"); // helmet hides it too; explicit per #129

// Allowed browser origins (comma-separated FRONTEND_URL supports the split
// topology: e.g. "https://app.example.com,https://preview-*.vercel.app").
// Same-origin single-container deployments just set their own origin.
const allowedOrigins = String(FRONTEND_URL || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      const rejection = new Error("CORS origin not allowed");
      rejection.code = "CORS_ORIGIN_DENIED";
      return callback(rejection);
    },
    credentials: true,
  }),
);
// Defense-in-depth headers (#129). Applied before static + routes so the SPA
// shell and API responses carry them alike. The directives below mirror what
// the frontend actually loads: external IIFE bundles (script-src 'self', no
// inline scripts — the theme init lives in /theme-init.js), Google Fonts,
// project media/avatars, and API calls to BACKEND_URL (absolute URL).
//
// BACKEND_URL is same-origin in the single-container topology but cross-origin
// in split deployments (frontend on Vercel + separate API), so extra resource
// origins come from the BACKEND_PUBLIC_URL server variable (comma-separated).
// Entries are normalized to scheme+host origins: a trailing slash or path is
// stripped, and unparseable entries are dropped with a startup warning instead
// of silently narrowing the policy. Unset = same-origin only. This list is
// static at boot so responses stay cache-safe. It only protects documents
// served by this backend (single-container, or the api origin loaded
// directly); a document served from a separate Vercel frontend host gets its
// headers from that host, not from here.
const extraApiOrigins = String(process.env.BACKEND_PUBLIC_URL || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean)
  .map((s) => {
    try {
      const url = new URL(s);
      if (url.protocol !== "http:" && url.protocol !== "https:") {
        throw new Error(`unsupported protocol ${url.protocol}`);
      }
      return url.origin;
    } catch (error) {
      console.warn(`Ignoring invalid BACKEND_PUBLIC_URL entry ${JSON.stringify(s)}: ${error.message}`);
      return null;
    }
  })
  .filter(Boolean);
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        // No inline scripts: React attaches listeners via addEventListener,
        // which CSP does not restrict.
        scriptSrc: ["'self'"],
        // 'unsafe-inline' for styles: Tailwind/Radix inject <style> tags at
        // runtime; style injection cannot execute script.
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
        // Project media, avatars and fallbacks live under BACKEND_URL (see
        // above); blob:/data: cover object URLs and inline placeholders.
        imgSrc: ["'self'", "data:", "blob:", ...extraApiOrigins],
        mediaSrc: ["'self'", "blob:", ...extraApiOrigins],
        // API calls and font preconnects. BACKEND_URL origins (see above);
        // preconnect hints are governed by connect-src, so the font origins
        // are listed here too (stylesheet/font loading itself is covered by
        // style-src/font-src).
        connectSrc: [
          "'self'",
          "https://fonts.googleapis.com",
          "https://fonts.gstatic.com",
          ...extraApiOrigins,
        ],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        // The session cookie is SameSite=None, so it IS sent in cross-site
        // iframes: forbid framing except same-origin (X-Frame-Options:
        // SAMEORIGIN is set by helmet's frameguard alongside this).
        frameAncestors: ["'self'"],
      },
    },
    // No cross-origin isolation needs: COEP/CORP defaults would break Google
    // Fonts and same-origin media in split topologies.
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: false,
    referrerPolicy: { policy: "strict-origin-when-cross-origin" },
  }),
);

// Per-IP throttle on the routes that serve the SPA shell (CodeQL
// js/missing-rate-limiting, alerts #135/#153). /index.html is counted by the
// pre-static gate below, before static serves it (a limiter behind the
// responder is dead code — same trap as GET / before index:false). GET / and
// the fallback are counted at their routes further below — which run AFTER
// the session middleware, so this sheds sendFile/edge floods, not the
// session-store read itself (stated honestly: moving it before session would
// also throttle the /en API sharing these code paths). These handlers do no
// DB work of their own, and the budget is generous: 600 req/min per IP per
// process, so normal browsing — including many users behind one shared IP —
// never notices. Same per-process best-effort model as the count/auth
// limiters in route.js (trust proxy=1 in production, so req.ip is safe to
// key on).
const pageLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
});
// Exact-path gate BEFORE static: static would otherwise serve this existing
// file first and the count would never happen.
app.get("/index.html", pageLimiter, (req, res, next) => next());

if (process.env.NODE_ENV === "production") {
  app.use(
    express.static(path.join(__dirname, "./build"), {
      // index:false so GET / falls through to the throttled route below
      // instead of being served (uncounted) by static. /index.html itself is
      // still served here as a file — counted by the pre-static gate above.
      index: false,
      // Stable boot-bundle name trades unique URLs for revalidation, so be
      // explicit: index.html and the boot bundle revalidate every load.
      // Other hashed assets (name-HASH.ext) are immutable for a year; the
      // rest keeps Express defaults. See frontend/vite.config.js.
      setHeaders: (res, filePath) => {
        const base = path.basename(filePath);
        const inAssets = filePath.includes(`${path.sep}assets${path.sep}`);
        if (base === "index.html" || (inAssets && base === "index.js")) {
          res.setHeader("Cache-Control", "no-cache");
        } else if (inAssets && /-[0-9A-Za-z]{6,}\.[^.]+$/.test(base)) {
          res.setHeader(
            "Cache-Control",
            "public, max-age=31536000, immutable",
          );
        }
      },
    }),
  );
}

app.use(bodyParser.json({ limit: "50mb" })); //limit limits the data which can be uploaded to server.js from frontend
const store = new MongoDBStore({
  uri: url,
  collection: "mySessions",
});
// The store library rewrites the session document on every save, and with
// rolling sessions `resave: true` requests a save on every response —
// necessary, because express-session's change hash ignores the cookie: with
// resave:false an unmodified (but active) session is NEVER rewritten, so the
// store document keeps the expiry from login and Mongo's TTL index deletes it
// after 6h even while the sliding cookie is still valid (silent logout that
// only a re-login fixes). Throttle the rewrite instead: persist when the
// session payload changed (login/logout writes always go through immediately)
// and otherwise at most once per SESSION_WRITE_WINDOW_MS — while extending
// the stored TTL by SESSION_TTL_BUFFER_MS so the document always outlives
// the sliding cookie (an idle-then-return inside the window would otherwise
// find a valid cookie with a TTL-deleted doc). Doc expiry therefore always
// leads the cookie by at least the buffer, while idle pollers stop rewriting
// on every request. Per-process map (serverless instances throttle
// independently); capped with stale-first eviction (FIFO within the live set,
// not LRU — only costs extra writes under extreme churn, never correctness).
const SESSION_WRITE_WINDOW_MS = 60 * 60 * 1000;
const SESSION_TTL_BUFFER_MS = 2 * SESSION_WRITE_WINDOW_MS;
const MAX_TRACKED_SESSIONS = 20000;
const lastSessionWrite = new Map();
const originalStoreSet = store.set.bind(store);
store.set = (sid, sess, callback) => {
  const done = callback || (() => {});
  let fingerprint = null;
  try {
    // Session payload only: cookie.expires slides on every response, so it
    // is excluded (session data keys in this app never use "expires").
    fingerprint = JSON.stringify(sess, (key, value) =>
      key === "expires" ? undefined : value
    );
  } catch (err) {
    fingerprint = null;
  }
  const now = Date.now();
  const prev = lastSessionWrite.get(sid);
  if (
    fingerprint !== null &&
    prev &&
    prev.body === fingerprint &&
    now - prev.at < SESSION_WRITE_WINDOW_MS
  ) {
    return process.nextTick(() => done(null));
  }
  // Buffer the stored TTL ahead of the sliding cookie so an idle-then-return
  // inside the throttle window never finds a valid cookie with an expired
  // doc. Only the copy given to the store is extended; the live session and
  // the Set-Cookie header keep the real 6h expiry.
  let toStore = sess;
  try {
    const expires =
      sess && sess.cookie && sess.cookie.expires
        ? new Date(sess.cookie.expires).getTime()
        : NaN;
    if (!Number.isNaN(expires)) {
      toStore = {
        ...sess,
        cookie: { ...sess.cookie, expires: new Date(expires + SESSION_TTL_BUFFER_MS) },
      };
    }
  } catch (err) {
    toStore = sess;
  }
  originalStoreSet(sid, toStore, (err) => {
    if (!err) {
      if (lastSessionWrite.size >= MAX_TRACKED_SESSIONS) {
        for (const [key, value] of lastSessionWrite) {
          if (now - value.at > SESSION_WRITE_WINDOW_MS) {
            lastSessionWrite.delete(key);
          }
        }
        while (lastSessionWrite.size >= MAX_TRACKED_SESSIONS) {
          lastSessionWrite.delete(lastSessionWrite.keys().next().value);
        }
      }
      lastSessionWrite.set(sid, { body: fingerprint, at: Date.now() });
    }
    done(err);
  });
};
if (process.env.NODE_ENV === "production") {
  app.set("trust proxy", 1);
}
// Session store failures (transient MongoDB hiccups) used to fall through to
// Express's default 500 HTML page with nothing in the logs, while the 10s
// client pollers kept hammering the store. Trap store errors here: read-path
// (store.get) failures fail with a retryable 503 JSON before headers are
// sent. Write-path (store.set) failures surface after headers flush, so they
// can only be logged — the log line below is the alert hook for both paths.
// Authenticated frontend pollers treat non-zero/failed responses as transient
// (no logout) and retry.
const sessionMiddleware = session({
    secret: SESSION_KEY,
    resave: true,
    saveUninitialized: false,
    rolling: true,
    store: store,
    cookie: {
      maxAge: 6 * 60 * 60 * 1000, //6 hours
      // Production may serve the SPA cross-origin (split topology), where
      // SameSite=strict cookies are never sent (login loop). None+Secure
      // works for both the single-container and split deployments over HTTPS.
      sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
      secure: process.env.NODE_ENV === "production",
      httpOnly: true,
    },
  });
app.use((req, res, next) => {
  // Synchronous guard: if the store never connected (e.g. total MongoDB
  // outage since boot), store.get throws instead of calling back. Without
  // this the throw bypasses the callback below and becomes a default 500.
  let threw = null;
  try {
    sessionMiddleware(req, res, (err) => {
      if (err) {
        console.error("Session store error:", err && err.message);
        if (!res.headersSent) {
          return res.status(503).json({ error: "Session unavailable, please retry" });
        }
        return;
      }
      if (!req.session) {
        // Store reported disconnected: session state is indeterminate (not
        // "signed out"). Fail closed so pollers/boot retry instead of the
        // routes below running sessionless (which would read as logged-out
        // or throw on req.session.*).
        console.error("Session store error: store disconnected, no session");
        if (!res.headersSent) {
          return res.status(503).json({ error: "Session unavailable, please retry" });
        }
        return;
      }
      next();
    });
  } catch (err) {
    threw = err;
  }
  if (threw) {
    console.error("Session store error:", threw && threw.message);
    if (!res.headersSent) {
      return res.status(503).json({ error: "Session unavailable, please retry" });
    }
  }
});

// pageLimiter is defined near the static mount above: /index.html is counted
// pre-static, while GET / and the fallback below are counted at their routes
// (after session — see the honest ordering note up there).
app.get("/", pageLimiter, (req, res) => {
  if (process.env.NODE_ENV === "production") {
    res.sendFile(path.join(__dirname, "./build", "index.html"), {
      headers: { "Cache-Control": "no-cache" },
    });
  } else {
    res.json({ status: "ok" });
  }
});

app.use("/en", approute); //routing to all functions

// Unknown API routes must not fall through to the SPA shell below: a 200
// index.html for a mistyped /en/* path looks like success to API clients and
// masks integration bugs. Anything under /en that reaches here is unmapped.
app.use("/en", (req, res) => {
  res.status(404).json({ error: "Unknown API route" });
});

//checks if session is expired
app.get("/checksessionexpiry", async (req, res) => {
  try {
    // Indeterminate session state (store unreachable) is a 503, not "0":
    // 0 means signed-out and makes every client poller log out.
    if (!req.session) {
      return res.status(503).json({ error: "Session unavailable, please retry" });
    }
    const loggedInEmail = req.session.loggedInemail;
    if (loggedInEmail !== undefined) {
      res.json(1);
    } else {
      res.json(0);
    }
  } catch (error) {
    res.status(500).json({ error: "Failed to check session" });
  }
});

// Missing static files must never fall through to the SPA shell below: a
// 200 index.html for a missing bundle (or image, icon, manifest) boots a
// blank page or throws `Unexpected token '<'` with no useful signal (this
// masked the Dec 2026 prod outage). express.static passes misses onward, so
// a miss here is genuinely absent: fail loud with a 404. no-store, not just
// 404: a cached 404 for the boot bundle would outlive the deploy that
// restores the file and blank the page again.
//
// Scoping: any dotted last segment 404s UNLESS it sits under a known SPA
// route prefix — every route with a free-form param is listed
// (/Check-email/:mailid, /set-password/:token, /showFiles/:ids, and the
// :errorMessage routes: signup, hrsignup, college-signup, forgot-password).
// Every static file in backend/build (/assets/*, root files, /domains/*,
// /tech/*) is dotted, so the only shapes that reach the shell are
// extensionless SPA routes and the listed SPA prefixes. A previous revision matched static shapes instead and missed
// nested dirs; a revision before that matched any dotted path and broke
// signup-email + password-reset links. If a future SPA route puts a dot in a
// nested segment under a NEW prefix, add it here. Placed after the /en
// handlers, so the /en JSON 404 above is untouched. Production-only: in dev
// the static mount never runs, so this guard would mislabel every hit.
if (process.env.NODE_ENV === "production") {
  const SPA_PREFIXES = new Set([
    "Check-email",
    "college-signup",
    "forgot-password",
    "set-password",
    "showFiles",
    "hrmain",
    "clgmain",
    "main",
    "signup",
    "hrsignup",
  ]);
  app.get(/\.[^/]+$/, (req, res, next) => {
    if (SPA_PREFIXES.has(req.path.split("/")[1])) return next();
    res
      .status(404)
      .set("Cache-Control", "no-store")
      .type("text/plain")
      .send("Static file not found");
  });
}

app.get(/.*/, pageLimiter, function (req, res) {
  if (process.env.NODE_ENV === "production") {
    res.sendFile(path.resolve(__dirname, "./build", "index.html"), {
      headers: { "Cache-Control": "no-cache" },
    });
  } else {
    res.status(404).send("This route does not exist");
  }
});

// Error-handling middleware (must be registered after all routes): converts
// CORS origin rejections into a clean 403 JSON response. Without this, the
// cors callback error falls through to Express's default handler, which
// returns a 500 HTML page and pollutes error monitoring. Anything else is
// passed through to the default handler untouched.
app.use((err, req, res, next) => {
  if (err && err.code === "CORS_ORIGIN_DENIED") {
    return res.status(403).json({ error: "Origin not allowed" });
  }
  return next(err);
});

if (require.main === module) {
  app.listen(port, function () {
    console.log(
      "server is running on Production:-",
      process.env.NODE_ENV == "production" ? "true" : "false",
    );
  });
}

module.exports = app;
