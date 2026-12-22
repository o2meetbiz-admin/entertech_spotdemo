/* ───────── 기본 도구 ───────── */
const $=s=>document.querySelector(s);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const iso=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const strip=d=>new Date(d.getFullYear(),d.getMonth(),d.getDate());
const addDays=(d,n)=>{const x=new Date(d);x.setDate(x.getDate()+n);return strip(x)};
const fromIso=s=>new Date(s+'T00:00:00');
const mins=t=>t?(+t.slice(0,2))*60+(+t.slice(3)):null;
const hhmm=m=>pad(Math.floor(m/60))+':'+pad(m%60);
const md=d=>(d.getMonth()+1)+'/'+d.getDate();
const DN=['월','화','수','목','금','토','일'],DK='일월화수목금토';
const isWE=i=>i>=5;
const store={get(k){try{return localStorage.getItem(k)}catch{return null}},set(k,v){try{localStorage.setItem(k,v)}catch{}}};
let today=strip(new Date());
const mondayOf=d=>addDays(d,-((d.getDay()+6)%7));

/* ───────── 구분(태그) ───────── */
const TAGS=[{k:'mt',n:'회의·미팅'},{k:'pt',n:'주요 PT'},{k:'dl',n:'제출·마감'},{k:'tr',n:'출장·행사'},{k:'co',n:'회사일정'},{k:'ab',n:'휴가'},{k:'cl',n:'클라이언트'}];
const MUST=['pt','dl','cl']; // 놓치면 안 되는 일정
const TAGK=Object.fromEntries(TAGS.map(t=>[t.n,t.k]));
const STATUSES=['확정','조율중','완료','취소'],PRIS=['상','중','하'];
function guessKey(tag){
  const t=String(tag||'');
  if(TAGK[t])return TAGK[t];
  if(/휴가|연차|반차|부재|병가|휴무/.test(t))return 'ab';
  if(/마감|제출|접수|기한/.test(t))return 'dl';
  if(/PT|피티|제안|발표|입찰|심사/i.test(t))return 'pt';
  if(/출장|행사|현장|운영|설치|답사|리허설|철수|전시/.test(t))return 'tr';
  if(/회사|전사|본부|워크숍|사내/.test(t))return 'co';
  if(/클라이언트|고객|외부|방문|상담/.test(t))return 'cl';
  return 'mt';
}

/* ───────── 상태 ───────── */
let MODE='loading';      // 'live' | 'demo'
let DATA=[],TEAM=[],MEMBERS=[],RANK={},RK={};
let CONF=new Set();
const st={week:0,view:store.get('wk_view')||'tl',cats:new Set(TAGS.map(t=>t.k)),member:'all'};
let ME=store.get('wk_me')||'';
let dates=[],wk=[],lastSync=null;

function setTeam(team){
  TEAM=team.filter(t=>t.name);
  MEMBERS=TEAM.map(t=>t.name);
  RANK=Object.fromEntries(TEAM.map((t,i)=>[t.name,i]));
  RK=Object.fromEntries(TEAM.map(t=>[t.name,t.rank]));
  if(ME&&!MEMBERS.includes(ME))ME='';
}
/* 시트 행 → 화면용: 전원이면 '전체', 아니면 직급 높은 순 */
function normalize(e){
  const x={...e};
  x.key=guessKey(x.tag);
  const p=(x.owners||[]).filter(o=>o&&o!=='전체');
  if((x.owners||[]).includes('전체')||(MEMBERS.length&&MEMBERS.every(m=>p.includes(m)))){x.owners=['전체'];x.all=true}
  else{x.owners=[...new Set(p)].sort((a,b)=>(RANK[a]??99)-(RANK[b]??99));x.all=false}
  return x;
}
const people=e=>e.owners.filter(o=>o!=='전체');
const ownersTxt=e=>e.all?'전체':e.owners.map(o=>o+(RK[o]?' '+RK[o]:'')).join(', ');
const byStart=(a,b)=>(a.date+(a.start||'00:00')).localeCompare(b.date+(b.start||'00:00'));
const dday=ds=>Math.round((fromIso(ds)-today)/86400000);
const timeLbl=e=>e.start?e.start:'종일';
const timeRng=e=>e.start?(e.end?e.start+'–'+e.end:e.start+(e.key==='dl'?' 마감':'')):(e.key==='dl'?'오늘 마감':'종일');
const endM=e=>e.end?mins(e.end):Math.min(mins(e.start)+60,1439);
const involves=(e,m)=>e.all||e.owners.includes(m);

function computeConf(){
  const s=new Set(),by={};
  const rng=e=>e.start?[mins(e.start),endM(e)]:[0,1440];
  DATA.filter(e=>e.status!=='취소'&&!e.archived).forEach(e=>{
    const ps=e.all?MEMBERS:people(e);
    ps.forEach(o=>{(by[o+'|'+e.date]=by[o+'|'+e.date]||[]).push(e)});
  });
  Object.values(by).forEach(l=>{for(let i=0;i<l.length;i++)for(let j=i+1;j<l.length;j++){
    const[a1,a2]=rng(l[i]),[b1,b2]=rng(l[j]);
    if(a1<b2&&b1<a2&&!['ab','dl'].includes(l[i].key)&&!['ab','dl'].includes(l[j].key)){s.add(l[i].id);s.add(l[j].id)}
  }});
  CONF=s;
}
const vis=e=>st.cats.has(e.key)&&(st.member==='all'||involves(e,st.member));
function compute(){
  today=strip(new Date());
  const mon=addDays(mondayOf(today),st.week*7);
  dates=[0,1,2,3,4,5,6].map(i=>addDays(mon,i));
  const set=new Set(dates.map(iso));
  wk=DATA.filter(e=>set.has(e.date)&&vis(e)&&e.status!=='취소').sort(byStart);
}

/* ───────── 서버 통신 ───────── */
class ApiErr extends Error{constructor(s,m,d){super(m);this.status=s;this.data=d}}
async function api(method,path,body){
  let r;
  try{r=await fetch(path,{method,credentials:'same-origin',headers:{'content-type':'application/json'},body:body?JSON.stringify(body):undefined})}
  catch{throw new ApiErr(0,'인터넷 연결을 확인해 주세요')}
  let j=null;try{j=await r.json()}catch{}
  if(r.status===401&&j&&j.error==='login'){showLogin();throw new ApiErr(401,'다시 로그인해 주세요')}
  if(!r.ok||!j)throw new ApiErr(r.status,(j&&j.error)||'요청에 실패했어요',j);
  return j;
}
async function load(silent){
  if(MODE==='demo')return;
  try{
    const j=await api('GET','/api/events');
    MODE='live';
    setTeam(j.team||[]);
    DATA=(j.events||[]).concat(j.archive||[]).map(normalize);
    lastSync=new Date();
    applyMode();render();
  }catch(err){
    if(err.status===401)return;
    if(!silent)toast(err.message,true);
  }
}
async function boot(){
  let r=null,j=null;
  try{r=await fetch('/api/events',{credentials:'same-origin'});try{j=await r.json()}catch{}}catch{}
  if(r&&r.status===401&&j&&j.error==='login'){MODE='live';applyMode();showLogin();return}
  if(r&&r.ok&&j&&Array.isArray(j.events)){MODE='live';setTeam(j.team||[]);DATA=j.events.concat(j.archive||[]).map(normalize);lastSync=new Date();applyMode();render();return}
  if(r&&j&&j.error){MODE='live';applyMode();$('#board').innerHTML='<div class="loading">'+esc(j.error)+'</div>';return}
  startDemo();
}
function applyMode(){
  const demo=MODE==='demo';
  $('#demo').classList.toggle('on',demo);
  $('#modepill').hidden=!demo;
  $('#logout').hidden=demo;
  $('#foot-src').textContent=demo?'체험 모드 · 샘플 데이터예요':'구글시트에 저장된 일정을 보여드리고 있어요';
}

