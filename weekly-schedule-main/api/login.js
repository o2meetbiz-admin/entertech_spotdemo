import { checkPassword, sessionCookie, clearCookie, configured, isAuthed } from './_lib/auth.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') return res.status(200).json({ authed: isAuthed(req) });
  if (req.method === 'DELETE') {
    res.setHeader('Set-Cookie', clearCookie());
    return res.status(200).json({ ok: true });
  }
  if (req.method !== 'POST') return res.status(405).json({ error: '허용되지 않는 요청이에요' });
  if (!configured()) return res.status(500).json({ error: 'TEAM_PASSWORD 환경변수가 설정되지 않았어요' });
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  if (!checkPassword(body && body.password)) {
    await sleep(700); // 무작위 대입 속도 늦추기
    return res.status(401).json({ error: '비밀번호가 맞지 않아요' });
  }
  res.setHeader('Set-Cookie', sessionCookie(req));
  return res.status(200).json({ ok: true });
}
