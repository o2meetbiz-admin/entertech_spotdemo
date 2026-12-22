// 팀 공용 비밀번호 → 서명된 쿠키 세션 (30일)
import crypto from 'node:crypto';

const COOKIE = 'wk_s';
const MAX_AGE = 60 * 60 * 24 * 30;

function secret() {
  const pw = process.env.TEAM_PASSWORD;
  if (!pw) return null;
  // 비밀번호를 바꾸면 기존 로그인은 모두 풀립니다
  return crypto.createHash('sha256').update('weekly-schedule|' + pw + '|' + (process.env.SESSION_SECRET || '')).digest();
}

const hmac = (key, s) => crypto.createHmac('sha256', key).update(s).digest('base64url');

function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function isAuthed(req) {
  const key = secret();
  if (!key) return false;
  const v = parseCookies(req)[COOKIE];
  if (!v) return false;
  const [exp, sig] = v.split('.');
  if (!exp || !sig || +exp < Date.now() / 1000) return false;
  const want = Buffer.from(hmac(key, exp));
  const got = Buffer.from(sig);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

export function checkPassword(input) {
  const pw = process.env.TEAM_PASSWORD || '';
  if (!pw) return false;
  const a = crypto.createHash('sha256').update(String(input || '')).digest();
  const b = crypto.createHash('sha256').update(pw).digest();
  return crypto.timingSafeEqual(a, b);
}

export function sessionCookie(req) {
  const exp = String(Math.floor(Date.now() / 1000) + MAX_AGE);
  const secure = req.headers['x-forwarded-proto'] === 'https' || process.env.VERCEL ? '; Secure' : '';
  return `${COOKIE}=${exp}.${hmac(secret(), exp)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE}${secure}`;
}

export const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;

export const configured = () => !!process.env.TEAM_PASSWORD;
