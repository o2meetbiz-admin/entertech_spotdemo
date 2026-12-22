// 구글시트 안의 Apps Script(웹 앱)를 호출합니다. 구글 클라우드·키 파일이 필요 없습니다.
export class HttpError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; }
}

export async function callScript(action, data = {}) {
  const url = process.env.APPS_SCRIPT_URL;
  const token = process.env.APPS_SCRIPT_TOKEN;
  if (!url || !token) throw new HttpError(500, 'APPS_SCRIPT_URL 또는 APPS_SCRIPT_TOKEN 환경변수가 설정되지 않았어요');
  let r;
  try {
    r = await fetch(url, {
      method: 'POST',
      // text/plain 으로 보내야 Apps Script가 바로 받습니다
      headers: { 'content-type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ token, action, ...data }),
      redirect: 'follow'
    });
  } catch {
    throw new HttpError(502, 'Apps Script에 연결하지 못했어요. 웹 앱 주소를 확인해 주세요');
  }
  const text = await r.text();
  let j;
  try { j = JSON.parse(text); }
  catch {
    throw new HttpError(502, 'Apps Script 응답을 읽을 수 없어요. 배포할 때 "액세스 권한: 모든 사용자"로 했는지, 웹 앱 주소가 /exec 로 끝나는지 확인해 주세요');
  }
  if (j && j.error) throw new HttpError(j.status || 502, j.error, j);
  return j;
}
