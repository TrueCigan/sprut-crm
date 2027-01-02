// Sprut CRM invoice proxy.
// POST /invoice: checks the caller's Firebase ID token, validates the invoice request,
// signs the exact JSON body with WEBHOOK_SECRET and forwards it to WEBHOOK_URL.
// GET /health: "ok".
import http from 'node:http';
import crypto from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {createRemoteJWKSet, importX509, jwtVerify, decodeProtectedHeader} from 'jose';

const PROJECT_ID = 'sprut-crm-e5502';
const ISSUER = `https://securetoken.google.com/${PROJECT_ID}`;
const CERTS_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const JWK_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const MAX_BODY = 50 * 1024;
const PROD_ORIGIN = 'https://truecigan.github.io';
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;

export function allowedOrigin(origin) {
  return !!origin && (origin === PROD_ORIGIN || LOCAL_ORIGIN.test(origin));
}

function corsHeaders(origin) {
  const h = {Vary: 'Origin'};
  if (allowedOrigin(origin)) {
    h['Access-Control-Allow-Origin'] = origin;
    h['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
    h['Access-Control-Allow-Headers'] = 'Authorization, Content-Type';
    h['Access-Control-Max-Age'] = '3600';
  }
  return h;
}

function send(res, status, body, origin, extra = {}) {
  const json = typeof body === 'string';
  const data = json ? body : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': json ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...corsHeaders(origin),
    ...extra,
  });
  res.end(data);
}
const fail = (res, status, error, origin) => send(res, status, {ok: false, error}, origin);

// ---- Firebase ID token verification ----
let certCache = {keys: null, until: 0};
async function googleCerts() {
  if (certCache.keys && Date.now() < certCache.until) return certCache.keys;
  const r = await fetch(CERTS_URL);
  if (!r.ok) throw Error('certs ' + r.status);
  const certs = await r.json();
  const keys = {};
  for (const [kid, pem] of Object.entries(certs)) keys[kid] = await importX509(pem, 'RS256');
  const m = /max-age=(\d+)/.exec(r.headers.get('cache-control') || '');
  certCache = {keys, until: Date.now() + (m ? +m[1] : 3600) * 1000};
  return keys;
}
const jwks = createRemoteJWKSet(new URL(JWK_URL));

function decodePart(s) {
  return JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));
}

export async function verifyIdToken(token, {emulator = false} = {}) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw Error('bad token');
  const header = decodeProtectedHeader(token);
  let payload;
  if (emulator && header.alg === 'none') {
    // Firebase Auth emulator issues unsigned tokens. Only when the test flag is on.
    if (parts[2] !== '') throw Error('bad unsigned token');
    payload = decodePart(parts[1]);
    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number' || payload.exp <= now) throw Error('expired');
    if (typeof payload.iat !== 'number' || payload.iat > now + 300) throw Error('iat');
  } else {
    if (header.alg !== 'RS256' || !header.kid) throw Error('alg');
    let key;
    try {
      const keys = await googleCerts();
      key = keys[header.kid];
    } catch (e) {
      key = null;
    }
    const opts = {issuer: ISSUER, audience: PROJECT_ID, algorithms: ['RS256']};
    ({payload} = key ? await jwtVerify(token, key, opts) : await jwtVerify(token, jwks, opts));
  }
  if (payload.iss !== ISSUER) throw Error('iss');
  if (payload.aud !== PROJECT_ID) throw Error('aud');
  if (typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 128) throw Error('sub');
  if (typeof payload.auth_time !== 'number' || payload.auth_time > Math.floor(Date.now() / 1000) + 300) throw Error('auth_time');
  return payload;
}