/* ───────── 로그인 ───────── */
function showLogin(){$('#login').classList.add('open');setTimeout(()=>$('#pw').focus(),50)}
$('#loginform').addEventListener('submit',async e=>{
  e.preventDefault();
  const btn=$('#loginbtn');btn.disabled=true;$('#loginerr').textContent='';
  try{
    await api('POST','/api/login',{password:$('#pw').value});
    $('#login').classList.remove('open');$('#pw').value='';
    await load();
  }catch(err){$('#loginerr').textContent=err.status===401?'비밀번호가 맞지 않아요':err.message}
  btn.disabled=false;
});
$('#logout').onclick=async()=>{try{await api('DELETE','/api/login')}catch{}location.reload()};

/* ───────── 저장 동작 (실서버 / 체험 모드 공통) ───────── */
const payload=e=>({date:e.date,start:e.start||'',end:e.end||'',tag:e.tag,owners:e.all?['전체']:e.owners,title:e.title,place:e.place||'',pri:e.pri||'중',status:e.status||'확정',memo:e.memo||''});
const replace=(id,e)=>{const i=DATA.findIndex(x=>x.id===id);if(i>=0)DATA[i]=e};
const rid=()=>Math.random().toString(36).slice(2,10);

async function createEvent(v){
  if(MODE==='demo'){DATA.push(normalize({...v,id:rid(),updatedAt:new Date().toISOString()}));render();toast('등록했어요 (체험 모드라 저장되지는 않아요)');return true}
  try{const j=await api('POST','/api/events',v);DATA.push(normalize(j.event));render();toast('등록했어요');return true}
  catch(err){if(err.status!==401)toast(err.message,true);return false}
}
async function updateEvent(id,patch,{quiet}={}){
  const old=DATA.find(x=>x.id===id);if(!old||old.archived)return false;
  const next=normalize({...old,...patch});
  replace(id,{...next,_saving:true});render();
  if(MODE==='demo'){replace(id,{...next,updatedAt:new Date().toISOString()});render();if(!quiet)toast('수정했어요 (체험 모드)');return true}
  try{
    const j=await api('PATCH','/api/events?id='+encodeURIComponent(id),{...payload(next),baseUpdatedAt:old.updatedAt});
    replace(id,normalize(j.event));render();toast(quiet?'옮겼어요':'수정했어요');return true;
  }catch(err){
    if(err.status===409&&err.data&&err.data.event)replace(id,normalize(err.data.event));
    else if(err.status===404)DATA=DATA.filter(x=>x.id!==id);
    else replace(id,old);
    render();if(err.status!==401)toast(err.message,true);return false;
  }
}
async function deleteEvent(id){
  const old=DATA.find(x=>x.id===id);if(!old||old.archived)return false;
  DATA=DATA.filter(x=>x.id!==id);render();
  if(MODE==='demo'){toast('삭제했어요 (체험 모드)');return true}
  try{await api('DELETE','/api/events?id='+encodeURIComponent(id)+'&base='+encodeURIComponent(old.updatedAt||''));toast('삭제했어요');return true}
  catch(err){
    if(err.status===404){toast('이미 삭제된 일정이에요');return true}
    if(err.status===409&&err.data&&err.data.event)DATA.push(normalize(err.data.event));else DATA.push(old);
    render();if(err.status!==401)toast(err.message,true);return false;
  }
}

/* ───────── 상단 · 필터 ───────── */
function renderHead(){
  const mon=dates[0],sun=dates[6],thu=addDays(mon,3);
  $('#weeklbl').textContent=md(mon)+' – '+md(sun);
  $('#weekttl').innerHTML=(thu.getMonth()+1)+'월 '+Math.ceil(thu.getDate()/7)+'주차 <span>일정</span>';
  $('#today-label').textContent='· '+(today.getMonth()+1)+'월 '+today.getDate()+'일 ('+DK[today.getDay()]+')';
  document.querySelectorAll('#viewseg button').forEach(b=>b.classList.toggle('on',b.dataset.v===st.view));
  $('#foot-sync').textContent=lastSync?'마지막으로 불러온 시각 '+pad(lastSync.getHours())+':'+pad(lastSync.getMinutes()):'';
}
function buildFilters(){
  $('#filters').innerHTML=TAGS.map(t=>'<button class="fl t-'+t.k+'" data-cat="'+t.k+'"><i></i>'+t.n+'</button>').join('')+
    '<span class="fsep"></span><select id="member" aria-label="담당자"></select><button class="fl me" id="me">내 일정만</button>';
}
function syncFilters(){
  document.querySelectorAll('.fl[data-cat]').forEach(b=>b.classList.toggle('off',!st.cats.has(b.dataset.cat)));
  const sel=$('#member');
  const html='<option value="all">담당자 전체</option>'+MEMBERS.map(m=>'<option value="'+esc(m)+'">'+esc(m)+(RK[m]?' '+esc(RK[m]):'')+'</option>').join('');
  if(sel.dataset.h!==html){sel.innerHTML=html;sel.dataset.h=html}
  if(st.member!=='all'&&!MEMBERS.includes(st.member))st.member='all';
  sel.value=st.member;
  $('#me').classList.toggle('on',!!ME&&st.member===ME);
  $('#me').textContent=ME?'내 일정만 · '+ME:'내 일정만';
}

