// 일정 API — GET 목록 / POST 등록(반복 포함) / PATCH 수정 / DELETE 삭제
// 실제 저장은 구글시트 안의 Apps Script가 합니다 (apps-script/Code.gs).
import crypto from 'node:crypto';
import { callScript, HttpError } from './_lib/script.js';
import { isAuthed } from './_lib/auth.js';
import { TAGS, MAX_REPEAT, rowToEvent, eventToRecord, validate, clean, shiftDate, archiveRowsToEvents } from './_lib/schema.js';

const LEGACY_HEADER = ['ID', '날짜', '시작', '종료', '구분', '참석자', '제목', '장소', '중요도', '상태', '메모', '수정시각'];
const newId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 12);

function body(req) {
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } }
  return b || {};
}

function conflict(res, x) {
  if (x.status === 409 && x.extra && x.extra.current) {
    return res.status(409).json({ error: x.message, event: rowToEvent(x.extra.header, x.extra.current) });
  }
  return null;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (!isAuthed(req)) return res.status(401).json({ error: 'login' });

    if (req.method === 'GET') {
      const j = await callScript('list');
      // Apps Script가 아직 예전 버전이면 머리글 정보가 없으므로 예전 열 순서로 읽음
      const header = Array.isArray(j.header) && j.header.length ? j.header : LEGACY_HEADER;
      const events = (j.events || [])
        .filter(r => r && r.some(c => c !== '' && c != null))
        .map(r => rowToEvent(header, r))
        .filter(e => e.id && e.date && e.title);
      const team = (j.team || []).filter(r => r && r[0]).map(r => ({ name: String(r[0]).trim(), rank: String(r[1] || '').trim() }));
      return res.status(200).json({ events, team, archive: archiveRowsToEvents(j.archive || []), tags: TAGS });
    }

    if (req.method === 'POST') {
      const b = body(req);
      const e = clean(b);
      const err = validate(e);
      if (err) return res.status(400).json({ error: err });
      // 반복: 매주 같은 요일로 N번 (각각 따로 저장되어 하나씩 고치거나 지울 수 있음)
      const times = Math.max(1, Math.min(MAX_REPEAT, parseInt(b.repeatWeeks, 10) || 1));
      const now = new Date().toISOString();
      const list = [];
      for (let k = 0; k < times; k++) {
        list.push({
          ...e,
          id: newId(),
          date: shiftDate(e.date, 7 * k),
          endDate: e.endDate ? shiftDate(e.endDate, 7 * k) : '',
          updatedAt: now
        });
      }
      await callScript('create', { records: list.map(eventToRecord) });
      return res.status(201).json({ event: list[0], events: list });
    }

    const id = String((req.query && req.query.id) || '');
    if (!id || id.startsWith('arc-')) return res.status(400).json({ error: '수정할 수 없는 일정이에요' });

    if (req.method === 'PATCH') {
      const b = body(req);
      const e = clean(b); // 화면은 항상 일정 전체 내용을 보냅니다
      const err = validate(e);
      if (err) return res.status(400).json({ error: err });
      e.id = id;
      e.updatedAt = new Date().toISOString();
      try {
        await callScript('update', { id, record: eventToRecord(e), base: b.baseUpdatedAt || '' });
      } catch (x) {
        if (conflict(res, x)) return;
        throw x;
      }
      return res.status(200).json({ event: e });
    }

    if (req.method === 'DELETE') {
      try {
        await callScript('delete', { id, base: (req.query && req.query.base) || '' });
      } catch (x) {
        if (conflict(res, x)) return;
        throw x;
      }
      return res.status(200).json({ ok: true });
    }

    return res.status(405).json({ error: '허용되지 않는 요청이에요' });
  } catch (err) {
    if (err instanceof HttpError) return res.status(err.status >= 400 && err.status < 600 ? err.status : 502).json({ error: err.message });
    console.error(err);
    return res.status(500).json({ error: '서버에서 문제가 생겼어요. 잠시 후 다시 시도해 주세요' });
  }
}
