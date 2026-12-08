'use strict';
const crypto = require('crypto');
const { HttpError, sign, parseCookies } = require('./http-utils');

const COOKIE = 'loki_sid';
const MAX_AGE = 7 * 24 * 3600;

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}
function verifyPassword(pw, stored) {
  const [alg, saltHex, hashHex] = String(stored).split('$');
  if (alg !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(pw, Buffer.from(saltHex, 'hex'), expected.length);
  return crypto.timingSafeEqual(expected, actual);
}

function makeToken(secret, uid) {
  const body = Buffer.from(JSON.stringify({ uid, exp: Math.floor(Date.now() / 1000) + MAX_AGE })).toString('base64url');
  return `${body}.${sign(secret, body)}`;
}
function readToken(secret, token) {
  if (!token || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  const good = sign(secret, body);
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return p.exp > Date.now() / 1000 ? p.uid : null;
  } catch { return null; }
}
function userFromRequest(req, cfg, db) {
  const uid = readToken(cfg.sessionSecret, parseCookies(req)[COOKIE]);
  return uid ? db.getUser(uid) || null : null;
}

function validateCredentials({ name, email, password }, { register }) {
  const em = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/.test(em) || em.length > 120) throw new HttpError(400, 'Enter a valid email address.', 'validation');
  const pw = String(password || '');
  if (pw.length < 8 || pw.length > 128) throw new HttpError(400, 'Password must be 8–128 characters.', 'validation');
  if (register) {
    if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) throw new HttpError(400, 'Password needs at least one letter and one number.', 'validation');
    const nm = String(name || '').trim();
    if (nm.length < 2 || nm.length > 60) throw new HttpError(400, 'Name must be 2–60 characters.', 'validation');
    return { name: nm, email: em, password: pw };
  }
  return { email: em, password: pw };
}

module.exports = { hashPassword, verifyPassword, makeToken, readToken, userFromRequest, validateCredentials, COOKIE, MAX_AGE };