/* ───────── 핵심 수치 ───────── */
function renderFacts(){
  const real=wk.filter(e=>e.key!=='ab');
  const cnt=k=>wk.filter(e=>e.key===k).length;
  const now=new Date(),nowM=now.getHours()*60+now.getMinutes();
  const td=DATA.filter(e=>e.date===iso(today)&&e.status!=='취소'&&(st.member==='all'||involves(e,st.member)));
  const tdReal=td.filter(e=>e.key!=='ab').sort(byStart);
  const abNames=[...new Set(td.filter(e=>e.key==='ab').flatMap(e=>e.all?['전체']:e.owners))];
  const ongoing=tdReal.find(e=>e.start&&mins(e.start)<=nowM&&nowM<endM(e));
  const nextT=tdReal.find(e=>e.start&&mins(e.start)>nowM);
  const nextMust=DATA.filter(e=>(e.key==='pt'||e.key==='dl')&&e.status!=='취소'&&!e.archived&&(e.date>iso(today)||(e.date===iso(today)&&(!e.start||mins(e.start)>=nowM)))).sort(byStart)[0];
  const stats=[
    {n:real.length,u:'건',k:'이번 주 일정'},
    {n:cnt('pt'),u:'건',k:'주요 PT',c:'pt'},
    {n:cnt('dl'),u:'건',k:'제출·마감',c:'dl'},
    {n:cnt('cl'),u:'건',k:'클라이언트',c:'cl'},
    {n:abNames.length,u:'명',k:'오늘 휴가'+(abNames.length?' · '+abNames.join(', '):'')},
    {n:nextMust?(dday(nextMust.date)===0?'D-Day':'D-'+dday(nextMust.date)):'—',u:'',k:nextMust?'다음 '+nextMust.tag+' · '+nextMust.title:'다음 PT·마감',c:nextMust?nextMust.key:'pt'}
  ];
  const f=ongoing||nextT;
  const lbl=ongoing?'지금 진행 중':(nextT?'오늘 다음 일정':'오늘');
  const val=f?f.start+' '+f.title:(tdReal.length?'오늘 일정은 모두 끝났어요':'오늘은 일정이 없어요');
  const sub=f?(ownersTxt(f)+(f.place?' · '+f.place:'')):'오늘 일정 '+tdReal.length+'건';
  $('#facts').innerHTML=stats.map(x=>'<div class="stat'+(x.c?' t-'+x.c:'')+'"><div class="n">'+x.n+(x.u?'<small>'+x.u+'</small>':'')+'</div><div class="k">'+(x.c?'<i></i>':'')+esc(x.k)+'</div></div>').join('')+
    '<div class="now"><div class="k"><b></b>'+lbl+'</div><div class="v">'+esc(val)+'</div><div class="s">'+esc(sub)+'</div></div>';
}

/* ───────── 일정 블록 ───────── */
function ev(e,mode,rowKey,style){
  const c=CONF.has(e.id),tent=e.status==='조율중',done=e.status==='완료'&&!e.archived;
  const cls='ev t-'+e.key+(tent?' tent':'')+(e._saving?' saving':'')+(e.archived?' arc':'');
  const arcB=e.archived?'<span class="badge">보관</span>'+(e.span?'<span class="badge">'+e.span.day+'/'+e.span.total+'일차</span>':''):'';
  const attrs=' data-id="'+esc(e.id)+'" draggable="'+(e.archived?'false':'true')+'"'+(rowKey!=null?' data-row="'+esc(rowKey)+'"':'')+(style?' style="'+style+'"':'');
  if(mode==='time'){
    const ps=people(e),pp=e.all?'전체':(ps.length>1?ps[0]+' 외 '+(ps.length-1)+'명':(ps[0]||''));
    return '<button class="'+cls+'"'+attrs+'><div class="m"><i></i><b>'+timeRng(e)+'</b>'+arcB+(tent?'<span class="badge">조율중</span>':'')+(done?'<span class="badge">완료</span>':'')+(c?'<span class="warn">▲ 겹침</span>':'')+'</div>'+
      '<div class="tt">'+esc(e.title)+'</div><div class="pl">'+esc(pp)+(e.memo?'<span class="memotag" data-tip="'+esc('메모\n'+e.memo)+'">메모</span>':'')+'</div></button>';
  }
  let chips='';
  if(e.all&&rowKey!=='전체')chips='<em class="all">전체</em>';
  else if(!e.all)chips=people(e).filter(x=>x!==rowKey).map(x=>'<em>'+esc(x)+'</em>').join('');
  return '<button class="'+cls+'"'+attrs+'>'+
    '<div class="m"><i></i><b>'+timeRng(e)+'</b><span>'+esc(e.tag)+'</span>'+arcB+(tent?'<span class="badge">조율중</span>':'')+(done?'<span class="badge">완료</span>':'')+'</div>'+
    (c?'<div class="m" style="margin-top:2px"><span class="warn">▲ 다른 일정과 겹쳐요</span></div>':'')+
    '<div class="tt">'+esc(e.title)+'</div>'+(e.place?'<div class="pl">'+esc(e.place)+'</div>':'')+
    (e.memo?'<div class="memo">'+esc(e.memo)+'</div>':'')+
    (chips?'<div class="with"><span>함께</span>'+chips+'</div>':'')+'</button>';
}
function hdHTML(d,i,ti,extra){
  const t=iso(d)===ti;
  return '<div class="hd'+(t?' today':'')+(isWE(i)?' we':'')+'">'+DN[i]+'<span>'+md(d)+(extra||'')+'</span>'+(t?'<em>오늘</em>':'')+'</div>';
}

/* ───────── 팀원별 ───────── */
function renderBoard(){
  if(!MEMBERS.length&&!DATA.length){$('#board').innerHTML='<div class="loading">시트의 \'팀원\' 탭에 팀원을 먼저 적어 주세요</div>';return}
  const ds=dates.map(iso),ti=iso(today);
  if(st.view!=='tl')return renderTime(ds,ti);
  const rows=[{k:'전체',l:'전체',cls:'co'}].concat(MEMBERS.filter(m=>st.member==='all'||st.member===m).map(m=>({k:m,l:m,r:RK[m]})));
  // 팀원 탭에 없는 이름으로 적힌 일정도 놓치지 않도록
  const extra=[...new Set(wk.flatMap(e=>e.all?[]:people(e)).filter(p=>!MEMBERS.includes(p)))];
  extra.forEach(p=>{if(st.member==='all')rows.push({k:p,l:p,r:'팀원 탭에 없음'})});
  let h='<div class="tl"><div class="hd" style="padding-left:18px">팀원</div>'+dates.map((d,i)=>hdHTML(d,i,ti)).join('');
  rows.forEach(r=>{
    const n=wk.filter(e=>(r.k==='전체'?e.all:(!e.all&&e.owners.includes(r.k)))&&e.key!=='ab').length;
    h+='<div class="rn '+(r.cls||'')+'"><b>'+esc(r.l)+(r.r?'<em>'+esc(r.r)+'</em>':'')+'</b><small>'+(r.k==='전체'?'모두 참여':'이번 주 '+n+'건')+'</small></div>';
    ds.forEach((d,i)=>{
      const l=wk.filter(e=>e.date===d&&(r.k==='전체'?e.all:(!e.all&&e.owners.includes(r.k))));
      h+='<div class="cell can-add'+(d===ti?' today':'')+(isWE(i)?' we':'')+'" data-date="'+d+'" data-row="'+esc(r.k)+'">'+l.map(e=>ev(e,'row',r.k)).join('')+'</div>';
    });
  });
  $('#board').innerHTML=h+'</div>';
}

