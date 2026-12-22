// 구글시트 구조 정의 — 탭 이름과 열 순서를 바꾸려면 여기만 고치면 됩니다.
export const EVENTS_SHEET = '일정';
export const TEAM_SHEET = '팀원';
// 과거 일정(기존 양식) 보관 탭 — 대시보드에서는 읽기만 합니다.
export const ARCHIVE_SHEET = '아카이브';
export const ARCHIVE_HEADERS = ['날짜', '종료일(여러 날일 때)', '시간', '구분', '일정명', '장소', '참석자', '비고'];

export const EVENT_HEADERS = ['ID', '날짜', '시작', '종료', '구분', '참석자', '제목', '장소', '중요도', '상태', '메모', '수정시각'];
export const TEAM_HEADERS = ['이름', '직급'];

export const TAGS = ['회의·미팅', '주요 PT', '제출·마감', '출장·행사', '회사일정', '휴가', '클라이언트'];
export const STATUSES = ['확정', '조율중', '완료', '취소'];
export const PRIORITIES = ['상', '중', '하'];

// 처음 시트를 만들 때 넣는 샘플 팀원 (위에서부터 직급 높은 순). 시트의 '팀원' 탭에서 바꾸면 됩니다.
export const SAMPLE_TEAM = [
  ['박지훈', '팀장'],
  ['솔월', '차장'],
  ['이서연', '과장'],
  ['최유나', '대리'],
  ['정하늘', '대리'],
  ['한도윤', '사원']
];

const pad = n => String(n).padStart(2, '0');

// 시트 값 → 'YYYY-MM-DD'. 직접 입력한 날짜(일련번호, 2026. 12. 1, 2026/12/1 등)도 받아줍니다.
export function normDate(v) {
  if (v === '' || v == null) return '';
  if (typeof v === 'number') {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }
  const m = String(v).trim().match(/^(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})/);
  return m ? m[1] + '-' + pad(m[2]) + '-' + pad(m[3]) : '';
}

// 시트 값 → 'HH:MM' (빈 값이면 종일)
export function normTime(v) {
  if (v === '' || v == null) return '';
  if (typeof v === 'number') {
    const t = Math.round((v % 1) * 1440);
    return pad(Math.floor(t / 60)) + ':' + pad(t % 60);
  }
  const s = String(v).trim();
  const m = s.match(/^(오전|오후)?\s*(\d{1,2})\s*[:시]\s*(\d{2})?/);
  if (!m) return '';
  let h = +m[2];
  if (m[1] === '오후' && h < 12) h += 12;
  if (m[1] === '오전' && h === 12) h = 0;
  return pad(h) + ':' + pad(m[3] ? +m[3] : 0);
}

export const splitOwners = v => String(v || '').split(/[,،、/·\n]+/).map(s => s.trim()).filter(Boolean);

export function rowToEvent(r) {
  const g = i => (r[i] == null ? '' : r[i]);
  return {
    id: String(g(0)),
    date: normDate(g(1)),
    start: normTime(g(2)),
    end: normTime(g(3)),
    tag: String(g(4)).trim(),
    owners: splitOwners(g(5)),
    title: String(g(6)),
    place: String(g(7)),
    pri: String(g(8)) || '중',
    status: String(g(9)) || '확정',
    memo: String(g(10)),
    updatedAt: String(g(11))
  };
}

export function eventToRow(e) {
  return [e.id, e.date, e.start || '', e.end || '', e.tag, (e.owners || []).join(', '), e.title, e.place || '', e.pri || '중', e.status || '확정', e.memo || '', e.updatedAt];
}