export function emailAllowed(payload, allowed) {
  const list = String(allowed || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  if (!list.length) return true;
  const email = typeof payload.email === 'string' ? payload.email.toLowerCase() : '';
  return !!email && list.includes(email);
}

// ---- Body validation ----
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const isStr = (x, max = 2000) => typeof x === 'string' && x.length <= max;
const isNum = x => typeof x === 'number' && Number.isFinite(x);
const optNum = x => x == null || isNum(x);
const optStr = (x, max) => x == null || isStr(x, max);

export function validateInvoice(b) {
  if (!isObj(b)) return 'body must be an object';
  if (b.type !== 'invoice_request') return 'type must be invoice_request';
  if (!isStr(b.orderId, 200) || !b.orderId) return 'orderId required';
  if (!(isNum(b.orderNumber) || isStr(b.orderNumber, 100))) return 'orderNumber required';
  if (!optStr(b.orderDate, 100)) return 'orderDate invalid';
  if (!isObj(b.client) || !isStr(b.client.name, 500)) return 'client.name required';
  for (const k of ['phone', 'city', 'requisites', 'notes', 'address', 'contact']) if (!optStr(b.client[k], 5000)) return `client.${k} invalid`;
  if (!isObj(b.issuer) || !isStr(b.issuer.full, 500) || !b.issuer.full || !isStr(b.issuer.short, 200) || !b.issuer.short) return 'issuer required';
  if (!Array.isArray(b.lines) || b.lines.length > 200) return 'lines invalid';
  for (const l of b.lines) {
    if (!isObj(l) || !isStr(l.variant, 500) || !optStr(l.range, 100)) return 'line invalid';
    if (!(l.dBi == null || isNum(l.dBi) || isStr(l.dBi, 20))) return 'line dBi invalid';
    if (!optNum(l.connectors) || !isNum(l.qty) || !optNum(l.unitPrice) || !optNum(l.lineSum)) return 'line numbers invalid';
  }
  if (!optNum(b.total)) return 'total invalid';
  if (b.currency !== 'UAH') return 'currency must be UAH';
  if (!optStr(b.deadline, 100) || !optStr(b.comment, 10000) || !optStr(b.requestedBy, 500) || !optStr(b.requestId, 200)) return 'field invalid';
  return null;
}

export function signBody(secret, raw, t = Math.floor(Date.now() / 1000)) {
  const v1 = crypto.createHmac('sha256', secret).update(`${t}.`).update(raw).digest('hex');
  return `t=${t},v1=${v1}`;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0, tooBig = false;
    req.on('data', c => {
      size += c.length;
      if (size > MAX_BODY) { tooBig = true; return; }
      chunks.push(c);
    });
    req.on('end', () => tooBig ? reject(Object.assign(Error('too large'), {status: 413})) : resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

export function createServer(env = process.env) {
  const emulator = env.AUTH_EMULATOR_MODE === '1' || env.AUTH_EMULATOR_MODE === 'true';
  return http.createServer(async (req, res) => {
    const origin = req.headers.origin;
    const path = (req.url || '').split('?')[0];
    try {
      if (req.method === 'GET' && path === '/health') return send(res, 200, 'ok', origin);
      if (path !== '/invoice') return fail(res, 404, 'not_found', origin);
      if (req.method === 'OPTIONS') {
        if (!allowedOrigin(origin)) return fail(res, 403, 'origin_not_allowed', origin);
        res.writeHead(204, corsHeaders(origin));
        return res.end();
      }
      if (req.method !== 'POST') return fail(res, 405, 'method_not_allowed', origin);
      if (origin && !allowedOrigin(origin)) return fail(res, 403, 'origin_not_allowed', origin);

      const m = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization || '');
      if (!m) return fail(res, 401, 'missing_token', origin);
      let user;
      try { user = await verifyIdToken(m[1], {emulator}); }
      catch (e) { return fail(res, 401, 'invalid_token', origin); }
      if (!emailAllowed(user, env.ALLOWED_EMAILS)) return fail(res, 403, 'email_not_allowed', origin);

      let raw;
      try { raw = await readBody(req); }
      catch (e) { return fail(res, e.status === 413 ? 413 : 400, e.status === 413 ? 'body_too_large' : 'bad_body', origin); }
      let body;
      try { body = JSON.parse(raw.toString('utf8')); }
      catch (e) { return fail(res, 400, 'invalid_json', origin); }
      const problem = validateInvoice(body);
      if (problem) return fail(res, 400, 'invalid_body: ' + problem, origin);

      const url = env.WEBHOOK_URL, secret = env.WEBHOOK_SECRET;
      if (!url || !secret) return fail(res, 503, 'proxy_not_configured', origin);
      let upstream;
      try {
        upstream = await fetch(url, {
          method: 'POST',
          headers: {'Content-Type': 'application/json', 'X-Sprut-Signature': signBody(secret, raw)},
          body: raw,
          redirect: 'manual',
          signal: AbortSignal.timeout(30000),
        });
      } catch (e) {
        return fail(res, 502, 'webhook_unreachable', origin);
      }
      if (!upstream.ok) return fail(res, 502, 'webhook_status_' + upstream.status, origin);
      return send(res, 200, {ok: true}, origin);
    } catch (e) {
      console.error('proxy error', e && e.message);
      if (!res.headersSent) return fail(res, 500, 'internal_error', origin);
      res.end();
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT) || 10000;
  createServer().listen(port, '0.0.0.0', () => console.log(`invoice proxy listening on ${port}`));
}