/* ───────── 요일별 · 시간대 ───────── */
const PX=1.25;
let grid={s0:540,s1:1140};
function renderTime(ds,ti){
  const timed=wk.filter(e=>e.start);
  let s0=9*60,s1=19*60;
  timed.forEach(e=>{s0=Math.min(s0,Math.floor(mins(e.start)/60)*60);s1=Math.max(s1,Math.ceil(endM(e)/60)*60)});
  grid={s0,s1};
  const H=(s1-s0)*PX;
  let h='<div class="tg" style="--hh:'+(60*PX)+'px"><div class="tg-row"><div class="hd"></div>'+dates.map((d,i)=>hdHTML(d,i,ti,' · '+wk.filter(e=>e.date===ds[i]&&e.key!=='ab').length+'건')).join('')+'</div>';
  h+='<div class="tg-row tg-ad"><div>종일</div>'+ds.map(d=>'<div class="can-add" data-date="'+d+'" data-allday="1">'+wk.filter(e=>e.date===d&&!e.start).map(e=>ev(e,'time')).join('')+'</div>').join('')+'</div>';
  h+='<div class="tg-row"><div class="tg-times" style="height:'+H+'px">';
  for(let t=s0+60;t<s1;t+=60)h+='<span style="top:'+((t-s0)*PX)+'px">'+pad(t/60)+':00</span>';
  h+='</div>';
  const now=new Date(),nowM=now.getHours()*60+now.getMinutes();
  ds.forEach((d,i)=>{
    const l=timed.filter(e=>e.date===d).sort((a,b)=>mins(a.start)-mins(b.start)||endM(b)-endM(a));
    const groups=[];let g=null,gEnd=-1;
    l.forEach(e=>{if(!g||mins(e.start)>=gEnd){g=[];groups.push(g);gEnd=-1}g.push(e);gEnd=Math.max(gEnd,endM(e))});
    let col='<div class="tg-col'+(d===ti?' today':'')+(isWE(i)?' we':'')+'" data-date="'+d+'" style="height:'+H+'px">';
    groups.forEach(gr=>{
      const lanes=[],lane={};
      gr.forEach(e=>{let k=lanes.findIndex(end=>end<=mins(e.start));if(k<0){k=lanes.length;lanes.push(0)}lanes[k]=endM(e);lane[e.id]=k});
      const n=lanes.length;
      gr.forEach(e=>{
        const top=(mins(e.start)-s0)*PX,ht=Math.max(22,(endM(e)-mins(e.start))*PX-3);
        col+=ev(e,'time',null,'top:'+(top+1)+'px;min-height:'+ht+'px;left:calc('+(lane[e.id]*100/n)+'% + 3px);width:calc('+(100/n)+'% - 6px)');
      });
    });
    if(d===ti&&nowM>s0&&nowM<s1)col+='<div class="nowline" style="top:'+((nowM-s0)*PX)+'px"></div>';
    h+=col+'</div>';
  });
  $('#board').innerHTML=h+'</div></div>';
}

/* ───────── 아래 목록 · 차트 ───────── */
function li(e,owner){
  const n=dday(e.date),d=fromIso(e.date);
  return '<div class="li t-'+e.key+'" data-id="'+esc(e.id)+'"><div class="d'+(n<=2?' near':'')+'">'+(n===0?'D-Day':'D-'+n)+'<small>'+md(d)+' '+DK[d.getDay()]+'</small></div>'+
    '<div><div class="t">'+esc(e.title)+'</div><div class="x"><i></i><span>'+esc(e.tag)+' · '+timeLbl(e)+'</span>'+(owner?'<span>'+esc(e.all?'전체':e.owners.join(', '))+'</span>':'')+'</div></div></div>';
}
function renderSide(){
  const up=DATA.filter(e=>e.date>=iso(today)&&e.status!=='취소').sort(byStart);
  const co=up.filter(e=>e.key==='co').slice(0,5),pc=up.filter(e=>MUST.includes(e.key)).slice(0,5);
  const empty='<div class="empty">아직 잡힌 일정이 없어요</div>';
  $('#side-co').innerHTML=co.length?co.map(e=>li(e,false)).join(''):empty;
  $('#side-up').innerHTML=pc.length?pc.map(e=>li(e,true)).join(''):empty;
}
function renderMix(){
  const keys=['mt','pt','cl','tr','co','dl'],nm=Object.fromEntries(TAGS.map(t=>[t.k,t.n]));
  const cnt=keys.map(k=>wk.filter(e=>e.key===k).length),tot=cnt.reduce((a,b)=>a+b,0);
  let h='<div class="tot">이번 주 일정<b>'+tot+'</b>건</div><div class="sbar">'+(tot?keys.map((k,i)=>cnt[i]?'<i class="t-'+k+'" style="flex:'+cnt[i]+'" data-tip="'+nm[k]+' '+cnt[i]+'건"></i>':'').join(''):'<i style="flex:1;background:var(--h0)"></i>')+'</div>';
  keys.forEach((k,i)=>{h+='<div class="lg t-'+k+'"><i></i><span>'+nm[k]+'</span><b>'+cnt[i]+'</b><s>'+(tot?Math.round(cnt[i]/tot*100):0)+'%</s></div>'});
  $('#mix').innerHTML=h;
  $('#mix-sub').textContent=md(dates[0])+' – '+md(dates[6]);
}
function renderHeat(){
  const ms=MEMBERS.filter(m=>st.member==='all'||st.member===m),ds=dates.map(iso);
  let h='<div class="hm"><div></div>'+DN.map(d=>'<div class="hl">'+d+'</div>').join('');
  ms.forEach(m=>{
    h+='<div class="hn">'+esc(m)+'</div>';
    ds.forEach(d=>{
      const l=wk.filter(e=>e.date===d&&e.key!=='ab'&&involves(e,m)),n=l.length,v=Math.min(n,4);
      h+='<div class="hc" style="background:var(--h'+v+');color:var(--t'+v+')" data-tip="'+esc(m+' · '+d.slice(5).replace('-','/')+'\n'+(n?l.map(e=>timeLbl(e)+' '+e.title).join('\n'):'비어 있어요'))+'">'+n+'</div>';
    });
  });
  h+='</div><div class="hscale">여유'+[0,1,2,3,4].map(i=>'<i style="background:var(--h'+i+')"></i>').join('')+'바쁨</div>';
  $('#heat').innerHTML=h;
}
function renderTrend(){
  const mon=dates[0];
  const weeks=[...Array(8)].map((_,i)=>addDays(mon,(i-7)*7));
  const vals=weeks.map(w=>{const a=iso(w),b=iso(addDays(w,6));return DATA.filter(e=>e.date>=a&&e.date<=b&&e.key!=='ab'&&e.status!=='취소').length});
  const labels=weeks.map(md);
  const W=360,H=215,L=26,B=24,T=16,bw=26,max=Math.max(8,...vals)+4,pw=(W-L)/8,y=v=>H-B-(H-B-T)*v/max;
  const top=Math.max(...vals);
  let s='<svg viewBox="0 0 '+W+' '+H+'" width="100%" role="img" aria-label="최근 8주 주간 일정 건수">';
  [0,.5,1].forEach(f=>{const v=Math.round(max*f),yy=y(v);s+='<line x1="'+L+'" x2="'+W+'" y1="'+yy+'" y2="'+yy+'" stroke="var(--line)"/><text x="'+(L-6)+'" y="'+(yy+4)+'" text-anchor="end" font-size="10.5" fill="var(--ink3)">'+v+'</text>'});
  vals.forEach((v,i)=>{
    const x=L+pw*i+(pw-bw)/2,tp=y(v),h=H-B-tp,r=Math.min(3,h/2),last=i===7;
    if(v>0)s+='<path d="M'+x+' '+(H-B)+'V'+(tp+r)+'Q'+x+' '+tp+' '+(x+r)+' '+tp+'H'+(x+bw-r)+'Q'+(x+bw)+' '+tp+' '+(x+bw)+' '+(tp+r)+'V'+(H-B)+'Z" fill="'+(last?'var(--c-co)':'var(--bar)')+'" data-tip="'+labels[i]+' 주 · '+v+'건"/>';
    if(last||(v===top&&v>0))s+='<text x="'+(x+bw/2)+'" y="'+(tp-5)+'" text-anchor="middle" font-size="11.5" font-weight="700" fill="var(--ink)">'+v+'</text>';
    s+='<text x="'+(x+bw/2)+'" y="'+(H-7)+'" text-anchor="middle" font-size="10.5" fill="'+(last?'var(--ink)':'var(--ink3)')+'" font-weight="'+(last?700:400)+'">'+labels[i]+'</text>';
  });
  s+='<line x1="'+L+'" x2="'+W+'" y1="'+(H-B)+'" y2="'+(H-B)+'" stroke="var(--ink3)" stroke-opacity=".5"/></svg>';
  $('#trend').innerHTML=s;
}
function render(){
  if(MODE==='loading')return;
  computeConf();compute();renderHead();syncFilters();renderFacts();renderBoard();renderSide();renderMix();renderHeat();renderTrend();
}