// 클라이언트에서 받은 값 검사 — 문제가 있으면 메시지 문자열을 돌려줍니다.
export function validate(e) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date || '')) return '날짜를 확인해 주세요';
  if (!String(e.title || '').trim()) return '제목을 입력해 주세요';
  if (!TAGS.includes(e.tag)) return '구분을 골라 주세요';
  if (!Array.isArray(e.owners) || !e.owners.length) return '참석자를 한 명 이상 골라 주세요';
  const t = /^\d{2}:\d{2}$/;
  // 종료 시간은 비워도 됨 (예: 제출·마감은 마감 시각만)
  if (e.end && !e.start) return '시작 시간을 입력해 주세요';
  if (e.start && !t.test(e.start)) return '시작 시간을 확인해 주세요';
  if (e.end) {
    if (!t.test(e.end)) return '종료 시간을 확인해 주세요';
    if (e.end <= e.start) return '종료 시간이 시작 시간보다 늦어야 해요';
  }
  if (e.status && !STATUSES.includes(e.status)) return '상태 값을 확인해 주세요';
  if (e.pri && !PRIORITIES.includes(e.pri)) return '중요도 값을 확인해 주세요';
  if (String(e.title).length > 200 || String(e.memo || '').length > 2000) return '내용이 너무 길어요';
  return null;
}

export function clean(body) {
  const s = v => String(v == null ? '' : v).trim();
  return {
    date: s(body.date),
    start: s(body.start),
    end: s(body.end),
    tag: s(body.tag),
    owners: Array.isArray(body.owners) ? [...new Set(body.owners.map(s).filter(Boolean))] : [],
    title: s(body.title),
    place: s(body.place),
    pri: s(body.pri) || '중',
    status: s(body.status) || '확정',
    memo: s(body.memo)
  };
}

// ── 아카이브(기존 양식) → 화면용 일정 ──
// 머리글 이름으로 열을 찾습니다. (열 순서가 달라도, 자동 계산 열이 있어도 괜찮음)
export function archiveColumns(header) {
  const h = (header || []).map(v => String(v || '').replace(/\s/g, ''));
  const find = (test, fallback) => { const i = h.findIndex(test); return i >= 0 ? i : fallback; };
  return {
    date: find(x => x.startsWith('날짜'), 0),
    endDate: find(x => x.startsWith('종료일'), 1),
    time: find(x => x === '시간' || (x.startsWith('시간') && !x.startsWith('시간대')), 2),
    tag: find(x => x.startsWith('구분'), 3),
    title: find(x => x.startsWith('일정명') || x.startsWith('제목'), 4),
    place: find(x => x.startsWith('장소'), 5),
    owners: find(x => x.startsWith('참석자') || x.startsWith('담당'), 6),
    memo: find(x => x.startsWith('비고') || x.startsWith('메모'), 7)
  };
}

const ALL_WORDS = /전원|전체|모두/;

export function archiveRowsToEvents(rows) {
  if (!rows.length) return [];
  const looksLikeHeader = String(rows[0][0] || '').includes('날짜');
  const col = archiveColumns(looksLikeHeader ? rows[0] : null);
  const out = [];
  rows.forEach((r, i) => {
    if (looksLikeHeader && i === 0) return;
    const g = k => (r[col[k]] == null ? '' : r[col[k]]);
    const date = normDate(g('date'));
    const title = String(g('title')).trim();
    if (!date || !title) return;
    let endDate = normDate(g('endDate'));
    if (!endDate || endDate < date) endDate = date;
    const rawOwners = splitOwners(g('owners'));
    const owners = rawOwners.some(o => ALL_WORDS.test(o)) ? ['전체'] : rawOwners;
    const base = {
      tag: String(g('tag')).trim() || '기타',
      owners: owners.length ? owners : ['전체'],
      ownersRaw: String(g('owners')).trim(),
      title,
      place: String(g('place')).trim(),
      memo: String(g('memo')).trim(),
      start: normTime(g('time')),
      end: '',
      pri: '중',
      status: '완료',
      archived: true,
      updatedAt: ''
    };
    // 여러 날 일정은 시작일~종료일 매일 표시
    const days = [];
    for (let d = new Date(date + 'T00:00:00Z'); ; d.setUTCDate(d.getUTCDate() + 1)) {
      const s = d.toISOString().slice(0, 10);
      days.push(s);
      if (s >= endDate || days.length >= 62) break;
    }
    days.forEach((d, k) => out.push({
      ...base,
      id: 'arc-' + (i + 1) + (days.length > 1 ? '-' + (k + 1) : ''),
      date: d,
      span: days.length > 1 ? { day: k + 1, total: days.length, from: date, to: endDate } : null,
      start: days.length > 1 && k > 0 ? '' : base.start
    }));
  });
  return out;
}