/* ───────── 오른쪽 패널: 상세 · 등록 · 수정 ───────── */
let drawerOpen=false;
function openPanel(html,cls){
  const dr=$('#drawer');dr.className='drawer open '+(cls||'');dr.setAttribute('aria-hidden','false');dr.innerHTML=html;
  $('#scrim').classList.add('open');drawerOpen=true;
}
function closeDrawer(){$('#drawer').classList.remove('open');$('#scrim').classList.remove('open');$('#drawer').setAttribute('aria-hidden','true');drawerOpen=false}

function openDetail(id){
  const e=DATA.find(x=>x.id===id);if(!e)return;
  if(e.archived)return openArchived(e);
  const d=fromIso(e.date);
  openPanel('<div class="dtop"><span class="kind"><i></i>'+esc(e.tag)+(e.status!=='확정'?' · '+esc(e.status):'')+'</span><button class="ghost" data-act="close" style="height:30px">닫기</button></div><h2>'+esc(e.title)+'</h2><dl>'+
    '<dt>일시</dt><dd>'+(d.getMonth()+1)+'월 '+d.getDate()+'일 ('+DK[d.getDay()]+') '+timeRng(e)+'</dd>'+
    '<dt>참석자</dt><dd>'+esc(ownersTxt(e))+(people(e).length>1?' <span style="color:var(--ink3)">('+people(e).length+'명)</span>':'')+'</dd>'+
    '<dt>장소</dt><dd>'+esc(e.place||'-')+'</dd>'+
    '<dt>중요도</dt><dd>'+esc(e.pri||'중')+'</dd>'+
    '<dt>상태</dt><dd>'+esc(e.status||'확정')+'</dd>'+
    (e.memo?'<dt>메모</dt><dd style="white-space:pre-wrap">'+esc(e.memo)+'</dd>':'')+
    (CONF.has(e.id)?'<dt>확인</dt><dd class="wn">▲ 같은 시간에 다른 일정이 있어요. 한번 확인해 주세요</dd>':'')+'</dl>'+
    '<div class="dacts"><button class="primary" data-act="edit" data-id="'+esc(e.id)+'">수정하기</button><span style="flex:1"></span><button class="danger" data-act="del" data-id="'+esc(e.id)+'">삭제</button></div>','t-'+e.key);
}

function openArchived(e){
  const fmt=s=>{const d=fromIso(s);return (d.getMonth()+1)+'월 '+d.getDate()+'일 ('+DK[d.getDay()]+')'};
  const when=e.span?fmt(e.span.from)+' – '+fmt(e.span.to)+' ('+e.span.total+'일)':fmt(e.date)+' '+timeRng(e);
  openPanel('<div class="dtop"><span class="kind"><i></i>'+esc(e.tag)+' · 보관된 과거 일정</span><button class="ghost" data-act="close" style="height:30px">닫기</button></div><h2>'+esc(e.title)+'</h2><dl>'+
    '<dt>일시</dt><dd>'+esc(when)+'</dd>'+
    '<dt>참석자</dt><dd>'+esc(e.ownersRaw||ownersTxt(e))+'</dd>'+
    '<dt>장소</dt><dd>'+esc(e.place||'-')+'</dd>'+
    (e.memo?'<dt>비고</dt><dd style="white-space:pre-wrap">'+esc(e.memo)+'</dd>':'')+'</dl>'+
    '<p style="margin:20px 0 0;font-size:12.5px;color:var(--ink3);line-height:1.6">구글시트 \'아카이브\' 탭에서 가져온 일정이라 여기서는 보기만 할 수 있어요. 고치려면 시트의 \'아카이브\' 탭에서 바꿔 주세요.</p>','t-'+e.key);
}
function openForm(init){
  const e=init.id?DATA.find(x=>x.id===init.id):null;
  const v=e?{...e,owners:e.all?['전체']:[...e.owners]}:{date:init.date||iso(today),start:init.start??'10:00',end:init.end??'11:00',tag:init.tag||'회의·미팅',owners:init.owners||(ME?[ME]:[]),title:'',place:'',pri:'중',status:'확정',memo:''};
  const allday=!v.start;
  const tagChips=TAGS.map(t=>'<button type="button" class="chip t-'+t.k+(v.tag===t.n?' on':'')+'" data-tag="'+t.n+'"><i></i>'+t.n+'</button>').join('');
  const ownerChips='<button type="button" class="chip all'+(v.owners.includes('전체')?' on':'')+'" data-owner="전체">전체 <small>모두 참여</small></button>'+
    MEMBERS.map(m=>'<button type="button" class="chip'+(v.owners.includes(m)?' on':'')+'" data-owner="'+esc(m)+'">'+esc(m)+(RK[m]?' <small>'+esc(RK[m])+'</small>':'')+'</button>').join('');
  openPanel('<div class="dtop"><span class="kind">'+(e?'일정 수정':'새 일정')+'</span><button class="ghost" data-act="close" style="height:30px">닫기</button></div>'+
    '<form class="fm" id="evform" novalidate>'+
    '<label>제목<input type="text" name="title" maxlength="200" value="'+esc(v.title)+'" placeholder="예: ○○진흥원 입찰 PT" required></label>'+
    '<label>구분<div class="chips" id="tagchips">'+tagChips+'</div></label>'+
    '<div class="row3"><label>날짜<input type="date" name="date" value="'+esc(v.date)+'" required></label>'+
    '<label>시작<input type="time" name="start" step="900" value="'+esc(v.start||'10:00')+'"'+(allday?' disabled':'')+'></label>'+
    '<label>종료<input type="time" name="end" step="900" value="'+esc(e?(v.end||''):(v.end??'11:00'))+'"'+(allday?' disabled':'')+'></label></div>'+
    '<label class="toggle"><input type="checkbox" name="allday"'+(allday?' checked':'')+'>종일 (시간 없음)</label>'+
    '<p style="margin:-8px 0 0;font-size:12px;color:var(--ink3)">제출·마감처럼 끝나는 시간이 없으면 종료 칸을 비워 두세요</p>'+
    '<label>참석자 <span style="color:var(--ink3);font-weight:400">직급 순서는 자동으로 정렬돼요</span><div class="chips" id="ownerchips">'+ownerChips+'</div></label>'+
    '<label>장소<input type="text" name="place" maxlength="120" value="'+esc(v.place||'')+'" placeholder="예: 본사 대회의실, 온라인(Zoom)"></label>'+
    '<div class="row2"><label>중요도<select name="pri">'+PRIS.map(p=>'<option'+(p===(v.pri||'중')?' selected':'')+'>'+p+'</option>').join('')+'</select></label>'+
    '<label>상태<select name="status">'+STATUSES.map(p=>'<option'+(p===(v.status||'확정')?' selected':'')+'>'+p+'</option>').join('')+'</select></label></div>'+
    '<label>메모<textarea name="memo" maxlength="2000" placeholder="필요한 내용을 적어 두세요">'+esc(v.memo||'')+'</textarea></label>'+
    '<div class="err" id="formerr"></div>'+
    '<div class="acts"><button class="primary" type="submit" id="savebtn">'+(e?'저장':'등록')+'</button><button class="ghost" type="button" data-act="close">취소</button><span class="sp"></span>'+(e?'<button class="danger" type="button" data-act="del" data-id="'+esc(e.id)+'">삭제</button>':'')+'</div>'+
    '</form>');
  const f=$('#evform');
  f.dataset.id=e?e.id:'';
  f.dataset.tag=v.tag;
  setTimeout(()=>{if(!e)f.title.focus()},60);
}
function readForm(f){
  const owners=[...f.querySelectorAll('#ownerchips .chip.on')].map(b=>b.dataset.owner);
  const allday=f.allday.checked;
  return {title:f.title.value.trim(),tag:f.dataset.tag,date:f.date.value,start:allday?'':f.start.value,end:allday?'':f.end.value,
    owners:owners.includes('전체')?['전체']:owners,place:f.place.value.trim(),pri:f.pri.value,status:f.status.value,memo:f.memo.value.trim()};
}
function checkForm(v){
  if(!v.title)return '제목을 입력해 주세요';
  if(!v.date)return '날짜를 골라 주세요';
  if(!v.owners.length)return '참석자를 한 명 이상 골라 주세요';
  if(v.end&&!v.start)return '시작 시간을 입력해 주세요';
  if(v.start&&v.end&&v.end<=v.start)return '종료 시간이 시작 시간보다 늦어야 해요';
  return null;
}
document.addEventListener('submit',async e=>{
  if(e.target.id!=='evform')return;
  e.preventDefault();
  const f=e.target,v=readForm(f),err=checkForm(v);
  if(err){$('#formerr').textContent=err;return}
  const btn=$('#savebtn');btn.disabled=true;btn.textContent='저장하는 중…';
  const ok=f.dataset.id?await updateEvent(f.dataset.id,v):await createEvent(v);
  if(ok)closeDrawer();else{btn.disabled=false;btn.textContent=f.dataset.id?'저장':'등록'}
});
document.addEventListener('change',e=>{
  if(e.target.name==='allday'){const f=e.target.form;f.start.disabled=f.end.disabled=e.target.checked}
  if(e.target.name==='start'&&e.target.form&&e.target.form.id==='evform'){
    const f=e.target.form;const s=mins(f.start.value),en=mins(f.end.value);
    if(s!=null&&en!=null&&en<=s)f.end.value=hhmm(Math.min(s+60,23*60+45));
  }
});

function openPickMe(){
  openPanel('<div class="dtop"><span class="kind">내 이름 고르기</span><button class="ghost" data-act="close" style="height:30px">닫기</button></div><h2>누구신가요?</h2>'+
    '<p style="margin:0;color:var(--ink2);font-size:13px">이 브라우저에서 기억해 두고, 새 일정을 만들 때 참석자로 먼저 넣어 드려요.</p><div class="pick">'+
    MEMBERS.map(m=>'<button data-me="'+esc(m)+'">'+esc(m)+'<small>'+esc(RK[m]||'')+'</small></button>').join('')+'</div>');
}

/* ───────── 클릭 ───────── */
let delArm=null;
document.addEventListener('click',async e=>{
  const t=e.target;
  const act=t.closest('[data-act]');
  if(act){
    const a=act.dataset.act;
    if(a==='close'){closeDrawer();return}
    if(a==='edit'){openForm({id:act.dataset.id});return}
    if(a==='del'){
      if(delArm!==act){delArm=act;act.classList.add('confirm');act.textContent='한 번 더 누르면 삭제';setTimeout(()=>{if(delArm===act){delArm=null;act.classList.remove('confirm');act.textContent='삭제'}},3500);return}
      delArm=null;act.disabled=true;if(await deleteEvent(act.dataset.id))closeDrawer();else act.disabled=false;return;
    }
  }
  if(t.closest('#tagchips .chip')){const b=t.closest('.chip');document.querySelectorAll('#tagchips .chip').forEach(x=>x.classList.toggle('on',x===b));$('#evform').dataset.tag=b.dataset.tag;if(b.dataset.tag==='제출·마감'){const f=$('#evform');if(!f.allday.checked){f.end.value='';if(!f.start.value)f.start.value='18:00'}}return}
  if(t.closest('#ownerchips .chip')){
    const b=t.closest('.chip'),all=b.dataset.owner==='전체';
    b.classList.toggle('on');
    if(all&&b.classList.contains('on'))document.querySelectorAll('#ownerchips .chip:not(.all)').forEach(x=>x.classList.remove('on'));
    if(!all)document.querySelector('#ownerchips .chip.all').classList.remove('on');
    return;
  }
  const pm=t.closest('[data-me]');if(pm){ME=pm.dataset.me;store.set('wk_me',ME);st.member=ME;closeDrawer();render();return}
  if(t.closest('#drawer'))return;
  if(drawerOpen&&(t.id==='scrim')){closeDrawer();return}
  const evb=t.closest('.ev[data-id],.li[data-id]');
  if(evb){openDetail(evb.dataset.id);return}
  // 빈 칸 → 바로 등록
  const cell=t.closest('.cell[data-date]');
  if(cell&&t===cell){openForm({date:cell.dataset.date,owners:cell.dataset.row==='전체'?['전체']:[cell.dataset.row]});return}
  const ad=t.closest('.tg-ad>div[data-date]');
  if(ad&&t===ad){openForm({date:ad.dataset.date,start:'',end:''});return}
  const col=t.closest('.tg-col[data-date]');
  if(col&&t===col){
    const y=e.clientY-col.getBoundingClientRect().top;
    const s=Math.max(0,Math.min(23*60,grid.s0+Math.floor(y/PX/30)*30));
    openForm({date:col.dataset.date,start:hhmm(s),end:hhmm(Math.min(s+60,23*60+45))});return;
  }
});
$('#addbtn').onclick=()=>openForm({});
$('#prev').onclick=()=>{st.week--;render()};
$('#next').onclick=()=>{st.week++;render()};
$('#thisweek').onclick=()=>{st.week=0;render()};
$('#viewseg').onclick=e=>{const b=e.target.closest('button');if(b){st.view=b.dataset.v;store.set('wk_view',st.view);render()}};
function themeLbl(){const t=document.documentElement.dataset.theme||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');$('#themebtn').textContent=t==='dark'?'라이트':'다크';return t}
$('#themebtn').onclick=()=>{const t=themeLbl()==='dark'?'light':'dark';document.documentElement.dataset.theme=t;store.set('wk_theme',t);themeLbl()};
buildFilters();
$('#filters').addEventListener('click',e=>{
  const c=e.target.closest('.fl[data-cat]');
  if(c){const k=c.dataset.cat;st.cats.has(k)?st.cats.delete(k):st.cats.add(k);render();return}
  if(e.target.closest('#me')){if(!ME){openPickMe();return}st.member=st.member===ME?'all':ME;render()}
});
$('#filters').addEventListener('change',e=>{if(e.target.id==='member'){st.member=e.target.value;render()}});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeDrawer()});

/* ───────── 드래그 & 드롭 ───────── */
let drag=null,ghost=null;
document.addEventListener('dragstart',e=>{
  const b=e.target.closest&&e.target.closest('.ev[data-id]');if(!b||b.getAttribute('draggable')!=='true')return;
  const r=b.getBoundingClientRect();
  drag={id:b.dataset.id,row:b.dataset.row??null,grabY:e.clientY-r.top};
  b.classList.add('dragging');
  try{e.dataTransfer.setData('text/plain',b.dataset.id);e.dataTransfer.effectAllowed='move'}catch{}
  tip.style.display='none';
});
document.addEventListener('dragend',()=>{document.querySelectorAll('.dragging,.drop').forEach(x=>x.classList.remove('dragging','drop'));if(ghost){ghost.remove();ghost=null}drag=null});
const dropTarget=t=>t.closest&&t.closest('.cell[data-date],.tg-col[data-date],.tg-ad>div[data-date]');
function slotStart(col,clientY){
  const y=clientY-col.getBoundingClientRect().top-(drag?drag.grabY:0);
  return Math.max(0,Math.min(24*60-15,grid.s0+Math.round(y/PX/15)*15));
}
document.addEventListener('dragover',e=>{
  if(!drag)return;const z=dropTarget(e.target);if(!z)return;
  e.preventDefault();try{e.dataTransfer.dropEffect='move'}catch{}
  document.querySelectorAll('.drop').forEach(x=>{if(x!==z)x.classList.remove('drop')});z.classList.add('drop');
  if(z.classList.contains('tg-col')){
    const ev0=DATA.find(x=>x.id===drag.id);const dur=ev0&&ev0.start?endM(ev0)-mins(ev0.start):60;
    const s=slotStart(z,e.clientY);
    if(!ghost){ghost=document.createElement('div');ghost.className='ghost-slot'}
    if(ghost.parentNode!==z)z.appendChild(ghost);
    ghost.style.top=((s-grid.s0)*PX)+'px';ghost.style.height=Math.max(20,dur*PX-3)+'px';ghost.textContent=ev0&&ev0.start&&!ev0.end?hhmm(s):hhmm(s)+'–'+hhmm(Math.min(s+dur,24*60-1));
  }else if(ghost){ghost.remove();ghost=null}
});
document.addEventListener('dragleave',e=>{const z=dropTarget(e.target);if(z&&!z.contains(e.relatedTarget))z.classList.remove('drop')});
document.addEventListener('drop',e=>{
  if(!drag)return;const z=dropTarget(e.target);if(!z)return;
  e.preventDefault();
  const d=drag;const old=DATA.find(x=>x.id===d.id);
  document.querySelectorAll('.drop').forEach(x=>x.classList.remove('drop'));if(ghost){ghost.remove();ghost=null}
  if(!old)return;
  const patch={date:z.dataset.date};
  if(z.classList.contains('cell')){
    const to=z.dataset.row,from=d.row;
    if(to&&from&&to!==from){
      if(to==='전체')patch.owners=['전체'];
      else if(from==='전체'||old.all)patch.owners=[to];
      else patch.owners=[...new Set(old.owners.map(o=>o===from?to:o))];
    }
  }else if(z.dataset.allday){patch.start='';patch.end=''}
  else{
    const dur=old.start?endM(old)-mins(old.start):60;
    const s=slotStart(z,e.clientY);
    patch.start=hhmm(s);patch.end=old.start&&!old.end?'':hhmm(Math.min(s+dur,24*60-1));
  }
  const same=patch.date===old.date&&(patch.start===undefined||patch.start===old.start)&&(patch.end===undefined||patch.end===old.end)&&!patch.owners;
  if(same)return;
  if(patch.owners)patch.owners=patch.owners.includes('전체')?['전체']:patch.owners;
  updateEvent(d.id,{...patch,owners:patch.owners||(old.all?['전체']:old.owners)},{quiet:true});
});

/* ───────── 알림 · 툴팁 ───────── */
let toastT=null;
function toast(msg,bad){const t=$('#toast');t.textContent=msg;t.classList.toggle('bad',!!bad);t.classList.add('show');clearTimeout(toastT);toastT=setTimeout(()=>t.classList.remove('show'),bad?4200:2200)}
const tip=$('#tip');
document.addEventListener('mouseover',e=>{
  if(drag)return;
  const v=e.target.closest('.ev[data-id]');
  document.querySelectorAll('.ev.linked').forEach(x=>x.classList.remove('linked'));
  if(v){const same=document.querySelectorAll('.ev[data-id="'+CSS.escape(v.dataset.id)+'"]');if(same.length>1)same.forEach(x=>x.classList.add('linked'))}
  const t=e.target.closest('[data-tip]');if(t){tip.innerHTML=esc(t.dataset.tip).replace(/\n/g,'<br>');tip.style.display='block'}
});
document.addEventListener('mousemove',e=>{if(tip.style.display==='block'){tip.style.left=Math.min(e.clientX+14,innerWidth-270)+'px';tip.style.top=(e.clientY+16)+'px'}});
document.addEventListener('mouseout',e=>{if(e.target.closest('[data-tip]'))tip.style.display='none'});

/* ───────── 자동 새로고침 (1분마다, 편집 중이 아닐 때) ───────── */
setInterval(()=>{if(MODE==='live'&&!drawerOpen&&!drag&&document.visibilityState==='visible'&&!$('#login').classList.contains('open'))load(true)},60000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&MODE==='live'&&!drawerOpen)load(true)});

/* ───────── 체험 모드 (구글시트 연결 전 미리보기) ───────── */
function startDemo(){
  MODE='demo';
  setTeam([{name:'박지훈',rank:'팀장'},{name:'솔월',rank:'차장'},{name:'이서연',rank:'과장'},{name:'최유나',rank:'대리'},{name:'정하늘',rank:'대리'},{name:'한도윤',rank:'사원'}]);
  const mon=mondayOf(today);
  const E=(off,s,en,tag,owners,title,place,pri,status,memo)=>({id:rid(),date:iso(addDays(mon,off)),start:s,end:en,tag,owners,title,place,pri,status,memo,updatedAt:''});
  DATA=[
    E(-21,'10:00','11:00','회사일정',['전체'],'주간 전체 회의','본사 회의실','중','완료',''),
    E(-18,'14:00','16:00','주요 PT',['솔월','박지훈'],'입찰 PT','○○진흥원','상','완료',''),
    E(-14,'10:00','11:00','회사일정',['전체'],'주간 전체 회의','본사 회의실','중','완료',''),
    E(-12,'14:00','15:00','클라이언트',['이서연'],'솔루션 데모','C사','중','완료',''),
    E(-10,'09:00','18:00','출장·행사',['정하늘','한도윤'],'행사 현장 운영','현장','상','완료',''),
    E(-7,'10:00','11:00','회사일정',['전체'],'주간 전체 회의','본사 회의실','중','완료',''),
    E(-6,'14:00','15:30','클라이언트',['이서연'],'솔루션 데모','C사','중','완료',''),
    E(-4,'14:00','16:00','주요 PT',['솔월','박지훈'],'입찰 PT','○○진흥원','상','완료',''),
    E(-3,'09:00','18:00','출장·행사',['정하늘','한도윤'],'행사 현장 운영','현장','상','완료',''),
    E(0,'09:30','10:30','회사일정',['전체'],'주간 전체 회의','본사 회의실','중','확정','주간 업무 공유'),
    E(0,'11:00','12:00','클라이언트',['박지훈'],'A사 킥오프 미팅','A사 본사','중','확정',''),
    E(0,'14:00','16:00','주요 PT',['이서연','솔월'],'○○진흥원 입찰 PT 리허설','본사 대회의실','상','확정','발표 20분 + Q&A 리허설'),
    E(0,'','','휴가',['최유나'],'연차','','하','확정',''),
    E(1,'10:00','11:00','클라이언트',['솔월'],'공공기관 구매상담 후속 미팅 (○○공단 담당자 면담)','○○공단','중','확정',''),
    E(1,'10:30','11:30','클라이언트',['솔월'],'B사 행사 운영 협의','온라인(Zoom)','중','확정',''),
    E(1,'14:00','15:00','회의·미팅',['이서연','한도윤'],'솔루션 개선 회의','본사 소회의실','중','확정',''),
    E(1,'15:00','17:00','출장·행사',['한도윤','정하늘'],'행사장 사전 답사','킨텍스','중','확정',''),
    E(1,'16:30','17:30','클라이언트',['한도윤','정하늘','최유나','이서연','솔월','박지훈'],'파트너사 합동 킥오프','파트너사 회의실','중','확정','팀 전원 참석'),
    E(2,'09:00','13:00','휴가',['최유나'],'오전 반차','','하','확정',''),
    E(2,'10:00','12:00','출장·행사',['정하늘'],'현장 설치 리허설','코엑스','중','확정',''),
    E(2,'14:00','17:00','주요 PT',['이서연','솔월','박지훈'],'해외 공동관 입찰 PT','○○진흥원','상','확정','제출본 최종 확인 필수'),
    E(2,'17:00','18:00','회사일정',['전체'],'12월 사업계획 공유','본사 대회의실','중','확정',''),
    E(3,'09:00','18:00','출장·행사',['정하늘','한도윤'],'해외 박람회 현장 운영','현장','상','확정',''),
    E(3,'11:00','12:00','클라이언트',['솔월'],'○○원 행사 결과 보고','○○원','중','확정',''),
    E(3,'13:30','15:00','클라이언트',['박지훈'],'솔루션 파트너 제휴 미팅','파트너사','중','조율중',''),
    E(3,'18:00','','제출·마감',['솔월','최유나'],'○○센터 입찰 제안서 제출 마감','나라장터','상','확정','PDF 1부 + 가격제안서 별도'),
    E(4,'10:00','11:00','회사일정',['전체'],'주간 회고','본사 회의실','중','확정',''),
    E(4,'15:00','16:30','주요 PT',['최유나','솔월'],'○○센터 입찰 PT','○○센터','상','조율중','시간 확정 대기'),
    E(5,'10:00','18:00','출장·행사',['정하늘','솔월','한도윤'],'주말 페스티벌 현장 운영','DDP','상','확정',''),
    E(6,'13:00','15:00','출장·행사',['한도윤'],'현장 철수 및 정리','DDP','중','확정',''),
    E(8,'14:00','15:00','클라이언트',['이서연','박지훈'],'D사 투자포럼 최종 점검','D사','중','확정',''),
    E(8,'17:00','','제출·마감',['이서연'],'D사 투자포럼 결과보고서 제출','이메일','중','확정',''),
    E(9,'10:00','12:00','주요 PT',['솔월','한도윤'],'창업 오디션 운영 입찰 PT','○○센터','상','확정',''),
    E(14,'10:00','17:00','회사일정',['전체'],'연말 팀 워크숍','외부 장소','중','확정',''),
    E(15,'14:00','16:00','주요 PT',['박지훈','솔월'],'콘텐츠 페스티벌 운영 입찰 PT','○○원','상','확정',''),
    E(18,'11:00','12:00','회사일정',['전체'],'신년 계획 발표','본사','중','확정','')
  ];
  const A=(off,endOff,time,tag,owners,title,place,memo,i)=>({id:'arc-demo-'+i,date:iso(addDays(mon,off)),start:time,end:'',tag,owners:/전원/.test(owners)?['전체']:owners.split(/,\s*/),ownersRaw:owners,title,place,memo,pri:'중',status:'완료',archived:true,updatedAt:''});
  const arc=[
    A(-28,null,'10:30','회의·미팅','담당자1, 본부 전원','본부 주간회의','','',1),
    A(-27,null,'14:00','클라이언트','솔월','○○공단 사업 설명 미팅','○○공단','자료 3부 지참',2),
    A(-26,-24,'','출장·행사','정하늘, 한도윤','부산 박람회 현장 운영','벡스코','숙소: 해운대',3),
    A(-25,null,'','휴가','최유나','연차','','',4),
    A(-23,null,'15:00','주요 PT','박지훈, 솔월','○○원 용역 제안 발표','○○원','',5)
  ];
  arc.forEach(a=>{
    if(a.memo==='숙소: 해운대'){ // 여러 날 일정 예시
      const from=a.date,n=3;for(let k=0;k<n;k++)DATA.push({...a,id:a.id+'-'+(k+1),date:iso(addDays(fromIso(from),k)),start:'',span:{day:k+1,total:n,from,to:iso(addDays(fromIso(from),n-1))}});
    }else DATA.push(a);
  });
  DATA=DATA.map(normalize);
  applyMode();render();
}

/* ───────── 시작 ───────── */
(function(){const t=store.get('wk_theme');if(t)document.documentElement.dataset.theme=t;themeLbl()})();
boot();
