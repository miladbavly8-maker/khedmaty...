const API_URL='https://script.google.com/macros/s/AKfycbz3tDVK85BnGkqcIxAtn8j9p3sIjcQ0snBERxmVWjivZJUxhrn-tav44251QmXaYpkhgw/exec';
const PK='visitation_people_v1',LK='visitation_log_v1',TK='visitation_tasks_v1',DK='visitation_done_v1',AK='visitation_admins_v1',PRK='visitation_profiles_v1',AC='visitation_accounts_v1',CYCLE=60;
let people=[],log=[],tasks=[],done=[],hold=0;
const PH='visitation_photos_v1';let photos=[],photosAt=0;
const NK='visitation_notes_v1';let notes=[];
const $=id=>document.getElementById(id);
const esc=s=>{const d=document.createElement('div');d.textContent=s==null?'':s;return d.innerHTML};
const attr=s=>String(s).replace(/"/g,'&quot;');
const uid=()=>'p_'+Date.now()+'_'+Math.random().toString(36).slice(2,8);
const days=d=>Math.floor((Date.now()-new Date(d))/864e5);
const fmt=d=>new Date(d).toLocaleDateString('ar-EG',{year:'numeric',month:'long',day:'numeric'});
const isDue=p=>!p.lastVisit||days(p.lastVisit)>=CYCLE;

/* اتصال جوجل شيت + الحساب */
let TOKEN=localStorage.getItem('fdk_token')||'',ME=null,mode='login';
let jsonpSeq=0,usePost=true;
function jsonp(body){
  return new Promise((resolve,reject)=>{
    const cb='fdk_jsonp_'+Date.now()+'_'+(++jsonpSeq);
    const script=document.createElement('script');
    let done=false;
    const cleanup=()=>{if(done)return;done=true;delete window[cb];script.remove();clearTimeout(timer)};
    const timer=setTimeout(()=>{cleanup();reject(new Error('net'))},25000);
    window[cb]=data=>{cleanup();resolve(data)};
    script.onerror=()=>{cleanup();reject(new Error('net'))};
    const payload=encodeURIComponent(JSON.stringify({token:TOKEN,...body}));
    script.src=API_URL+'?b='+payload+'&callback='+cb+'&_='+Date.now();
    document.head.appendChild(script);
  });
}
/* الطريقة الأساسية: POST بنص عادي (من غير preflight) */
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function postJSON(body,retry=1){
  const ctl=new AbortController(),t=setTimeout(()=>ctl.abort(),30000);
  let txt;
  try{
    const r=await fetch(API_URL,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({token:TOKEN,...body}),signal:ctl.signal,redirect:'follow'});
    txt=await r.text();
  }catch(e){
    clearTimeout(t);
    if(retry>0){await sleep(700);return postJSON(body,retry-1)}
    throw new Error('net');
  }
  clearTimeout(t);
  try{return JSON.parse(txt)}catch(e){throw new Error('bad')}
}
const authChk=d=>{if(d&&d.error==='auth'){logout(true);throw 0}return d};
let netFails=0,postRetryAt=0;
async function call(body){
  if(!usePost&&Date.now()>postRetryAt)usePost=true; /* نجرّب POST تاني بعد دقيقتين */
  if(usePost){
    try{const d=authChk(await postJSON(body));netFails=0;return d}
    catch(e){
      if(!e||e.message!=='net')throw e;
      if(++netFails>=2){usePost=false;postRetryAt=Date.now()+120000;netFails=0}
    }
  }
  let d;
  try{d=await jsonp(body)}catch(e){throw new Error('net')}
  return authChk(d);
}
const netMsg=e=>e&&e.message==='bad'?'السيرفر رجّع رد غلط. اعمل Deploy جديد لـ Code.gs واختار Who has access: Anyone':'تعذّر الاتصال بالسيرفر. اتأكد من النت ومن رابط API ومن إن النشر Anyone';
const saved={}; /* آخر نسخة معروفة من السيرفر — عشان منبعتش حاجة ماتغيّرتش */
async function apiGet(k){const d=await call({action:'get',key:k});if(d&&d.error)throw new Error(d.error);if(d&&d.value)saved[k]=d.value;return d&&d.value?JSON.parse(d.value):[]}
/* طلب واحد بيجيب كل المفاتيح (لو السيرفر قديم بيرجع لطلبات متوازية) */
async function apiGetAll(keys){
  try{
    const d=await call({action:'getAll',keys});
    if(d&&d.values){
      const out={};
      keys.forEach(k=>{const raw=d.values[k];if(raw){saved[k]=raw;try{out[k]=JSON.parse(raw)}catch(e){}}else out[k]=[]});
      return out;
    }
  }catch(e){if(e===0)throw e}
  const rs=await Promise.allSettled(keys.map(apiGet));
  if(rs.every(r=>r.status==='rejected'))throw new Error('net');
  const out={};rs.forEach((r,i)=>{if(r.status==='fulfilled')out[keys[i]]=r.value});
  return out;
}
async function apiSet(k,v){
  const raw=JSON.stringify(v);
  if(saved[k]===raw)return;
  if(usePost){
    try{
      const d=authChk(await postJSON({action:'set',key:k,value:raw}));
      if(d&&d.success===true){saved[k]=raw;return}
      throw new Error((d&&d.error)||'تعذّر حفظ البيانات');
    }catch(e){if(!e||e.message!=='net')throw e;usePost=false;postRetryAt=Date.now()+120000}
  }
  const size=1200,total=Math.max(1,Math.ceil(raw.length/size));
  for(let part=0;part<total;part++){
    const d=await call({action:'setChunk',key:k,part,total,value:raw.slice(part*size,(part+1)*size)});
    if(!d||d.success!==true)throw new Error((d&&d.error)||'تعذّر حفظ البيانات');
  }
  saved[k]=raw;
}
/* كاش محلي: الصفحة تفتح فوراً بآخر بيانات، والتحديث بيحصل في الخلفية */
const CK='fdk_cache_v1';
function cacheSave(){try{localStorage.setItem(CK,JSON.stringify({people,log,tasks,done,admins,profiles,accts,photos}))}catch(e){}}
function cacheLoad(){
  try{
    const c=JSON.parse(localStorage.getItem(CK)||'null');if(!c)return false;
    const a=x=>Array.isArray(x)?x:[];
    people=a(c.people);log=a(c.log);tasks=a(c.tasks);done=a(c.done);admins=a(c.admins);profiles=a(c.profiles);accts=a(c.accts);photos=a(c.photos);
    return true;
  }catch(e){return false}
}
const authUI=s=>{$('auth').style.display=s?'flex':'none';$('a_msg').textContent=''};
const LBL={login:'دخول',signup:'إنشاء حساب',forgot:'ابعتلي كود الاسترجاع',reset:'غيّر كلمة السر'};
function setMode(m){
  mode=m;
  const show=(id,v)=>$(id).style.display=v?'block':'none';
  show('f_name',m==='signup');show('f_bday',m==='signup');show('f_user',true);show('f_code',m==='reset');show('f_pass',m!=='forgot');
  $('a_pass').autocomplete=m==='login'?'current-password':'new-password';
  $('a_passlbl').textContent=m==='reset'?'كلمة السر الجديدة':'كلمة السر';
  $('a_ok').textContent=LBL[m];$('a_msg').textContent='';
  show('a_forgot',m==='login');show('a_back',m==='forgot'||m==='reset');
  $('atabs').style.display=(m==='login'||m==='signup')?'flex':'none';
  document.querySelectorAll('.atab').forEach(b=>b.classList.toggle('on',b.dataset.m===m));
}
function afterLogin(){try{localStorage.setItem('fdk_me',JSON.stringify(ME))}catch(e){}authUI(false);$('logoutBtn').textContent='🚪 خروج ('+ME.name+')';}
async function doAuth(){
  const u=$('a_user').value.trim().toLowerCase(),p=$('a_pass').value,n=$('a_name').value.trim(),c=$('a_code').value.trim(),bd=$('a_bday').value;
  if(!/^[a-z0-9._+-]+@gmail\.com$/.test(u))return toast('اكتب إيميل جيميل صحيح (example@gmail.com)',1);
  const btn=$('a_ok');
  if(btn.disabled)return;
  if(mode==='forgot'){
    btn.disabled=true;btn.textContent='جاري الإرسال...';
    try{const d=await call({action:'forgot',username:u});
      if(d.error)return toast(d.error,1);
      toast(d.message||'اتبعت الكود');setMode('reset')}
    catch(e){toast(netMsg(e),1)}
    finally{btn.disabled=false;btn.textContent=LBL[mode]}
    return;
  }
  if(!p||(mode==='signup'&&!n)||(mode==='reset'&&!c))return toast('كمّل كل الخانات',1);
  if(mode!=='login'&&p.length<6)return toast('كلمة السر لازم تبقى 6 حروف أو أكتر',1);
  if(mode==='signup'&&(!/^\d{4}-\d{2}-\d{2}$/.test(bd)||bd<'1930-01-01'||bd>ymd(new Date())))return toast('اكتب تاريخ ميلادك صح — ده مطلوب',1);
  btn.disabled=true;btn.textContent='جاري التنفيذ...';
  try{
    const d=await call({action:mode,username:u,password:p,name:n,code:c,birthdate:mode==='signup'?bd:undefined});
    if(d.error)return toast(d.error,1);
    if(mode==='reset'){$('a_pass').value='';$('a_code').value='';setMode('login');return toast('اتغيّرت كلمة السر، سجّل دخول 👍')}
    TOKEN=d.token;ME=d;if(mode==='signup'&&!ME.birthdate)ME.birthdate=bd;try{localStorage.setItem('fdk_token',TOKEN)}catch(e){}
    $('a_pass').value='';afterLogin();load();toast('أهلاً بيك يا '+d.name+' 👋');
  }catch(e){toast(netMsg(e),1)}
  finally{btn.disabled=false;btn.textContent=LBL[mode]}
}
function logout(silent){
  TOKEN='';ME=null;try{localStorage.removeItem('fdk_token');localStorage.removeItem('fdk_me');localStorage.removeItem(CK)}catch(e){}
  people=[];log=[];tasks=[];done=[];admins=[];profiles=[];accts=[];photos=[];notes=[];regDone=false;adminsLoaded=false;refresh();authUI(true);if(!silent)toast('تم تسجيل الخروج');
}
async function boot(){
  if(!TOKEN)return authUI(true);
  let cached=false;
  try{const c=JSON.parse(localStorage.getItem('fdk_me')||'null');if(c&&c.name){ME=c;cached=true;afterLogin();if(cacheLoad())refresh();load()}}catch(e){}
  for(let i=0;i<4;i++){
    try{
      const d=await call({action:'me'});
      if(d.error)throw new Error('srv');
      ME=d;afterLogin();if(!cached)load();return;
    }catch(e){
      if(!TOKEN)return; /* اتعمل خروج فعلاً (السيرفر قال التوكن غلط) */
      await new Promise(r=>setTimeout(r,2500));
    }
  }
  $('conn').style.display='block';
}
async function loadUsers(){
  if(!isAdmin())return;
  try{const d=await call({action:'users',adminPass:ADMIN_CODE});
    if(d.users)$('n_to').innerHTML='<option value="all">الكل</option>'+d.users.map(u=>`<option value="${attr(u.username)}">${esc(u.name)}</option>`).join('')}catch(e){}
}
async function sendNote(){
  const m=$('n_msg').value.trim();
  if(!isAdmin())return toast('ده للأدمن بس 🛡️',1);
  if(!m)return toast('اكتب الرسالة',1);
  const btn=$('sendBtn');btn.disabled=true;
  try{const d=await call({action:'notify',adminPass:ADMIN_CODE,title:'خدمتي',message:m,to:$('n_to').value});
    d.error?toast(d.error,1):(toast('🔔 اتبعت لـ '+d.sent+' شخص — إشعار تليفون: '+(d.pushed||0)+' جهاز'),$('n_msg').value='',load())}
  catch(e){toast('تعذّر الإرسال',1)}
  finally{btn.disabled=false}
}

async function persist(){hold=Date.now()+90000;try{await Promise.all([apiSet(PK,people),apiSet(LK,log)]);cacheSave()}finally{hold=Date.now()+8000}}

/* واجهة */
let tt;
function toast(msg,err){const am=$('a_msg');if($('auth').style.display!=='none'){am.textContent=msg;am.className='amsg'+(err?' err':'')}const t=$('toast');t.className=(err?'err ':'')+'show';t.textContent=msg;clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('show'),3200)}
function modal(h){$('mbody').innerHTML=h;$('mov').classList.add('on')}
function closeM(){$('mov').classList.remove('on')}
$('mov').addEventListener('click',e=>{if(e.target.id==='mov')closeM()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeM();side(false)}});
function side(o){$('side').classList.toggle('open',o);$('shade').classList.toggle('on',o)}
$('menuBtn').onclick=()=>side(!$('side').classList.contains('open'));
$('shade').onclick=()=>side(false);
function go(s){
  if((s==='notify'||s==='accts'||s==='stats')&&!isAdmin())s='home';
  document.querySelectorAll('.sec').forEach(x=>x.classList.toggle('on',x.id==='s-'+s));
  document.querySelectorAll('.nav').forEach(x=>x.classList.toggle('on',x.dataset.s===s||(s==='bibtext'&&x.dataset.s==='bible')));
  if(s==='notify')loadUsers();
  try{localStorage.setItem('fdk_sec',s)}catch(e){}
  side(false);window.scrollTo({top:0,behavior:'smooth'});
  if(s==='stats')renderStats();if(s==='accts'){renderAccts();pullAccts()}if(s==='tasks')renderTasks();if(s==='prof')renderProfile();if(s==='garden')renderGarden();if(s==='form'){months();renderForm()}if(s==='bible'&&window.bibleInit)bibleInit()
}
document.querySelectorAll('.nav').forEach(b=>b.onclick=()=>go(b.dataset.s));
$('startBtn').onclick=()=>go('reg');
$('addPBtn').onclick=()=>adminOnly(()=>personForm(null));
$('addTBtn').onclick=()=>adminOnly(addTaskForm);

/* ===== الأدمن (بديل كلمات السر) ===== */
const ADMIN_CODE='افقتدني@@'; /* الكود السري اللي بيخلّي الحساب أدمن — غيّره براحتك */
let admins=[],profiles=[],accts=[];
const myId=()=>ME?String(ME.username||ME.user||ME.email||ME.name):'';
const myIds=()=>{if(!ME)return [];const l=[ME.username,ME.user,ME.email].filter(Boolean).map(x=>String(x).toLowerCase());const i=myId();if(i)l.push(i.toLowerCase());return [...new Set(l)]};
let adminsLoaded=false;
/* علامة محلية بتخلّي الأدمن ثابت بعد الريلود وتسجيل الخروج: p = لسه ما اتأكدش على السيرفر، c = متأكد */
const admFlag=()=>{try{for(const i of myIds()){const v=localStorage.getItem('fdk_adm_'+i);if(v)return v}}catch(e){}return ''};
const setAdmFlag=v=>{try{myIds().forEach(i=>v?localStorage.setItem('fdk_adm_'+i,v):localStorage.removeItem('fdk_adm_'+i))}catch(e){}};
const isAdmin=()=>{if(!ME)return false;const ids=myIds();if(admins.some(a=>ids.includes(String(a.id).toLowerCase())))return true;const f=admFlag();return f==='p'||(f==='c'&&!adminsLoaded)};
const adminOnly=fn=>isAdmin()?fn():toast('ده للأدمن بس 🛡️',1);
/* أي عملية للأدمن بس: لو مش أدمن بيطلب الكود مرة واحدة، ولو صح الحساب بيبقى أدمن على طول */
function guard(fn){
  if(isAdmin())return fn();
  if(!ME)return toast('سجّل دخول الأول',1);
  modal(`<h2>🛡️ للأدمن بس</h2><p style="text-align:center;color:var(--soft);margin-top:0">لو معاك كلمة السر اكتبها وحسابك هيبقى أدمن على طول، ومش هيطلب منك تاني.</p><div class="f"><label>كلمة السر</label><input type="password" id="pw" autofocus></div><div class="acts"><button class="btn ghost" onclick="closeM()">إلغاء</button><button class="btn" id="pwok">تأكيد</button></div>`);
  const go2=()=>{if($('pw').value===ADMIN_CODE){closeM();becomeAdmin();fn()}else{toast('كلمة السر غلط، جرّب تاني',1);$('pw').value=''}};
  $('pwok').onclick=go2;$('pw').onkeydown=e=>{if(e.key==='Enter')go2()};
}
function becomeAdmin(){
  const en={id:myId(),name:ME.name,date:new Date().toISOString()};
  setAdmFlag('p');
  if(!admins.some(a=>a.id===en.id))admins=[...admins,en];
  refresh();toast('🛡️ حسابك بقى أدمن');
  pushAdmin(en);
}
function pushAdmin(en){
  if(!admins.some(a=>a.id===en.id))admins=[...admins,en];
  return mutate(AK,c=>c.some(a=>a.id===en.id)?c:[...c,en]).then(()=>setAdmFlag('c')).catch(()=>{});
}
function syncAdmin(){
  if(!ME||!adminsLoaded)return;
  const ids=myIds(),f=admFlag(),inSrv=admins.some(a=>ids.includes(String(a.id).toLowerCase()));
  if(inSrv){if(f!=='c')setAdmFlag('c')}
  else if(f==='p')pushAdmin({id:myId(),name:ME.name,date:new Date().toISOString()});
  else if(f==='c'){setAdmFlag('');refresh()}
}
function adminPanel(){
  if(!isAdmin())return closeM();
  modal(`<h2>🛡️ الأدمن</h2><p style="text-align:center;color:var(--soft);margin-top:0">أي أدمن يقدر يشيل أدمن تاني أو يتنازل عن صلاحيته.</p>
  ${admins.map(a=>`<div class="dl" style="display:flex;justify-content:space-between;align-items:center;gap:8px"><span>🛡️ ${esc(a.name)}${a.id===myId()?' (أنا)':''}<small>من ${fmt(a.date)}</small></span><button class="btn red" style="padding:6px 14px" data-rm="${attr(a.id)}">${a.id===myId()?'تنازل':'إزالة'}</button></div>`).join('')}
  <div class="ttl" style="margin:14px 0 8px"><h3>أدوات الأدمن</h3></div>
  <div class="acts" style="flex-wrap:wrap"><button class="btn" id="ap_p">➕ إضافة فرد</button><button class="btn" id="ap_t">➕ إضافة مهمة</button></div>
  <div class="acts" style="flex-wrap:wrap"><button class="btn" id="ap_n">🔔 إشعارات</button><button class="btn" id="ap_a">👥 الحسابات</button></div>
  <div class="acts"><button class="btn ghost" onclick="closeM()">إغلاق</button></div>`);
  $('ap_p').onclick=()=>{closeM();personForm(null)};
  $('ap_t').onclick=()=>{closeM();addTaskForm()};
  $('ap_n').onclick=()=>{closeM();go('notify')};
  $('ap_a').onclick=()=>{closeM();go('accts')};
  document.querySelectorAll('#mbody [data-rm]').forEach(b=>b.onclick=()=>rmAdmin(b.dataset.rm));
}
function rmAdmin(id){
  if(!isAdmin())return;
  if(id===myId()&&admins.length<2)return toast('لازم يفضل أدمن واحد على الأقل',1);
  const old=admins,self=id===myId();admins=admins.filter(a=>a.id!==id);if(self)setAdmFlag('');refresh();
  toast(self?'اتنازلت عن الأدمن':'اتشال الأدمن');
  adminPanel();
  mutate(AK,c=>c.filter(a=>a.id!==id)).catch(()=>{admins=old;if(self)setAdmFlag('c');refresh();toast('تعذّر الحفظ — حاول تاني',1)});
}
$('lockBtn').onclick=()=>guard(adminPanel);
function upLock(){
  const b=$('lockBtn'),a=isAdmin();b.classList.toggle('un',a);b.textContent=a?'🛡️ لوحة الأدمن':'🛡️ أنا أدمن';
  document.querySelectorAll('.nav[data-s="accts"],.nav[data-s="stats"]').forEach(x=>x.style.display=a?'':'none');
  document.querySelectorAll('.adm-only').forEach(x=>x.style.display=a?'':'none');
  if(!a&&['notify','accts','stats'].some(s=>$('s-'+s).classList.contains('on')))go('home');
}

/* البطاقات */
function card(p,i){
  const due=isDue(p);
  const rk=typeof i==='number'?`<span class="rk">${i+1}</span>`:'';
  const wd0=p.lastVisit?days(p.lastVisit):null,wcl=wd0===null||wd0>=120?'w3':wd0>=75?'w2':'w1';
  const wait=due?`<div class="wait ${wcl}">⏱ ${wd0===null?'لسه ما اتفتقدش خالص':'بقاله '+wd0+' يوم من آخر افتقاد'}</div>`:'';
  const stat=due?`<button class="visit" onclick="visitM('${p.id}')">✓ سجّل الافتقاد</button>`:
   `<div class="ok">✓ تمت الزيارة <em>${fmt(p.lastVisit)}</em>${p.lastServant?`<br>بواسطة: ${esc(p.lastServant)}`:''}<br>متبقٍ ${CYCLE-days(p.lastVisit)} يوم</div>`;
  return `<div class="pc ${due?'':'done'}" id="r-${p.id}">
    <h3><span>${rk}${esc(p.name)}</span>${p.stage?`<span class="stg">${esc(p.stage)}</span>`:''}</h3>
    <p>📞 ${esc(p.phone||'—')}${p.phone2?' / '+esc(p.phone2):''}</p>
    <p>📍 ${esc(p.address||'—')}</p>
    <p>⛪ أب الاعتراف: ${esc(p.area||'—')} ${p.link?`&nbsp;<a class="map" href="${attr(p.link)}" target="_blank" rel="noopener">فتح الموقع</a>`:''}</p>
    ${wait}<div class="row">${stat}<div>
      <button class="ic" title="التفاصيل" onclick="info('${p.id}')">ℹ️</button>
      ${isAdmin()?`<button class="ic" title="تعديل" onclick="personForm('${p.id}')">✎</button><button class="ic" title="حذف" onclick="del('${p.id}')">🗑</button>`:''}
    </div></div></div>`;
}
function render(){
  const q=$('q').value.trim().toLowerCase();
  const f=people.filter(p=>!q||p.name.toLowerCase().includes(q)||(p.phone||'').includes(q)||(p.phone2||'').includes(q)||(p.area||'').toLowerCase().includes(q));
  const t=p=>p.lastVisit?new Date(p.lastVisit).getTime():0;
  const c0=p=>p.created?new Date(p.created).getTime():0;const pend=f.filter(isDue).sort((a,b)=>t(a)-t(b)||c0(a)-c0(b)),done=f.filter(p=>!isDue(p)).sort((a,b)=>t(a)-t(b));
  $('pc').textContent=pend.length;$('dc').textContent=done.length;
  $('gp').innerHTML=pend.length?pend.map(card).join(''):`<div class="empty"><b>مفيش حد محتاج افتقاد دلوقتي 🎉</b>كل اللي عندك اتعمل لهم افتقاد في الموعد</div>`;
  $('gd').innerHTML=done.length?done.map(card).join(''):`<div class="empty">لسه محدّش اتعمله افتقاد</div>`;
  if(!people.length)$('gp').innerHTML=`<div class="empty"><b>لا يوجد أحد بعد</b>ابدأ بإضافة أول فرد إلى السجل</div>`;
  home();regBday();servBday();
}
function home(){
  const due=people.filter(isDue).length;
  $('stats').innerHTML=`<div class="stat"><b>${people.length}</b><span>فرد في السجل</span></div><div class="stat"><b>${due}</b><span>محتاجين افتقاد</span></div><div class="stat"><b>${people.length-due}</b><span>تم افتقادهم</span></div>`;
  const n=new Date(),bd=people.filter(p=>{if(!p.birthdate)return false;const d=new Date(p.birthdate);return !isNaN(d)&&d.getMonth()===n.getMonth()&&d.getDate()===n.getDate()});
  $('bdays').innerHTML=bd.length?`<div class="bday">🎂 النهاردة عيد ميلاد: <b>${bd.map(p=>esc(p.name)).join(' و ')}</b></div>`:'';
}
$('q').oninput=render;

/* تفاصيل */
function info(id){
  const p=people.find(x=>x.id===id);if(!p)return;
  const d=(l,v)=>`<div class="dl"><small>${l}</small>${v&&String(v).trim()?esc(v):'<span style="color:#a79cc9">لا يوجد</span>'}</div>`;
  modal(`<h2>${esc(p.name)}</h2>${d('الرقم الأساسي',p.phone)}${d('رقم إضافي',p.phone2)}${d('العنوان',p.address)}${d('أب الاعتراف',p.area)}${d('المرحلة',p.stage)}${d('تاريخ الميلاد',p.birthdate?fmt(p.birthdate):'')}${d('ملاحظات',p.notes)}<div class="acts"><button class="btn" onclick="closeM()">إغلاق</button></div>`);
}

/* إضافة / تعديل */
let editId=null;
function personForm(id){
  if(!isAdmin())return toast('ده للأدمن بس 🛡️',1);
  editId=id||null;const p=id?people.find(x=>x.id===id):{};
  const v=k=>attr(p[k]||'');
  modal(`<h2>${id?'تعديل بيانات':'إضافة فرد'}</h2>
  <div class="f"><label>الاسم</label><input id="m_name" value="${v('name')}"></div>
  <div class="two"><div class="f"><label>الرقم</label><input type="tel" id="m_phone" value="${v('phone')}"></div><div class="f"><label>رقم إضافي</label><input type="tel" id="m_phone2" value="${v('phone2')}"></div></div>
  <div class="f"><label>العنوان</label><input id="m_address" value="${v('address')}"></div>
  <div class="two"><div class="f"><label>أب الاعتراف</label><input id="m_area" value="${v('area')}"></div><div class="f"><label>المرحلة</label><select id="m_stage">${['','اولي','ثانية','ثالثة','خريج'].map(s=>`<option value="${s}" ${p.stage===s?'selected':''}>${s||'— اختر —'}</option>`).join('')}</select></div></div>
  <div class="f"><label>تاريخ الميلاد</label><input type="date" id="m_birthdate" value="${v('birthdate')}"></div>
  <div class="f"><label>رابط الموقع</label><input type="url" id="m_link" value="${v('link')}" placeholder="https://maps.google.com/..."></div>
  <div class="f"><label>ملاحظات</label><textarea id="m_notes">${esc(p.notes||'')}</textarea></div>
  <div class="acts"><button class="btn ghost" onclick="closeM()">إلغاء</button><button class="btn" onclick="save()">حفظ</button></div>`);
}
async function save(){
  if(!isAdmin())return toast('ده للأدمن بس 🛡️',1);
  const g=k=>$('m_'+k).value.trim();
  if(!g('name'))return toast('برجاء إدخال الاسم',1);
  const o={name:g('name'),phone:g('phone'),phone2:g('phone2'),address:g('address'),area:g('area'),stage:g('stage'),birthdate:$('m_birthdate').value,link:g('link'),notes:g('notes')};
  const prev=people;
  people=editId?people.map(p=>p.id===editId?{...p,...o}:p):[...people,{id:uid(),...o,lastVisit:null,created:new Date().toISOString()}];
  closeM();render();
  try{await persist();toast('✅ اتحفظ')}catch(e){people=prev;render();toast('تعذّر الحفظ — تأكد من الإنترنت وحاول تاني',1)}
}
function del(id){
  if(!isAdmin())return toast('ده للأدمن بس 🛡️',1);
  const p=people.find(x=>x.id===id);if(!p)return;
  modal(`<h2>تأكيد الحذف</h2><p style="text-align:center;color:var(--soft)">هل تريد حذف "${esc(p.name)}"؟ هيتشال معاه أي نقاط افتقاد مسجّلة له.</p><div class="acts"><button class="btn ghost" onclick="closeM()">إلغاء</button><button class="btn red" id="delok">حذف</button></div>`);
  $('delok').onclick=async()=>{
    closeM();const pp=people,pl=log;
    people=people.filter(x=>x.id!==id);log=log.filter(v=>v.personId!==id);refresh();
    try{await persist()}catch(e){people=pp;log=pl;refresh();toast('تعذّر الحذف — حاول تاني',1)}
  };
}

/* تسجيل الافتقاد */
function visitM(id){
  const p=people.find(x=>x.id===id);if(!p)return;
  const names=[...new Set(log.map(v=>v.servant).filter(Boolean))];
  const mates=gNames().filter(([k])=>k!==me()).map(([k,n])=>`<option value="${attr(n)}">${esc(n)}</option>`).join('');
  modal(`<h2>تسجيل الافتقاد</h2><p style="text-align:center;color:var(--soft)">لصالح: <b style="color:var(--amber)">${esc(p.name)}</b></p>
  <datalist id="sv">${names.map(n=>`<option value="${attr(n)}">`).join('')}</datalist>
  <div class="f"><label>اسم الخادم الأول</label><input id="s1" list="sv" autocomplete="off" value="${attr(ME?ME.name:'')}"></div>
  <div class="f"><label>@ منشن الخادم اللي كان معاك (اختياري) — هيتحسبله نقاط في حسابه</label><select id="s2"><option value="">— كنت لوحدي —</option>${mates}</select></div>
  <div class="acts"><button class="btn ghost" onclick="closeM()">إلغاء</button><button class="btn" id="vok">تأكيد الزيارة</button></div>`);
  $('vok').onclick=async()=>{
    const a=$('s1').value.trim(),b=$('s2').value.trim();
    if(!a)return toast('برجاء إدخال اسم الخادم اللي عمل الافتقاد',1);
    if(b&&norm(a)===norm(b))return toast('اختار زميل غير نفسك',1);
    closeM();
    const sv=b?[a,b]:[a],now=new Date().toISOString(),oldV=p.lastVisit,oldS=p.lastServant;
    const ents=sv.map(s=>({id:uid(),personId:id,personName:p.name,servant:s,date:now,by:ME?ME.name:''}));
    p.lastVisit=now;p.lastServant=sv.join(' و ');log.push(...ents);
    try{await persist();refresh();toast(`🎉 أحسنت يا ${sv.join(' و ')}! ربنا يبارك خدمتك 🙏 — اتزرع نص شجرة 🌱`)}
    catch(e){p.lastVisit=oldV;p.lastServant=oldS;log=log.filter(v=>!ents.includes(v));refresh();toast('تعذّر تسجيل الافتقاد — حاول تاني',1)}
  };
}

/* الترتيب */
function totals(m){
  const t={},nm={},add=(n,d)=>{const k=norm(n);if(!k||(m&&mk(d)!==m))return;t[k]=(t[k]||0)+1;if(!nm[k])nm[k]=String(n).trim()};
  log.forEach(v=>add(v.servant,v.date));done.forEach(d=>add(d.user,d.date));
  const g=new Map(gNames());
  return Object.entries(t).map(([k,c])=>[g.get(k)||nm[k],c]).sort((a,b)=>b[1]-a[1]);
}
/* ===== مهام الأسبوع ===== */
const WEEK_START=6; /* 6 = السبت. الأسبوع بيبدأ السبت وبيخلص الجمعة. غيّرها لـ 0 لو عاوزه يبدأ الأحد */
const DEFAULTS=[
  {id:'d_visit',title:'افتقد مرة واحدة على الأقل',desc:'بتتحسب لوحدها أول ما تسجّل افتقاد في السجل، ولو افتقدت أكتر كل مرة بتتحسب',multi:true,auto:true,def:true},
  {id:'d_mass',title:'احضر القداس',desc:'لو حضرت أكتر من قداس دوس + مرة تانية',multi:true,def:true},
  {id:'d_meet',title:'احضر الاجتماع بدري',desc:'مرة واحدة في الأسبوع',multi:false,def:true}
];
const pad=n=>String(n).padStart(2,'0');
const ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const norm=s=>String(s||'').trim().replace(/\s+/g,' ').toLowerCase();
const me=()=>ME?norm(ME.name):'';
function wkStart(d){const x=new Date(d.getFullYear(),d.getMonth(),d.getDate());x.setDate(x.getDate()-(x.getDay()-WEEK_START+7)%7);return x}
function wkEnd(s){const e=new Date(s);e.setDate(e.getDate()+7);return e}
const inRange=(iso,s,e)=>{const t=new Date(iso).getTime();return t>=s.getTime()&&t<e.getTime()};
const myVisits=(u,s,e)=>log.filter(v=>norm(v.servant)===u&&inRange(v.date,s,e));
const myDone=(u,id,wk)=>done.filter(d=>norm(d.user)===u&&d.taskId===id&&d.week===wk);
const weekTasks=wk=>[...DEFAULTS,...tasks.filter(t=>t.week===wk)];
const wd=d=>d.toLocaleDateString('ar-EG',{weekday:'long',day:'numeric',month:'long'});
let curWk='';

/* قراءة ← تعديل ← كتابة على السيرفر عشان ما نمسحش شغل حد تاني */
async function mutate(key,fn){
  hold=Date.now()+90000;
  try{const cur=await apiGet(key);const next=fn(Array.isArray(cur)?cur:[]);await apiSet(key,next);return next}
  finally{hold=Date.now()+8000}
}

function wkHead(){
  if(!$('wkBox'))return;
  const now=new Date(),s=wkStart(now),e=wkEnd(s),left=Math.max(0,e-now);
  const d=Math.floor(left/864e5),h=Math.floor(left%864e5/36e5),m=Math.floor(left%36e5/6e4);
  const pct=Math.min(100,(now-s)/(e-s)*100),last=new Date(e-60000);
  $('wkRange').textContent=wd(s)+' ← '+wd(last);
  $('wkBox').innerHTML=`<div>⏳ المهام بتنتهي بعد <b>${d} يوم و ${h} ساعة و ${m} دقيقة</b></div><small>بدأت ${wd(s)} — وبتنتهي ${wd(last)} آخر اليوم، وبعدها بتتجدد لوحدها</small><div class="wkp"><div style="width:${pct}%"></div></div>`;
}
function taskCard(t,wk,s,e,u,next){
  const n=next?0:(t.auto?myVisits(u,s,e).length:myDone(u,t.id,wk).length);
  const mx=+t.max||0,tag=!t.multi?'مرة واحدة بس':mx?`${mx} مرات`:'ممكن أكتر من مرة';
  const delB=(!t.def&&isAdmin())?`<button class="ic" title="حذف المهمة" onclick="delTask('${t.id}')">🗑</button>`:'';
  let act='',st='';
  if(next){st='متحضّرة للأسبوع الجاي'}
  else if(t.auto){st=n?`✓ اتحسب ${n} تلقائي`:'لسه ما افتقدتش الأسبوع ده';act=`<button class="btn ghost" onclick="go('reg')">📖 روح للسجل</button>`}
  else if(!t.multi){st=n?'✓ تم':'لسه ما اتعملتش';act=n?`<button class="ic" title="تراجع" onclick="undoTask('${t.id}')">↩</button>`:`<button class="visit" onclick="doTask('${t.id}')">✓ تمام</button>`}
  else{const full=mx&&n>=mx;st=n?(mx?`✓ اتعملت ${n} من ${mx}`:`✓ اتعملت ${n} مرة`):'لسه ما اتعملتش';act=`${full?'':`<button class="visit" onclick="doTask('${t.id}')">+ تمام</button>`}${n?`<button class="ic" title="تراجع عن آخر مرة" onclick="undoTask('${t.id}')">↩</button>`:''}`}
  return `<div class="pc ${n?'done':''}"><h3>${esc(t.title)}<span class="stg">${tag}</span></h3><p>${esc(t.desc||'')}</p><div class="row"><div class="ok">${st}</div><div>${act}${delB}</div></div></div>`;
}
function renderTasks(){
  if(!$('taskList'))return;
  const now=new Date(),s=wkStart(now),e=wkEnd(s),wk=ymd(s),u=me();curWk=wk;
  wkHead();
  $('taskList').innerHTML=weekTasks(wk).map(t=>taskCard(t,wk,s,e,u,false)).join('');
  const nk=ymd(e),nx=tasks.filter(t=>t.week===nk);
  $('nextTasks').innerHTML=nx.length?`<div class="ttl"><h3>📅 متحضّر للأسبوع الجاي</h3><span class="badge">${nx.length}</span></div><div class="grid">${nx.map(t=>taskCard(t,nk,s,e,u,true)).join('')}</div>`:'';
}
function doTask(id){
  if(!ME)return toast('سجّل دخول الأول',1);
  const wk=ymd(wkStart(new Date())),t=weekTasks(wk).find(x=>x.id===id),u=me();
  if(!t||t.auto)return;
  if(!t.multi&&myDone(u,id,wk).length)return toast('المهمة دي مرة واحدة بس 👍');
  if(t.multi&&+t.max&&myDone(u,id,wk).length>=+t.max)return toast(`المهمة دي ${t.max} مرات بس 👍`);
  const en={id:uid(),taskId:id,week:wk,title:t.title,user:ME.name,date:new Date().toISOString()};
  done=[...done,en];renderTasks();renderGarden();toast('🌱 تمام! اتزرع نص شجرة في جنينتك');
  mutate(DK,c=>[...c,en]).catch(()=>{done=done.filter(x=>x.id!==en.id);renderTasks();renderGarden();toast('تعذّر الحفظ — حاول تاني',1)});
}
function undoTask(id){
  const wk=ymd(wkStart(new Date())),u=me();
  const mine=myDone(u,id,wk).sort((a,b)=>new Date(b.date)-new Date(a.date))[0];
  if(!mine)return;
  done=done.filter(x=>x.id!==mine.id);renderTasks();renderGarden();
  mutate(DK,c=>c.filter(x=>x.id!==mine.id)).catch(()=>{done=[...done,mine];renderTasks();renderGarden();toast('تعذّر التراجع — حاول تاني',1)});
}
function addTaskForm(){
  modal(`<h2>➕ مهمة جديدة</h2>
  <div class="f"><label>اسم المهمة</label><input id="t_title" placeholder="مثلاً: احفظ آية الأسبوع"></div>
  <div class="f"><label>وصف (اختياري)</label><input id="t_desc"></div>
  <div class="two"><div class="f"><label>تتعمل</label><select id="t_multi" onchange="$('t_maxBox').style.display=this.value==='n'?'':'none'"><option value="0">مرة واحدة بس</option><option value="n">حدد العدد بنفسك</option><option value="1">أكتر من مرة (من غير حد)</option></select></div>
  <div class="f"><label>للأسبوع</label><select id="t_week"><option value="now">الأسبوع ده</option><option value="next">الأسبوع الجاي</option></select></div></div>
  <div class="f" id="t_maxBox" style="display:none"><label>عدد المرات</label><input type="number" id="t_max" min="2" max="50" value="3" inputmode="numeric"></div>
  <div class="acts"><button class="btn ghost" onclick="closeM()">إلغاء</button><button class="btn" onclick="saveTask()">إضافة</button></div>`);
}
function saveTask(){
  const title=$('t_title').value.trim();
  if(!title)return toast('اكتب اسم المهمة',1);
  const s=wkStart(new Date()),wk=$('t_week').value==='next'?ymd(wkEnd(s)):ymd(s);
  const mv=$('t_multi').value,mx=Math.round(+$('t_max').value);
  if(mv==='n'&&!(mx>=2&&mx<=50))return toast('اكتب عدد مرات من 2 لـ 50',1);
  const t={id:uid(),title,desc:$('t_desc').value.trim(),multi:mv!=='0',week:wk};if(mv==='n')t.max=mx;
  closeM();tasks=[...tasks,t];renderTasks();toast('✅ اتضافت المهمة');
  mutate(TK,c=>[...c,t]).catch(()=>{tasks=tasks.filter(x=>x.id!==t.id);renderTasks();toast('تعذّر حفظ المهمة — حاول تاني',1)});
}
function delTask(id){
  const t=tasks.find(x=>x.id===id);if(!t)return;
  modal(`<h2>حذف المهمة</h2><p style="text-align:center;color:var(--soft)">هتتشال "${esc(t.title)}" من الأسبوع، لكن اللي اتعمل بالفعل فيها هيفضل محسوب.</p><div class="acts"><button class="btn ghost" onclick="closeM()">إلغاء</button><button class="btn red" id="tdel">حذف</button></div>`);
  $('tdel').onclick=()=>{
    closeM();const old=tasks;tasks=tasks.filter(x=>x.id!==id);renderTasks();
    mutate(TK,c=>c.filter(x=>x.id!==id)).catch(()=>{tasks=old;renderTasks();toast('تعذّر الحذف — حاول تاني',1)});
  };
}

/* ===== جنينة الثمار ===== */
/* كل عمل (افتقاد أو مهمة) = نص شجرة، وكل نصين = شجرة كاملة */
const PAL=[['#2f9e44','#51b85a','#7fd07a'],['#2b8a3e','#40a64f','#6cc56b'],['#37a34a','#5cc060','#8be08a'],['#2a9d6f','#47b88a','#78d6ad']];
const FRUIT=['#ff5d73','#ffc857','#ff8a3d','#f472b6'];
function treeSVG(i,half){
  const [a,b,c]=PAL[i%PAL.length],f=FRUIT[i%FRUIT.length];
  if(half)return `<svg viewBox="0 0 100 124" aria-hidden="true"><ellipse cx="50" cy="119" rx="18" ry="4" fill="rgba(0,0,0,.2)"/><path d="M48 118C49 108 49.5 98 48.5 84L52 84C51 98 51 108 52 118Z" fill="#8a5a2b"/><circle cx="50" cy="78" r="13" fill="${a}"/><circle cx="41" cy="88" r="9" fill="${b}"/><circle cx="60" cy="88" r="9" fill="${b}"/><circle cx="50" cy="70" r="8" fill="${c}"/></svg>`;
  const fr=[[38,44],[61,38],[50,62],[29,60],[71,60]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="3.4" fill="${f}" stroke="rgba(0,0,0,.15)" stroke-width=".6"/>`).join('');
  return `<svg viewBox="0 0 100 124" aria-hidden="true"><ellipse cx="50" cy="119" rx="30" ry="5" fill="rgba(0,0,0,.2)"/><path d="M44 118C46 104 47 92 43 76L57 76C53 92 54 104 56 118Z" fill="#8a5a2b"/><path d="M44 118C45 106 46 96 45 84L48 84C49 96 49 106 48 118Z" fill="#6f4520" opacity=".5"/><path d="M47 94L31 80M53 88L69 74" stroke="#8a5a2b" stroke-width="4" stroke-linecap="round"/><circle cx="50" cy="42" r="27" fill="${a}"/><circle cx="28" cy="58" r="19" fill="${a}"/><circle cx="72" cy="58" r="19" fill="${a}"/><circle cx="36" cy="32" r="17" fill="${b}"/><circle cx="66" cy="32" r="17" fill="${b}"/><circle cx="40" cy="52" r="15" fill="${b}"/><circle cx="62" cy="54" r="14" fill="${b}"/><circle cx="50" cy="26" r="15" fill="${c}"/><circle cx="42" cy="22" r="6" fill="#fff" opacity=".14"/>${fr}</svg>`;
}
function gNames(){
  const m=new Map(),add=n=>{const k=norm(n);if(k&&!m.has(k))m.set(k,String(n).trim())};
  if(ME)add(ME.name);accts.forEach(a=>add(a.name));log.forEach(v=>add(v.servant));done.forEach(d=>add(d.user));
  return [...m];
}
const countOf=(u,m)=>log.filter(v=>norm(v.servant)===u&&(!m||mk(v.date)===m)).length+done.filter(d=>norm(d.user)===u&&(!m||mk(d.date)===m)).length;
/* أعلى شهر في عدد الأشجار للشخص */
function bestMonth(u){
  const c={};log.forEach(v=>{if(norm(v.servant)===u){const k=mk(v.date);c[k]=(c[k]||0)+1}});done.forEach(d=>{if(norm(d.user)===u){const k=mk(d.date);c[k]=(c[k]||0)+1}});
  let b=null;Object.entries(c).forEach(([k,n])=>{if(!b||n>b.n||(n===b.n&&k>b.k))b={k,n}});return b;
}
function monthStats(u,m){
  const vs=log.filter(v=>norm(v.servant)===u&&mk(v.date)===m),ds=done.filter(d=>norm(d.user)===u&&mk(d.date)===m),by={};
  ds.forEach(d=>by[d.title]=(by[d.title]||0)+1);
  return{vs,by,total:vs.length+ds.length,people:[...new Set(vs.map(v=>v.personName).filter(Boolean))]};
}
function statsHTML(u,m){
  const st=monthStats(u,m);
  if(!st.total)return `<div class="empty" style="border:0;padding:14px">مفيش نشاط مسجّل في ${ml(m)}</div>`;
  const rows=Object.entries(st.by).map(([t,c])=>`<div class="sr"><span>✅ ${esc(t)}</span><b>${c}</b></div>`).join('');
  return `<div class="sr"><span>🏠 افتقادات${st.people.length?`<small>${st.people.map(esc).join('، ')}</small>`:''}</span><b>${st.vs.length}</b></div>${rows}
  <div class="sr tot"><span>🌱 الإجمالي: ${st.total} نص شجرة</span><b>${Math.floor(st.total/2)} شجرة${st.total%2?' ونص':''}</b></div>`;
}
function renderGarden(){
  if(!$('gsel'))return;
  const ns=gNames(),prev=$('gsel').value||me();
  $('gsel').innerHTML=ns.map(([k,n])=>`<option value="${attr(k)}">${esc(n)}${k===me()?' (أنا)':''}</option>`).join('');
  $('gsel').value=ns.some(([k])=>k===prev)?prev:(ns[0]?ns[0][0]:'');
  const cur=mk(new Date().toISOString()),pm=$('gmsel').value;
  const ks=[...new Set([cur,...log.map(v=>mk(v.date)),...done.map(d=>mk(d.date))])].sort().reverse();
  $('gmsel').innerHTML=ks.map(k=>`<option value="${k}">${ml(k)}${k===cur?' (الشهر الحالي)':''}</option>`).join('');
  $('gmsel').value=ks.includes(pm)?pm:cur;
  const gm=$('gmsel').value;
  const u=$('gsel').value,total=u?countOf(u,gm):0,trees=Math.floor(total/2),half=total%2;
  $('gSum').innerHTML=`<div class="stat"><b>${trees}</b><span>شجرة كاملة 🌳</span></div><div class="stat"><b>${half?'½':'0'}</b><span>نص شجرة 🌱</span></div><div class="stat"><b>${half?1:2}</b><span>${half?'عمل واحد وتكمّل شجرة':'عملين وتزرع شجرة'}</span></div>`;
  let h='';
  for(let i=0;i<trees;i++)h+=`<div class="tr" style="animation-delay:${-(i%7)*.7}s">${treeSVG(i,false)}</div>`;
  if(half)h+=`<div class="tr half" title="نص شجرة">${treeSVG(trees,true)}</div>`;
  $('garden').innerHTML=h||`<div class="gempty">🌱<b>الجنينة فاضية الشهر ده</b>كل افتقاد أو مهمة بتزرع نص شجرة، وعملين بيكمّلوا شجرة</div>`;
  $('gStats').innerHTML=u?statsHTML(u,gm):'';
}
/* تقرير آخر الشهر: بيظهر مرة واحدة لكل مستخدم في آخر يومين من الشهر وأول 3 أيام في الشهر اللي بعده */
let reported=false;
function checkReport(){
  if(reported||!ME)return;reported=true;
  const n=new Date(),last=new Date(n.getFullYear(),n.getMonth()+1,0).getDate();let m=null;
  if(n.getDate()<=3){const p=new Date(n.getFullYear(),n.getMonth()-1,1);m=p.getFullYear()+'-'+pad(p.getMonth()+1)}
  else if(n.getDate()>=last-1)m=mk(n.toISOString());
  if(!m||!monthStats(me(),m).total)return;
  const key='fdk_rep_'+m+'_'+me();
  try{if(localStorage.getItem(key))return;localStorage.setItem(key,'1')}catch(e){}
  modal(`<h2>📊 تقريرك عن ${ml(m)}</h2>${statsHTML(me(),m)}<div class="acts"><button class="btn" onclick="closeM()">كمّل</button></div>`);
}

/* ===== البروفايل ===== */
const SVGI={
 crown:'<path d="M3 18h18l-1.5-10-4.5 4-3-7-3 7-4.5-4z"/><rect x="3" y="19" width="18" height="2" rx="1"/>',
 star:'<path d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7.1L12 17.3 5.8 21l1.6-7.1L2 9.2l7.1-.6z"/>',
 shield:'<path d="M12 2l8 3v6c0 5-3.4 9.4-8 11-4.6-1.6-8-6-8-11V5z"/><path d="M11 7h2v3h3v2h-3v5h-2v-5H8v-2h3z" fill="#fff" opacity=".85"/>',
 cross:'<path d="M10 2h4v6h6v4h-6v10h-4V12H4V8h6z"/>',
 flame:'<path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-5 3-6 0 2 1 3 2 3 0-4-1-6 1-9z"/>',
 heart:'<path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/>',
 medal:'<path d="M7 2h4l1 5-3 1zM13 2h4l-2 6-3-1z"/><circle cx="12" cy="15" r="6"/><path d="M12 11.5l1.1 2.3 2.4.3-1.8 1.7.5 2.4-2.2-1.2-2.2 1.2.5-2.4-1.8-1.7 2.4-.3z" fill="#fff" opacity=".85"/>',
 book:'<path d="M3 4c3-1 6-1 8 1v15c-2-2-5-2-8-1zM21 4c-3-1-6-1-8 1v15c2-2 5-2 8-1z"/>',
 dove:'<path d="M2 13c4 0 6-2 8-5 1-2 3-4 6-4l2 2 4 1-4 2c0 6-4 10-10 10-2 0-4-1-5-2l3-1c-2 0-3-1-4-3z"/>',
 laurel:'<path d="M12 21c-5-2-8-6-8-11M12 21c5-2 8-6 8-11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><ellipse cx="5" cy="9" rx="1.6" ry="3" transform="rotate(-20 5 9)"/><ellipse cx="6.5" cy="14.5" rx="1.6" ry="3" transform="rotate(-50 6.5 14.5)"/><ellipse cx="19" cy="9" rx="1.6" ry="3" transform="rotate(20 19 9)"/><ellipse cx="17.5" cy="14.5" rx="1.6" ry="3" transform="rotate(50 17.5 14.5)"/><circle cx="12" cy="8" r="2.5"/>',
 diamond:'<path d="M6 3h12l4 6-10 12L2 9z"/><path d="M2 9h20M9 3l3 6 3-6M12 9v12" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="1"/>',
 bolt:'<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
 sun:'<circle cx="12" cy="12" r="5"/><g stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 1v3M12 20v3M1 12h3M20 12h3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/></g>',
 trophy:'<path d="M7 3h10v5a5 5 0 0 1-10 0z"/><path d="M7 5H3c0 4 2 5 4 5M17 5h4c0 4-2 5-4 5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 13h4v4h3v4H7v-4h3z"/>'
};
const icoHTML=i=>{if(!i)return '';if(String(i).startsWith('svg:')){const k=i.slice(4);return SVGI[k]?`<svg class="si" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${SVGI[k]}</svg>`:''}return esc(i)};
const SVG_KEYS=Object.keys(SVGI).map(k=>'svg:'+k);
const TITLE_ICONS=['',...SVG_KEYS,'👑','🌟','⭐','🔥','🕊️','🦸','🌱','📖','🏆','🥇','💎','❤️','🌹','🍀','🦁','🦅','🐑','⚡','🎯','🚀','🛡️','⚔️','🔔','✝️','🙏','📿','🕯️','🌈','☀️','🌙','🦋','🌸','🌻','🍎','🎓','🎵','💪','🧠','🤝','😇','🎖️','🏅','💡','🧭','⛪','🌿','🍇','🎁'];
const TSHP=['كبسولة','شريطة','درع','وسام','سداسي','إطار ذهبي'];
const RATE_ICONS=['none',...SVG_KEYS.slice(0,6),'⭐','❤️','🔥','👑','💎','🌸','🍀','🏆','🌟','🦋','⚡','🕊️','🍎','🌻','🎖️','🚀'];
const TCOL=['linear-gradient(90deg,#8b5cf6,#ff6b9d)','linear-gradient(90deg,#ffc857,#ff8a3d)','linear-gradient(90deg,#2ee6c5,#8b5cf6)','linear-gradient(90deg,#22c55e,#2ee6c5)','linear-gradient(90deg,#ff6b6b,#ff6b9d)','linear-gradient(90deg,#60a5fa,#8b5cf6)','linear-gradient(90deg,#f59e0b,#ef4444)','linear-gradient(90deg,#94a3b8,#475569)'];
const profOf=u=>profiles.find(p=>p.id===u)||{id:u,rating:0,titles:[]};
/* الألقاب القديمة كانت نص بس، الجديدة {icon,name,c} */
const tOf=t=>typeof t==='string'?{icon:'',name:t,c:0,s:0}:{icon:t.icon||'',name:t.name||'',c:+t.c||0,s:+t.s||0};
const ttag=(t,x)=>{if(typeof x!=='string')x='';return ttag0(t,x)};
const ttag0=(t,x)=>{t=tOf(t);return `<span class="ttag ts${t.s%TSHP.length}" style="--tg:${TCOL[t.c%TCOL.length]}">${icoHTML(t.icon)}<span>${esc(t.name)}</span>${x||''}</span>`};
const rateHTML=p=>{
  if(p.rateIcon==='none')return '';
  if(!p.rating)return '<span style="font-size:13px;color:var(--soft);letter-spacing:0">لسه ما اتقيّمش</span>';
  const ic=icoHTML(p.rateIcon||'⭐');
  return '<span class="rt">'+[0,1,2,3,4].map(i=>`<span class="${i<p.rating?'on':''}">${ic}</span>`).join('')+'</span>';
};
function counts(m){
  const c={},add=n=>{const k=norm(n);if(k)c[k]=(c[k]||0)+1};
  log.forEach(v=>{if(!m||mk(v.date)===m)add(v.servant)});
  done.forEach(d=>{if(!m||mk(d.date)===m)add(d.user)});
  return c;
}
const rankIn=(c,u)=>c[u]?1+Object.values(c).filter(v=>v>c[u]).length:null;
function bestRank(u){
  const ks=[...new Set([...log.map(v=>mk(v.date)),...done.map(d=>mk(d.date))])].sort().reverse();
  let best=null;
  ks.forEach(m=>{const c=counts(m),r=rankIn(c,u);if(r&&(!best||r<best.r))best={r,m,of:Object.keys(c).length}});
  return best;
}
const medal=r=>r===1?'🥇':r===2?'🥈':r===3?'🥉':'🏅';
function renderProfile(){
  if(!$('psel'))return;
  const ns=gNames(),prev=$('psel').value||me();
  $('psel').innerHTML=ns.map(([k,n])=>`<option value="${attr(k)}">${esc(n)}${k===me()?' (أنا)':''}</option>`).join('');
  $('psel').value=ns.some(([k])=>k===prev)?prev:(ns[0]?ns[0][0]:'');
  const u=$('psel').value;
  if(!u){$('profBox').innerHTML=`<div class="empty"><b>لسه مفيش حد</b>أول ما حد يسجّل افتقاد أو مهمة هيظهر هنا</div>`;return}
  const nm=ns.find(([k])=>k===u)[1],p=profOf(u),adm=admins.some(a=>a.id===u||norm(a.name)===u);
  const vis=log.filter(v=>norm(v.servant)===u).length,tk=done.filter(d=>norm(d.user)===u).length,total=vis+tk;
  const cm=mk(new Date().toISOString()),cc=counts(cm),ca=counts();
  const cur=rankIn(cc,u),all=rankIn(ca,u),best=bestRank(u),bm=bestMonth(u),mnow=countOf(u,cm);
  const ini=nm.split(/\s+/).slice(0,2).map(w=>w[0]).join('');
  const rk=(r,of)=>r?`${medal(r)} المركز ${r} <small>من ${of}</small>`:'—';
  let acts='';
  if(isAdmin()){
    const items=[...log.filter(v=>norm(v.servant)===u).map(v=>({k:'v',id:v.id,t:'افتقاد: '+(v.personName||''),d:v.date})),
      ...done.filter(d=>norm(d.user)===u).map(d=>({k:'d',id:d.id,t:d.title+(d.bonus?' ⭐ (نقطة من الأدمن)':''),d:d.date}))]
      .sort((a,b)=>new Date(b.d)-new Date(a.d)).slice(0,15);
    acts=`<div class="ttl" style="margin-top:20px"><h3>🛠 آخر نشاط (للأدمن)</h3></div><div class="pc">${items.length?items.map(i=>`<div class="sr"><span>${i.k==='v'?'🏠':'✅'} ${esc(i.t)}<small>${fmt(i.d)}</small></span><button class="ic" title="حذف" onclick="rmAct('${i.k}','${i.id}')">🗑</button></div>`).join(''):'<div class="empty" style="border:0;padding:10px">مفيش نشاط</div>'}</div>`;
  }
  $('profBox').innerHTML=`<div class="prof">
    <div class="pav">${photoOf(u)?`<img src="${attr(photoOf(u))}" alt="">`:esc(ini)}</div><h3>${esc(nm)}${adm?' 🛡️':''}</h3>
    <div class="stars">${rateHTML(p)}</div>
    <div class="titles">${p.titles&&p.titles.length?p.titles.map(ttag).join(''):'<span style="font-size:13px;color:var(--soft)">لسه مفيش ألقاب</span>'}</div>
    <div class="acts" style="justify-content:center"><button class="btn ghost" onclick="gotoGarden()">🌳 شوف الجنينة</button>${isAdmin()?'<button class="btn" id="profEdit">✎ تقييم وألقاب</button><button class="btn" id="profPts">⭐ إدي نقاط</button>':''}${canPhoto(u)?'<button class="btn ghost" id="avBtn">📷 غيّر الصورة</button>':''}${canRename(u)?'<button class="btn ghost" id="nmBtn">✏️ غيّر الاسم</button>':''}${u===me()?'<button class="btn ghost" id="bdBtn">🎂 تاريخ ميلادي</button>':''}</div>
  </div>
  <div class="stats" style="margin:14px 0 0"><div class="stat"><b>${Math.floor(total/2)}</b><span>شجرة كاملة 🌳</span></div><div class="stat"><b>${total%2?'½':'0'}</b><span>نص شجرة 🌱</span></div><div class="stat"><b>${vis}</b><span>افتقاد</span></div><div class="stat"><b>${tk}</b><span>مهام</span></div><div class="stat"><b>${Math.floor(mnow/2)}</b><span>أشجار الشهر ده</span></div></div>
  <div class="rks">
    <div class="rkb"><span>ترتيبي الشهر ده</span><b>${rk(cur,Object.keys(cc).length)}</b></div>
    <div class="rkb"><span>أحسن ترتيب وصلتله</span><b>${best?rk(best.r,best.of):'—'}</b>${best?`<span>في ${ml(best.m)}</span>`:''}</div>
    <div class="rkb"><span>أعلى شجر في شهر</span><b>${bm?'🌳 '+Math.floor(bm.n/2)+' شجرة':'—'}</b>${bm?`<span>في ${ml(bm.k)}</span>`:''}</div>
    <div class="rkb"><span>الترتيب الكلي</span><b>${rk(all,Object.keys(ca).length)}</b></div>
  </div>${acts}`;
  if($('profEdit'))$('profEdit').onclick=()=>adminOnly(()=>profForm(u,nm));
  if($('profPts'))$('profPts').onclick=()=>adminOnly(()=>pointsForm(nm));
  if($('avBtn'))$('avBtn').onclick=()=>pickPhoto(u);
  if($('nmBtn'))$('nmBtn').onclick=()=>nameForm(u,nm);
  if($('bdBtn'))$('bdBtn').onclick=()=>birthForm(false);
}
function openProf(u){go('prof');$('psel').value=u;renderProfile()}
function gotoGarden(){const v=$('psel').value;go('garden');if(v){$('gsel').value=v;renderGarden()}}
let pfU='',pfN='',pfT=[],pfIc=0,pfCl=0,pfRI='⭐',pfRt=0,pfSh=0;
const NONE='<span class="pkn">مفيش</span>';
function pfDraw(){
  $('pf_ri').innerHTML=RATE_ICONS.map((i,k)=>`<button type="button" class="pk ${i===pfRI?'sel':''}" onclick="pfSetRI(${k})">${i==='none'?NONE:icoHTML(i)}</button>`).join('');
  $('pf_rtBox').style.display=pfRI==='none'?'none':'';
  $('pf_rt').innerHTML=`<button type="button" class="pk ${pfRt?'':'sel'}" title="من غير تقييم" onclick="pfRate(0)">${NONE}</button>`+[1,2,3,4,5].map(n=>`<button type="button" class="pk big ${n<=pfRt?'sel':''}" onclick="pfRate(${n})" style="${n<=pfRt?'':'opacity:.45'}">${icoHTML(pfRI==='none'?'⭐':pfRI)}</button>`).join('');
  $('pf_list').innerHTML=pfT.length?pfT.map((t,i)=>ttag(t,`<button type="button" class="tx" title="شيل اللقب" onclick="pfDel(${i})">✕</button>`)).join('')+(pfT.length>1?`<button type="button" class="btn ghost" style="padding:4px 12px;font-size:13px" onclick="pfClr()">🗑 شيل كل الألقاب</button>`:''):'<span style="font-size:13px;color:var(--soft)">مفيش ألقاب لسه</span>';
  $('pf_ic').innerHTML=TITLE_ICONS.map((i,k)=>`<button type="button" class="pk ${k===pfIc?'sel':''}" onclick="pfPickIc(${k})">${i?icoHTML(i):NONE}</button>`).join('');
  $('pf_sh').innerHTML=TSHP.map((n,k)=>`<button type="button" class="ttag ts${k} ${k===pfSh?'tsel':''}" style="--tg:${TCOL[pfCl]};border:0;cursor:pointer" onclick="pfPickSh(${k})"><span>${n}</span></button>`).join('');
  const nm=$('pf_name').value.trim();$('pf_prev').innerHTML=ttag({icon:TITLE_ICONS[pfIc],name:nm||'معاينة اللقب',c:pfCl,s:pfSh});
  $('pf_col').innerHTML=TCOL.map((c,k)=>`<button type="button" class="sw ${k===pfCl?'sel':''}" style="background:${c}" onclick="pfPickCl(${k})"></button>`).join('');
}
const pfSetRI=k=>{pfRI=RATE_ICONS[k];if(pfRI==='none')pfRt=0;pfDraw()};
const pfRate=n=>{pfRt=(n===pfRt?0:n);pfDraw()};
const pfDel=i=>{pfT.splice(i,1);pfDraw()};
const pfClr=()=>{pfT=[];pfDraw()};
const pfPickSh=k=>{pfSh=k;pfDraw()};
const pfPickIc=k=>{pfIc=k;pfDraw()};
const pfPickCl=k=>{pfCl=k;pfDraw()};
function pfAdd(){
  const n=$('pf_name').value.trim();
  if(!n)return false;
  pfT.push({icon:TITLE_ICONS[pfIc],name:n,c:pfCl,s:pfSh});$('pf_name').value='';pfDraw();return true;
}
function profForm(u,nm){
  if(!isAdmin())return;
  const n=nm||(gNames().find(([k])=>k===u)||[])[1];if(!n)return;
  const p=profOf(u);
  pfU=u;pfN=n;pfT=(p.titles||[]).map(tOf);pfRI=p.rateIcon||'⭐';pfRt=p.rating||0;pfIc=1;pfCl=0;pfSh=0;
  modal(`<h2>${esc(n)}</h2>
  <div class="f"><label>شكل التقييم</label><div class="pick" id="pf_ri"></div></div>
  <div class="f" id="pf_rtBox"><label>التقييم (دوس على العدد)</label><div class="pick" id="pf_rt"></div></div>
  <div class="f"><label>ألقاب الشخص</label><div class="titles" id="pf_list" style="justify-content:flex-start"></div></div>
  <div class="f" style="border-top:1px dashed var(--line);padding-top:12px"><label>لقب جديد — 1) اختار الأيقونة (أو مفيش)</label><div class="pick" id="pf_ic"></div></div>
  <div class="f"><label>2) اختار اللون</label><div class="pick" id="pf_col"></div></div>
  <div class="f"><label>3) اختار شكل البادج</label><div class="pick" id="pf_sh"></div></div>
  <div class="f"><label>4) اكتب اسم اللقب</label><div class="bar" style="margin:0"><input id="pf_name" placeholder="مثلاً: خادم الشهر" maxlength="30"><button type="button" class="btn" onclick="pfAdd()">+ أضف</button></div><div class="titles" id="pf_prev" style="justify-content:flex-start;margin-top:8px"></div></div>
  <div class="acts"><button class="btn ghost" onclick="closeM()">إلغاء</button><button class="btn" id="pr_ok">حفظ</button></div>`);
  pfDraw();
  $('pf_name').oninput=()=>{const nm=$('pf_name').value.trim();$('pf_prev').innerHTML=ttag({icon:TITLE_ICONS[pfIc],name:nm||'معاينة اللقب',c:pfCl,s:pfSh})};
  $('pf_name').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();pfAdd()}};
  $('pr_ok').onclick=()=>{
    pfAdd();
    const en={id:pfU,name:pfN,rating:pfRt,rateIcon:pfRI,titles:pfT.slice()};
    const old=profiles;closeM();
    profiles=[...profiles.filter(x=>x.id!==pfU),en];refresh();toast('✅ اتحفظ');
    mutate(PRK,c=>[...c.filter(x=>x.id!==en.id),en]).catch(()=>{profiles=old;refresh();toast('تعذّر الحفظ — حاول تاني',1)});
  };
}
/* ===== قسم الحسابات (للأدمن) ===== */
const mergeAcc=(a,b)=>{const m=new Map();[...a,...b].forEach(x=>{if(x&&x.id&&!m.has(x.id))m.set(x.id,x)});return [...m.values()]};
function renderAccts(){
  if(!$('acList'))return;
  const q=($('acq').value||'').trim().toLowerCase();
  const l=accts.filter(a=>!q||String(a.name||'').toLowerCase().includes(q)||String(a.email||a.id||'').toLowerCase().includes(q));
  $('acCount').textContent=accts.length;
  $('acList').innerHTML=l.length?l.map(a=>{
    const u=norm(a.name),p=profOf(u),adm=admins.some(x=>x.id===a.id);
    return `<div class="pc"><h3>${esc(a.name)}${adm?' 🛡️':''}</h3><p dir="ltr" style="text-align:right">📧 ${esc(a.email||a.id)}</p>${a.birthdate?`<p>🎂 ${esc(fmt(a.birthdate))}</p>`:''}
    <div class="stars" style="font-size:20px;margin:8px 0 2px">${rateHTML(p)}</div>
    <div class="titles" style="justify-content:flex-start">${p.titles&&p.titles.length?p.titles.map(ttag).join(''):''}</div>
    <div class="row"><span class="ok">${countOf(u)} عمل</span><div><button class="ic" title="شوف البروفايل والشجر" data-pf="${attr(a.id)}">👤</button><button class="visit" data-ac="${attr(a.id)}">✎ تقييم وألقاب</button></div></div>
    <div class="acx"><button class="btn" data-pt="${attr(a.id)}">⭐ إدي نقاط</button><button class="btn ghost" data-pw="${attr(a.id)}">🔑 الباسورد</button>${String(a.id).toLowerCase()===myId().toLowerCase()?'':`<button class="btn red" data-del="${attr(a.id)}">🗑 حذف الحساب</button>`}</div></div>`}).join('')
    :`<div class="empty"><b>مفيش حسابات ظاهرة</b>الحسابات بتظهر هنا أول ما صاحبها يسجّل دخول.</div>`;
  $('acList').querySelectorAll('[data-pf]').forEach(b=>b.onclick=()=>{const a=accts.find(x=>x.id===b.dataset.pf);if(a)adminOnly(()=>openProf(norm(a.name)))});
  $('acList').querySelectorAll('[data-ac]').forEach(b=>b.onclick=()=>{const a=accts.find(x=>x.id===b.dataset.ac);if(a)adminOnly(()=>profForm(norm(a.name),a.name))});
  $('acList').querySelectorAll('[data-pt]').forEach(b=>b.onclick=()=>{const a=accts.find(x=>x.id===b.dataset.pt);if(a)adminOnly(()=>pointsForm(a.name))});
  $('acList').querySelectorAll('[data-pw]').forEach(b=>b.onclick=()=>{const a=accts.find(x=>x.id===b.dataset.pw);if(a)adminOnly(()=>passForm(a))});
  $('acList').querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{const a=accts.find(x=>x.id===b.dataset.del);if(a)adminOnly(()=>delAcct(a))});
}
/* بيجيب الحسابات الجديدة من السيرفر (بدون ما نمسح حاجة) عشان الأدمن يشوفها أول ما تسجّل */
let pulling=false;
async function pullAccts(){
  if(pulling||!ME||!isAdmin()||Date.now()<hold)return;
  pulling=true;
  try{
    const c=await apiGet(AC);
    if(Array.isArray(c)&&c.some(x=>x&&x.id&&!accts.some(a=>a.id===x.id))){accts=mergeAcc(accts,c);renderAccts();renderGarden();renderProfile()}
  }catch(e){}
  finally{pulling=false}
}
let regDone=false;
function regMe(){
  if(regDone||!ME)return;const id=myId();if(!id)return;regDone=true;
  if(accts.some(a=>a.id===id))return;
  const en={id,name:ME.name,email:ME.username||ME.email||'',date:new Date().toISOString()};if(ME.birthdate)en.birthdate=ME.birthdate;
  accts=[...accts,en];
  mutate(AC,c=>c.some(a=>a.id===en.id)?c:[...c,en]).catch(()=>{regDone=false;setTimeout(regMe,5000)});
}
async function rmAct(k,id){
  if(!isAdmin())return;
  if(!confirm('تحذف النشاط ده؟ هيتشال من الأشجار والإحصائيات.'))return;
  if(k==='d'){
    const old=done;done=done.filter(x=>x.id!==id);refresh();
    mutate(DK,c=>c.filter(x=>x.id!==id)).catch(()=>{done=old;refresh();toast('تعذّر الحذف — حاول تاني',1)});
    return;
  }
  const v=log.find(x=>x.id===id);if(!v)return;
  const oldL=log,oldP=people.map(p=>({...p}));
  log=log.filter(x=>x.id!==id);
  const p=people.find(x=>x.id===v.personId);
  if(p){
    const rest=log.filter(x=>x.personId===p.id).sort((a,b)=>new Date(b.date)-new Date(a.date));
    if(rest.length){p.lastVisit=rest[0].date;p.lastServant=rest.filter(x=>x.date===rest[0].date).map(x=>x.servant).join(' و ')}
    else{p.lastVisit=null;p.lastServant=''}
  }
  refresh();
  try{await persist()}catch(e){log=oldL;people=oldP;refresh();toast('تعذّر الحذف — حاول تاني',1)}
}

/* تشكيلة الشهر */
const mk=d=>{const x=new Date(d);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')};
const ml=k=>{const [y,m]=k.split('-').map(Number);return new Date(y,m-1,1).toLocaleDateString('ar-EG',{month:'long',year:'numeric'})};
const SH={1:[1],2:[1,1],3:[1,2],4:[1,1,2],5:[1,2,2],6:[1,2,3],7:[1,2,3,1],8:[1,3,3,1],9:[1,3,4,1],10:[1,4,4,1],11:[1,4,4,2]};
function months(){
  const cur=mk(new Date().toISOString()),prev=$('msel').value||localStorage.getItem('fdk_month')||'';
  const ks=[...new Set([cur,...log.map(v=>mk(v.date)),...done.map(d=>mk(d.date))])].sort().reverse();
  $('msel').innerHTML=ks.map(k=>`<option value="${k}">${ml(k)}${k===cur?' (الشهر الحالي)':''}</option>`).join('');
  $('msel').value=ks.includes(prev)?prev:cur;
}
function renderForm(){
  const r=totals($('msel').value||mk(new Date().toISOString())).slice(0,11);
  if(!r.length){$('pitch').innerHTML=`<div class="empty" style="color:#fff;border-color:#fff8"><b>لسه الملعب فاضي ⚽</b>سجّلوا افتقاد بأسمائكم الشهر ده وهتلاقوا نفسكم هنا</div>`;return}
  let i=0;
  $('pitch').innerHTML=SH[r.length].map(n=>{
    const row=r.slice(i,i+n).map(([s,p],j)=>{const mvp=i+j===0;
      return `<div class="pl ${mvp?'mvp':''}"><div class="sh">${esc(s.trim().split(/\s+/).slice(0,2).map(w=>w[0]).join(''))}</div><b>${mvp?'👑 ':''}${esc(s)}</b><small>${p} نقطة</small></div>`}).join('');
    i+=n;return `<div class="fr">${row}</div>`;
  }).reverse().join('');
}
$('msel').onchange=()=>{try{localStorage.setItem('fdk_month',$('msel').value)}catch(e){}renderForm()};

function refresh(){render();months();renderForm();renderTasks();renderGarden();renderProfile();renderAccts();renderStats();upLock()}
let loading=false;
async function load(){
  if(loading||!TOKEN)return;
  loading=true;
  try{
    const keys=[PK,LK,TK,DK,AK,PRK,AC,NK];if(!photosAt||Date.now()-photosAt>300000)keys.push(PH);
    const r=await apiGetAll(keys);
    if(Array.isArray(r[PH])){photos=r[PH];photosAt=Date.now()}
    if(Array.isArray(r[NK]))notes=r[NK];
    const pick=(k,cur)=>Array.isArray(r[k])?r[k]:cur;
    const okP=Array.isArray(r[PK]),okL=Array.isArray(r[LK]);
    people=pick(PK,people);log=pick(LK,log);tasks=pick(TK,tasks);done=pick(DK,done);
    if(Array.isArray(r[AK])){admins=r[AK];adminsLoaded=true}
    profiles=pick(PRK,profiles);accts=pick(AC,accts);if(Array.isArray(r[AC]))acctsOk=true;mergeUsers();
    $('conn').style.display='none';
    cacheSave();
    if(okP&&okL){
      const ids=new Set(people.map(p=>p.id));
      const clean=log.filter(v=>ids.has(v.personId));
      if(clean.length!==log.length){log=clean;try{await apiSet(LK,log)}catch(e){}}
    }
  }catch(e){if(TOKEN&&e!==0)$('conn').style.display='block'}
  finally{loading=false}
  refresh();syncAdmin();regMe();checkReport();checkMentions();retryRename();checkNotes();askBirth();pullNames();initPush();
}
/* ===== إضافات خدمتي: أعياد الميلاد / المنشن / الإحصائيات / الصور / تغيير الاسم ===== */
const ST_Y=7,ST_R=14; /* أيام: أخضر لحد 7، أصفر لحد 14، أحمر بعد كده أو لو ما اتعملتش خالص */
const PENDK='fdk_pend_rename';

/* عيد الميلاد في أول سجل الافتقاد + زرار اتصال */
function regBday(){
  const el=$('bdayReg');if(!el)return;
  const n=new Date(),bd=people.filter(p=>{if(!p.birthdate)return false;const d=new Date(p.birthdate);return !isNaN(d)&&d.getMonth()===n.getMonth()&&d.getDate()===n.getDate()});
  const tel=v=>String(v||'').replace(/[^\d+]/g,'');
  el.innerHTML=bd.length?`<div class="bdreg"><h3><span class="bcake">🎂</span> النهاردة عيد ميلاد <span class="bpop">🎉</span></h3>${bd.map(p=>{
    const a=(p.phone||'').trim(),b=(p.phone2||'').trim();
    let act='',sub='';
    if(a||b){
      /* في رقم: الزرار يفتح برنامج الاتصال بالرقم */
      act=`<a class="gobtn" href="tel:${attr(tel(a||b))}">📞 اذهب له</a>`+(a&&b?`<a class="gobtn alt" href="tel:${attr(tel(b))}" aria-label="الرقم الإضافي">📱</a>`:'');
      sub=`<small class="bnum" dir="ltr">${esc([a,b].filter(Boolean).join(' / '))}</small>`;
    }else{
      /* مفيش رقم: علامة حمرا، والزرار يفتح بيانات الشخص */
      act=`<button type="button" class="gobtn" onclick="info('${p.id}')">📋 اذهب له</button>`;
      sub=`<small class="nonum">⚠️ لا يوجد رقم</small>`;
    }
    return `<div class="bdr"><i class="bav">${esc((p.name||'?').trim().charAt(0))}</i><span class="bn"><b>${esc(p.name)}</b>${sub}</span><div class="cs">${act}</div></div>`}).join('')}</div>`:'';
}
function goPerson(id){
  go('reg');if($('q')&&$('q').value){$('q').value='';render()}
  setTimeout(()=>{const el=$('r-'+id);if(!el)return;el.scrollIntoView({behavior:'smooth',block:'center'});el.classList.remove('hl');void el.offsetWidth;el.classList.add('hl')},120);
}

/* لما حد يمنشنك في افتقاد */
function checkMentions(){
  if(!ME||$('mov').classList.contains('on'))return;
  const u=me(),key='fdk_ment_'+u;let seen={};
  try{seen=JSON.parse(localStorage.getItem(key)||'{}')}catch(e){}
  const fresh=log.filter(v=>norm(v.servant)===u&&v.by&&norm(v.by)!==u&&!seen[v.id]);
  if(!fresh.length)return;
  fresh.forEach(v=>seen[v.id]=1);
  try{localStorage.setItem(key,JSON.stringify(seen))}catch(e){}
  modal(`<h2>🔔 اتمنشنت!</h2>${fresh.map(v=>`<div class="dl">🌱 <b>${esc(v.by)}</b> منشنك في افتقاد <b>${esc(v.personName||'')}</b> واتحسبلك نص شجرة<small>${fmt(v.date)}</small></div>`).join('')}<div class="acts"><button class="btn" onclick="closeM()">تمام 🙏</button></div>`);
}

/* ===== إحصائيات الخدمة (للأدمن) ===== */
function durTxt(d){
  if(d<=0)return 'النهاردة';if(d===1)return 'يوم';if(d===2)return 'يومين';if(d<11)return d+' أيام';if(d<14)return d+' يوم';
  if(d<30){const w=Math.floor(d/7);return w===2?'أسبوعين':w+' أسابيع'}
  const m=Math.floor(d/30);return m===1?'شهر':m===2?'شهرين':m<11?m+' شهور':m+' شهر';
}
function stCol(ms){
  if(!ms)return {c:'r',d:null};
  const d=Math.max(0,Math.floor((Date.now()-ms)/864e5));
  return {c:d<=ST_Y?'g':d<=ST_R?'y':'r',d};
}
const photoOf=u=>{const p=photos.find(x=>x.id===u);return p&&typeof p.img==='string'&&p.img.indexOf('data:image/')===0?p.img:''};
const miniAv=(u,n)=>{const im=photoOf(u);return `<span class="mav">${im?`<img src="${attr(im)}" alt="">`:esc(String(n).trim().split(/\s+/).slice(0,2).map(w=>w[0]).join(''))}</span>`};
function renderStats(){
  const box=$('stList');if(!box||!isAdmin()||!$('s-stats').classList.contains('on'))return;
  const now=new Date(),s=wkStart(now),e=wkEnd(s),wk=ymd(s);
  const T=x=>new Date(x.date).getTime()||0,last=a=>a.reduce((m,x)=>Math.max(m,T(x)),0);
  const custom=weekTasks(wk).filter(t=>!t.def),R={g:0,y:1,r:2},O={r:0,y:1,g:2};
  const rows=gNames().map(([u,nm])=>{
    const m=[
      {ic:'🏠',l:'الافتقاد',neg:'ما افتقدش',...stCol(last(log.filter(x=>norm(x.servant)===u))),w:myVisits(u,s,e).length},
      {ic:'⛪',l:'القداس',neg:'محضرش قداس',...stCol(last(done.filter(x=>norm(x.user)===u&&x.taskId==='d_mass'))),w:myDone(u,'d_mass',wk).length},
      {ic:'🕘',l:'الاجتماع بدري',neg:'محضرش الاجتماع',...stCol(last(done.filter(x=>norm(x.user)===u&&x.taskId==='d_meet'))),w:myDone(u,'d_meet',wk).length}
    ];
    const o=m.reduce((a,x)=>R[x.c]>R[a]?x.c:a,'g');
    return {u,nm,m,o,cd:custom.filter(t=>myDone(u,t.id,wk).length).length};
  }).sort((a,b)=>O[a.o]-O[b.o]||a.nm.localeCompare(b.nm,'ar'));
  const cnt=k=>rows.filter(r=>r.o===k).length,f=$('stf').value,list=f==='all'?rows:rows.filter(r=>r.o===f);
  $('stCount').textContent=rows.length;
  $('stSum').innerHTML=`<div class="stat"><b>${cnt('g')}</b><span><i class="dot g"></i>تمام</span></div><div class="stat"><b>${cnt('y')}</b><span><i class="dot y"></i>تحذير</span></div><div class="stat"><b>${cnt('r')}</b><span><i class="dot r"></i>محتاج متابعة</span></div>`;
  $('stLg').innerHTML=`<i class="dot g"></i>لحد ${ST_Y} أيام &nbsp; <i class="dot y"></i>لحد ${ST_R} يوم &nbsp; <i class="dot r"></i>أكتر من كده أو ما اتعملتش خالص — محسوبة على المهام`;
  box.innerHTML=list.length?list.map(r=>`<div class="pc s${r.o==='r'?'r2':r.o}"><h3><span>${miniAv(r.u,r.nm)}<a href="#" style="color:inherit;text-decoration:none" onclick="openProf('${attr(r.u)}');return false">${esc(r.nm)}</a></span><span class="dot ${r.o}"></span></h3>
    ${r.m.map(x=>`<div class="sr"><span>${x.ic} ${x.l}<small class="t${x.c}">${x.d===null?x.neg+' لحد دلوقتي':x.c==='g'?(x.d===0?'آخر مرة: النهاردة':'آخر مرة من '+durTxt(x.d)):x.neg+' بقاله '+durTxt(x.d)}</small></span><b><i class="dot ${x.c}"></i>${x.w}<small style="display:inline"> الأسبوع ده</small></b></div>`).join('')}
    ${custom.length?`<div class="sr"><span>🎯 مهام الأسبوع الإضافية</span><b>${r.cd}/${custom.length}</b></div>`:''}</div>`).join(''):`<div class="empty"><b>مفيش حد في الفلتر ده</b></div>`;
}
$('stf').onchange=renderStats;

/* ===== صورة البروفايل ===== */
const canPhoto=u=>!!ME&&(u===me()||isAdmin());
const canRename=u=>!!ME&&(u===me()||(isAdmin()&&accts.some(a=>norm(a.name)===u)));
function resizeImg(file,size=160){
  return new Promise((res,rej)=>{
    const url=URL.createObjectURL(file),im=new Image();
    im.onerror=()=>{URL.revokeObjectURL(url);rej(new Error('img'))};
    im.onload=()=>{
      URL.revokeObjectURL(url);
      const c=document.createElement('canvas');c.width=c.height=size;
      const x=c.getContext('2d'),m=Math.min(im.width,im.height),sx=(im.width-m)/2,sy=(im.height-m)/2;
      x.fillStyle='#fff';x.fillRect(0,0,size,size);x.drawImage(im,sx,sy,m,m,0,0,size,size);
      res(c.toDataURL('image/jpeg',0.78));
    };
    im.src=url;
  });
}
function pickPhoto(u){
  if(!canPhoto(u))return;
  const inp=document.createElement('input');inp.type='file';inp.accept='image/*';
  inp.onchange=async()=>{
    const f=inp.files&&inp.files[0];if(!f)return;
    if(!/^image\//.test(f.type))return toast('اختار صورة بس',1);
    let img;try{img=await resizeImg(f)}catch(e){return toast('الصورة دي مش مفهومة، جرّب صورة تانية',1)}
    const old=photos,en={id:u,img,date:new Date().toISOString()};
    photos=[...photos.filter(x=>x.id!==u),en];renderProfile();toast('✅ اتغيّرت الصورة');
    mutate(PH,c=>[...c.filter(x=>x.id!==u),en]).then(()=>{photosAt=Date.now();cacheSave()}).catch(()=>{photos=old;renderProfile();toast('تعذّر حفظ الصورة — حاول تاني',1)});
  };
  inp.click();
}

/* ===== تغيير الاسم (مرة كل أسبوع للخادم، والأدمن براحته) ===== */
function nameForm(u,nm){
  if(!canRename(u))return;
  const adm=isAdmin();
  if(!adm){
    const left=(+ME.lastRename||0)+7*864e5-Date.now();
    if(left>0)return toast(`تقدر تغيّر اسمك تاني بعد ${Math.ceil(left/864e5)} يوم`,1);
  }
  modal(`<h2>✏️ تغيير الاسم</h2><p style="text-align:center;color:var(--soft);margin-top:0">${adm?'كأدمن تقدر تغيّر الاسم براحتك.':'تقدر تغيّر اسمك مرة واحدة كل أسبوع. نقاطك وأشجارك هتفضل معاك.'}</p><div class="f"><label>الاسم الجديد</label><input id="nn" maxlength="40" value="${attr(nm)}"></div><div class="acts"><button class="btn ghost" onclick="closeM()">إلغاء</button><button class="btn" id="nnok">حفظ</button></div>`);
  $('nnok').onclick=()=>doRename(u,nm,$('nn').value);
  $('nn').onkeydown=e=>{if(e.key==='Enter')doRename(u,nm,$('nn').value)};
}
async function doRename(u,old,raw){
  const nn=String(raw||'').trim().replace(/\s+/g,' ').slice(0,40);
  if(!nn)return toast('اكتب الاسم الجديد',1);
  const nk=norm(nn);
  if(nn===old)return closeM();
  if(gNames().some(([k])=>k===nk&&k!==u))return toast('الاسم ده مستخدم قبل كده',1);
  const self=u===me(),a=accts.find(x=>norm(x.name)===u),username=self?myId():(a?a.id:'');
  if(!username)return toast('مش لاقي حساب للشخص ده',1);
  const adm=isAdmin(),btn=$('nnok');btn.disabled=true;btn.textContent='جاري الحفظ...';
  let d;
  try{d=await call({action:'rename',username,newName:nn,adminPass:adm?ADMIN_CODE:''})}
  catch(e){btn.disabled=false;btn.textContent='حفظ';return e===0?undefined:toast(netMsg(e),1)}
  if(d&&d.error){btn.disabled=false;btn.textContent='حفظ';return toast(d.error,1)}
  closeM();
  if(self){ME={...ME,name:nn,lastRename:adm?ME.lastRename:(d&&d.lastRename)||Date.now()};afterLogin()}
  try{localStorage.setItem(PENDK,JSON.stringify({old,nn}))}catch(e){}
  try{await migrateName(u,old,nn);try{localStorage.removeItem(PENDK)}catch(e){}toast('✅ اتغيّر الاسم')}
  catch(e){toast('الاسم اتغيّر، بس تحديث السجلات هيكمّل تلقائي — اتأكد من النت',1)}
  refresh();if($('s-prof').classList.contains('on'))openProf(nk);
}
/* بينقل النقاط والبروفايل والصورة للاسم الجديد (آمن لو اتكرر) */
async function migrateName(u,old,nn){
  const ok=norm(old),nk=norm(nn),is=x=>norm(x)===ok;
  const fx=[
    [LK,c=>c.map(v=>v&&(is(v.servant)||is(v.by))?{...v,servant:is(v.servant)?nn:v.servant,by:is(v.by)?nn:v.by}:v)],
    [DK,c=>c.map(d=>d&&is(d.user)?{...d,user:nn}:d)],
    [PRK,c=>c.map(p=>p&&p.id===ok?{...p,id:nk,name:nn}:p)],
    [PH,c=>c.map(p=>p&&p.id===ok?{...p,id:nk}:p)],
    [AC,c=>c.map(a=>a&&is(a.name)?{...a,name:nn}:a)],
    [AK,c=>c.map(a=>a&&is(a.name)?{...a,name:nn}:a)],
    [PK,c=>c.map(p=>p&&p.lastServant&&p.lastServant.split(' و ').some(is)?{...p,lastServant:p.lastServant.split(' و ').map(n=>is(n)?nn:n).join(' و ')}:p)]
  ];
  log=fx[0][1](log);done=fx[1][1](done);profiles=fx[2][1](profiles);photos=fx[3][1](photos);accts=fx[4][1](accts);admins=fx[5][1](admins);people=fx[6][1](people);
  cacheSave();
  await Promise.all(fx.map(([k,f])=>mutate(k,f)));
}
function retryRename(){
  let p=null;try{p=JSON.parse(localStorage.getItem(PENDK)||'null')}catch(e){}
  if(!p||!p.old||!p.nn||!TOKEN)return;
  migrateName(norm(p.old),p.old,p.nn).then(()=>{try{localStorage.removeItem(PENDK)}catch(e){}refresh()}).catch(()=>{});
}

/* ===== الإشعارات جوه الموقع (بتوصل لكل الناس + إشعار المتصفح لو مفعّل) ===== */
const myNotes=()=>{const ids=myIds();return notes.filter(n=>n&&n.id&&(n.to==='all'||ids.includes(String(n.to||'').toLowerCase())))};
const noteSeen=()=>{try{return JSON.parse(localStorage.getItem('fdk_nseen_'+me())||'{}')}catch(e){return {}}};
const noteSave=s=>{try{localStorage.setItem('fdk_nseen_'+me(),JSON.stringify(s))}catch(e){}};
const noteHTML=(n,del)=>`<div class="dl"><b>${esc(n.title||'خدمتي')}</b>${del?`<button class="ic" style="float:left" title="مسح الرسالة" onclick="delNote('${attr(n.id)}')">🗑</button>`:''}<br>${esc(n.message||'')}<small>${fmt(n.date)}${del?(n.to==='all'||!n.to?' · للكل':' · رسالة خاصة'):''}</small></div>`;
function noteBadge(){
  const el=$('noteN');if(!el||!ME)return;
  const s=noteSeen(),n=myNotes().filter(x=>!s[x.id]).length;
  el.textContent=n||'';el.style.display=n?'inline-block':'none';
}
function noteSys(n){
  try{
    if(!('Notification' in window)||Notification.permission!=='granted')return;
    const o={body:n.message||'',icon:'icon-192.png',badge:'icon-192.png',dir:'rtl',lang:'ar',tag:n.id||undefined};
    if('serviceWorker' in navigator)navigator.serviceWorker.getRegistration().then(r=>r?r.showNotification(n.title||'خدمتي',o):new Notification(n.title||'خدمتي',o)).catch(()=>{});
    else new Notification(n.title||'خدمتي',o);
  }catch(e){}
}
const notePop=()=>{try{return JSON.parse(localStorage.getItem('fdk_npop_'+me())||'{}')}catch(e){return {}}};
const notePopSave=s=>{try{localStorage.setItem('fdk_npop_'+me(),JSON.stringify(s))}catch(e){}};
function checkNotes(){
  if(!ME)return;
  const s=noteSeen(),pp=notePop(),lim=Date.now()-7*864e5;
  myNotes().forEach(n=>{if(new Date(n.date).getTime()<lim)s[n.id]=1}); /* القديم (أكتر من أسبوع) مايزعجش حد */
  const fresh=myNotes().filter(n=>!s[n.id]&&!pp[n.id]);
  if(!fresh.length){noteSave(s);noteBadge();return}
  if($('mov').classList.contains('on')){noteBadge();return}
  /* بيظهر في النافذة آخر رسالة اتبعتت بس، والباقي بيفضل في الجرس (مش بيتكرر) */
  const last=fresh.slice().sort((x,y)=>new Date(x.date)-new Date(y.date)).pop();
  fresh.forEach(n=>{pp[n.id]=1});notePopSave(pp);
  s[last.id]=1;noteSys(last);
  noteSave(s);noteBadge();
  modal(`<h2>🔔 إشعار جديد</h2>${noteHTML(last)}<div class="acts"><button class="btn" onclick="closeM()">تمام 🙏</button></div>`);
}
/* مسح رسالة (للأدمن بس) — بيتمسح من عند الكل */
function delNote(id){
  if(!isAdmin())return toast('ده للأدمن بس 🛡️',1);
  const n=notes.find(x=>x&&x.id===id);if(!n)return;
  modal(`<h2>مسح الرسالة</h2><p style="text-align:center;color:var(--soft)">هتتمسح الرسالة دي من عند كل الناس:<br>"${esc(String(n.message||'').slice(0,80))}"</p><div class="acts"><button class="btn ghost" id="ndNo">إلغاء</button><button class="btn" id="ndYes" style="background:#e0455a">🗑 امسح</button></div>`);
  $('ndNo').onclick=showNotes;
  $('ndYes').onclick=()=>{
    const old=notes;notes=notes.filter(x=>x&&x.id!==id);noteBadge();showNotes();
    mutate(NK,c=>c.filter(x=>x&&x.id!==id)).then(()=>{try{cacheSave()}catch(e){}toast('اتمسحت الرسالة 🗑')}).catch(()=>{notes=old;noteBadge();toast('تعذّر المسح — حاول تاني',1)});
  };
}
function showNotes(){
  const adm=isAdmin(),all=adm?notes.filter(n=>n&&n.id):myNotes(),mine=myNotes(),s=noteSeen();mine.forEach(n=>s[n.id]=1);noteSave(s);noteBadge();
  const canAsk='Notification' in window&&Notification.permission==='default';
  modal(`<h2>🔔 إشعاراتي</h2>${all.length?all.slice(-20).reverse().map(n=>noteHTML(n,adm)).join(''):'<div class="empty" style="border:0">مفيش إشعارات لسه</div>'}${canAsk?'<div class="acts"><button class="btn ghost" id="notePerm">🔔 فعّل إشعارات التليفون</button></div>':''}<div class="acts"><button class="btn" onclick="closeM()">إغلاق</button></div>`);
  if($('notePerm'))$('notePerm').onclick=()=>{try{Notification.requestPermission().then(p=>{toast(p==='granted'?'✅ اتفعّلت إشعارات التليفون':'ما اتفعّلتش',p!=='granted');if(p==='granted')initPush(true)})}catch(e){}};
}
$('noteBtn').onclick=()=>{
  if(!ME)return toast('سجّل دخول الأول',1);
  side(false);showNotes();
};

/* ===== تاريخ ميلاد الخادم (بيتطلب أول مرة، وبيظهر للأدمن يوم عيد ميلاده) ===== */
let acctsOk=false;
const myAcct=()=>accts.find(a=>a.id===myId());
function birthForm(auto){
  if(!ME)return;
  const a=myAcct(),today=ymd(new Date());
  modal(`<h2>🎂 تاريخ ميلادك</h2><p style="text-align:center;color:var(--soft);margin-top:0">${auto?'اكتب تاريخ ميلادك عشان الأدمن يفتكر عيد ميلادك ويهنّيك 🎉':'تقدر تعدّل تاريخ ميلادك من هنا.'}</p><div class="f"><label>تاريخ الميلاد</label><input type="date" id="bd_in" min="1930-01-01" max="${today}" value="${attr((a&&a.birthdate)||'')}"></div><div class="acts"><button class="btn ghost" id="bd_skip">${auto?'بعدين':'إلغاء'}</button><button class="btn" id="bd_ok">حفظ</button></div>`);
  $('bd_skip').onclick=()=>{if(auto){try{localStorage.setItem('fdk_bdskip_'+myId(),String(Date.now()))}catch(e){}}closeM()};
  $('bd_ok').onclick=()=>saveBirth($('bd_in').value);
}
function saveBirth(v,silent){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||v<'1930-01-01'||v>ymd(new Date()))return silent?0:toast('اكتب تاريخ ميلاد صحيح',1);
  const id=myId(),a=myAcct(),old=accts;
  const en={...(a||{id,name:ME.name,email:ME.username||ME.email||'',date:new Date().toISOString()}),birthdate:v};
  if(!silent)closeM();
  if(ME)ME.birthdate=v;
  accts=a?accts.map(x=>x.id===id?en:x):[...accts,en];refresh();cacheSave();if(!silent)toast('✅ اتحفظ تاريخ ميلادك 🎂');
  mutate(AC,c=>c.some(x=>x.id===id)?c.map(x=>x.id===id?{...x,birthdate:v}:x):[...c,en]).catch(()=>{accts=old;refresh();if(!silent)toast('تعذّر الحفظ — حاول تاني',1)});
}
/* اتشال طلب تاريخ الميلاد من جوه البرنامج — بقى إجباري وقت إنشاء الحساب.
   هنا بس بننقل التاريخ اللي اتكتب في التسجيل لقسم الحسابات (من غير أي رسالة) */
function askBirth(){
  if(!ME||!acctsOk||!ME.birthdate)return;
  const a=myAcct();if(a&&a.birthdate)return;
  saveBirth(ME.birthdate,true);
}
/* للأدمن بس: الخدام اللي عيد ميلادهم النهاردة */
function servBday(){
  if(!isAdmin())return;
  const n=new Date(),m=n.getMonth()+1,d=n.getDate();
  const l=accts.filter(a=>{if(!a||!a.birthdate)return false;const p=String(a.birthdate).split('-').map(Number);return p[1]===m&&p[2]===d});
  if(!l.length)return;
  if($('bdays'))$('bdays').innerHTML+=`<div class="bday">🎂 النهاردة عيد ميلاد الخادم: <b>${l.map(a=>esc(a.name)).join(' و ')}</b></div>`;
  if($('bdayReg'))$('bdayReg').innerHTML+=`<div class="bdreg"><h3>🎂 عيد ميلاد خادم النهاردة</h3>${l.map(a=>`<div class="bdr"><span>🎉 <b>${esc(a.name)}</b></span></div>`).join('')}</div>`;
}

document.querySelectorAll('.atab').forEach(b=>b.onclick=()=>setMode(b.dataset.m));
$('a_ok').onclick=doAuth;['a_user','a_pass','a_code','a_name'].forEach(i=>$(i).onkeydown=e=>{if(e.key==='Enter')doAuth()});
$('a_forgot').onclick=()=>setMode('forgot');$('a_back').onclick=()=>setMode('login');
$('logoutBtn').onclick=()=>logout();$('sendBtn').onclick=sendNote;
$('acq').oninput=renderAccts;$('gsel').onchange=renderGarden;$('psel').onchange=renderProfile;$('gmsel').onchange=renderGarden;
upLock();setMode('login');
/* ===== قسم الإنجيل ===== */
const BIBLE_BOOKS=[{"n":"التكوين","p":2,"e":65,"c":[2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,17,18,20,22,22,24,25,26,28,30,31,33,34,35,37,39,41,42,43,44,46,47,49,50,51,53,55,56,57,59,60,61,63,64]},{"n":"الخروج","p":66,"e":120,"c":[66,67,68,69,70,71,73,74,76,77,79,79,82,83,84,85,87,88,89,90,91,92,94,95,96,97,99,100,102,104,106,106,108,109,111,112,114,115,117,119]},{"n":"اللاويين","p":121,"e":157,"c":[121,122,122,123,125,125,127,129,130,131,132,134,134,137,139,140,142,143,144,145,146,147,148,150,151,154,156]},{"n":"العدد","p":158,"e":210,"c":[158,160,161,163,165,167,168,171,172,173,175,176,177,178,180,182,184,184,186,187,188,190,192,193,194,195,197,198,199,201,202,204,205,207,208,209]},{"n":"التثنية","p":211,"e":256,"c":[211,213,214,216,219,220,221,222,223,224,225,227,228,229,230,232,233,234,235,236,237,239,240,241,242,244,245,246,248,250,251,253,255,256]},{"n":"يشوع","p":257,"e":287,"c":[257,258,259,260,261,262,263,264,266,267,270,271,272,273,274,276,276,277,278,281,281,283,285,285]},{"n":"القضاة","p":288,"e":317,"c":[288,289,290,292,293,294,296,298,299,302,303,304,305,306,307,308,310,310,312,313,316]},{"n":"راعوث","p":318,"e":321,"c":[318,319,320,321]},{"n":"صموئيل الأول","p":322,"e":361,"c":[322,323,325,326,327,328,329,330,331,332,333,334,336,337,340,341,342,345,346,347,349,350,351,353,354,356,357,358,359,360,361]},{"n":"صموئيل الثاني","p":362,"e":395,"c":[362,363,364,366,367,368,369,371,372,372,373,375,376,378,380,381,383,384,386,388,389,391,392,393]},{"n":"الملوك الأول","p":396,"e":435,"c":[396,398,400,402,403,404,406,408,411,413,414,416,418,420,421,423,425,426,428,429,431,433]},{"n":"الملوك الثاني","p":436,"e":473,"c":[436,437,438,439,442,443,445,446,448,449,451,452,453,455,456,458,459,461,463,465,466,467,468,470,472]},{"n":"أخبار الأيام الأول","p":474,"e":509,"c":[474,476,478,479,480,481,483,485,486,487,488,490,491,492,493,494,495,496,497,498,499,500,501,502,503,504,505,507,508]},{"n":"أخبار الأيام الثاني","p":510,"e":552,"c":[510,511,512,513,514,514,516,518,519,520,521,522,523,524,525,525,526,527,529,529,531,532,533,534,536,537,538,539,540,542,543,544,546,547,549,550]},{"n":"عزرا","p":553,"e":565,"c":[553,553,555,556,557,558,559,561,562,563]},{"n":"نحميا","p":566,"e":582,"c":[566,566,567,569,570,571,572,574,575,577,578,579,581]},{"n":"أستير","p":583,"e":592,"c":[583,584,585,586,587,588,589,589,590,592]},{"n":"أيوب","p":593,"e":620,"c":[593,594,595,595,596,596,597,598,598,599,600,600,601,601,602,603,603,604,604,605,606,607,607,608,608,609,609,610,610,611,612,613,613,614,615,615,616,617,618,619,619,620]},{"n":"المزامير","p":621,"e":706,"c":[]},{"n":"أمثال","p":707,"e":731,"c":[707,708,708,709,710,711,712,712,713,714,715,715,716,717,717,718,719,720,720,721,722,723,723,724,725,726,727,727,728,729,730]},{"n":"الجامعة","p":732,"e":741,"c":[732,733,734,735,735,736,737,738,739,740,740,741]},{"n":"نشيد الأنشاد","p":742,"e":749,"c":[742,743,744,744,745,746,747,748]},{"n":"إشعياء","p":750,"e":809,"c":[750,751,752,753,753,755,755,756,757,758,760,760,761,762,763,763,764,765,765,766,767,768,769,769,770,771,772,772,774,775,776,777,778,779,779,780,781,783,784,784,786,787,788,789,791,792,792,793,794,795,796,797,798,798,799,800,800,801,802,803,804,805,805,806,807,808]},{"n":"إرميا","p":810,"e":876,"c":[810,811,812,813,815,816,817,819,820,821,822,823,824,826,827,828,829,830,831,832,833,834,835,837,838,840,841,842,843,845,846,848,850,851,852,853,855,856,858,859,860,861,862,863,864,865,866,866,868,870,872,875]},{"n":"مراثي إرميا","p":877,"e":882,"c":[877,878,879,880,881]},{"n":"حزقيال","p":883,"e":941,"c":[883,884,884,886,886,887,888,889,890,891,892,893,894,895,896,897,899,900,902,902,905,906,907,909,910,911,912,914,915,916,917,918,919,921,922,923,924,926,927,928,931,932,933,935,936,937,939,940]},{"n":"دانيآل","p":942,"e":960,"c":[942,943,945,947,949,950,952,953,955,956,957,959]},{"n":"هوشع","p":961,"e":969,"c":[961,961,962,963,963,964,964,965,966,967,967,968,968,969]},{"n":"يوئيل","p":970,"e":973,"c":[970,971,972]},{"n":"عاموس","p":974,"e":981,"c":[974,974,975,976,977,978,979,980,980]},{"n":"عوبديا","p":982,"e":983,"c":[982]},{"n":"يونان","p":984,"e":986,"c":[984,985,985,986]},{"n":"ميخا","p":987,"e":992,"c":[987,988,988,989,990,991,991]},{"n":"ناحوم","p":993,"e":995,"c":[993,993,994]},{"n":"حبقوق","p":996,"e":998,"c":[996,997,998]},{"n":"صفنيا","p":999,"e":1001,"c":[999,1000,1001]},{"n":"حجي","p":1002,"e":1004,"c":[1002,1003]},{"n":"زكريا","p":1005,"e":1016,"c":[1005,1006,1007,1007,1008,1008,1009,1010,1011,1012,1012,1013,1014,1015]},{"n":"ملاخي","p":1017,"e":1020,"c":[1017,1018,1019,1020]},{"n":"إنجيل متى","p":1021,"e":1067,"c":[1021,1022,1023,1024,1025,1027,1029,1030,1032,1034,1035,1036,1039,1041,1043,1044,1046,1047,1048,1050,1051,1053,1055,1057,1058,1060,1064,1066]},{"n":"إنجيل مرقس","p":1068,"e":1097,"c":[1068,1070,1071,1073,1074,1076,1078,1080,1081,1084,1086,1088,1090,1091,1094,1096]},{"n":"إنجيل لوقا","p":1098,"e":1147,"c":[1098,1101,1103,1104,1106,1108,1110,1113,1115,1118,1120,1123,1125,1127,1129,1130,1131,1133,1135,1137,1139,1140,1143,1145]},{"n":"إنجيل يوحنا","p":1148,"e":1184,"c":[1148,1150,1151,1152,1154,1156,1159,1161,1163,1165,1167,1169,1171,1173,1174,1175,1176,1177,1179,1181,1183]},{"n":"أعمال الرسل","p":1185,"e":1230,"c":[1185,1186,1188,1189,1191,1193,1193,1196,1197,1199,1201,1203,1204,1206,1207,1209,1211,1213,1214,1216,1217,1219,1221,1222,1224,1225,1227,1229]},{"n":"رسالة بولس الرسول إلى أهل رومية","p":1231,"e":1249,"c":[1231,1232,1233,1234,1235,1236,1237,1238,1240,1241,1242,1244,1244,1245,1246,1248]},{"n":"رسالة بولس الرسول الأولى إلى أهل كورنثوس","p":1250,"e":1267,"c":[1250,1251,1252,1253,1253,1254,1255,1256,1257,1258,1259,1261,1262,1262,1264,1266]},{"n":"رسالة بولس الرسول الثانية إلى أهل كورنثوس","p":1268,"e":1279,"c":[1268,1269,1270,1270,1271,1272,1273,1274,1275,1275,1276,1277,1278]},{"n":"رسالة بولس الرسول إلى أهل غلاطية","p":1280,"e":1286,"c":[1280,1281,1282,1283,1284,1285]},{"n":"رسالة بولس الرسول إلى أهل أفسس","p":1287,"e":1292,"c":[1287,1288,1288,1289,1290,1291]},{"n":"رسالة بولس الرسول إلى أهل فيلبي","p":1293,"e":1297,"c":[1293,1294,1295,1296]},{"n":"رسالة بولس الرسول إلى أهل كولوسي","p":1298,"e":1302,"c":[1298,1299,1300,1301]},{"n":"رسالة بولس الرسول الأولى إلى أهل تسالونيكي","p":1303,"e":1306,"c":[1303,1303,1304,1305,1306]},{"n":"رسالة بولس الرسول الثانية إلى أهل تسالونيكي","p":1307,"e":1309,"c":[1307,1307,1308]},{"n":"رسالة بولس الرسول الأولى إلى تيموثاوس","p":1310,"e":1315,"c":[1310,1311,1311,1312,1313,1314]},{"n":"رسالة بولس الرسول الثانية إلى تيموثاوس","p":1316,"e":1319,"c":[1316,1317,1318,1318]},{"n":"رسالة بولس الرسول إلى تيطس","p":1320,"e":1322,"c":[1320,1321,1321]},{"n":"رسالة بولس الرسول إلى فليمون","p":1323,"e":1324,"c":[1323]},{"n":"الرسالة إلى العبرانيين","p":1325,"e":1337,"c":[1325,1325,1326,1327,1328,1328,1329,1330,1331,1332,1334,1335,1336]},{"n":"رسالة يعقوب","p":1338,"e":1342,"c":[1338,1339,1340,1341,1341]},{"n":"رسالة بطرس الرسول الأولى","p":1343,"e":1348,"c":[1343,1344,1345,1346,1347]},{"n":"رسالة بطرس الرسول الثانية","p":1349,"e":1351,"c":[1349,1350,1351]},{"n":"رسالة يوحنا الرسول الأولى","p":1352,"e":1356,"c":[1352,1352,1354,1355,1356]},{"n":"رسالة يوحنا الرسول الثانية","p":1357,"e":1357,"c":[1357]},{"n":"رسالة يوحنا الرسول الثالثة","p":1358,"e":1358,"c":[1358]},{"n":"رسالة يهوذا","p":1359,"e":1360,"c":[1359]},{"n":"رؤيا يوحنا اللاهوتي","p":1361,"e":1383,"c":[1361,1362,1364,1365,1365,1366,1367,1368,1369,1370,1370,1371,1372,1373,1375,1375,1376,1377,1378,1379,1380,1382]}];
(function(){
  var PDF_URL='alkitabalmuqaddas.pdf';
  var LIB='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
  var WORKER='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  var TOTAL=1383, OT=39;
  var $=function(i){return document.getElementById(i)};
  var pdf=null,page=2,loading=null,task=null,zoom=1,night=false,inited=false,busy=false,again=false;
  var cache={};

  function save(){try{localStorage.setItem('bib_state',JSON.stringify({p:page,z:zoom,n:night}))}catch(e){}}
  function load(){try{var s=JSON.parse(localStorage.getItem('bib_state')||'{}');if(s.p>=1&&s.p<=TOTAL)page=s.p;if(s.z)zoom=s.z;night=!!s.n}catch(e){}}

  function loadLib(){
    if(window.pdfjsLib)return Promise.resolve();
    return new Promise(function(ok,no){
      var s=document.createElement('script');s.src=LIB;s.onload=ok;s.onerror=function(){no(new Error('lib'))};
      document.head.appendChild(s);
    });
  }
  function open(){
    if(loading)return loading;
    loading=loadLib().then(function(){
      /* العامل (worker) من دومين تاني: نشغّله عن طريق blob */
      try{
        var blob=new Blob(['importScripts("'+WORKER+'");'],{type:'text/javascript'});
        pdfjsLib.GlobalWorkerOptions.workerSrc=URL.createObjectURL(blob);
      }catch(e){pdfjsLib.GlobalWorkerOptions.workerSrc=WORKER}
      return pdfjsLib.getDocument({url:PDF_URL,disableAutoFetch:true,disableStream:false,rangeChunkSize:262144}).promise;
    }).then(function(d){pdf=d;return d}).catch(function(e){loading=null;throw e});
    return loading;
  }

  function bookOf(p){
    for(var i=BIBLE_BOOKS.length-1;i>=0;i--)if(p>=BIBLE_BOOKS[i].p)return i;
    return -1;
  }
  function chapOf(bi,p){
    var c=BIBLE_BOOKS[bi].c,r=-1;
    for(var i=0;i<c.length;i++){if(p>=c[i])r=i;else break}
    return r;
  }

  function fillBooks(){
    var h='<option value="i">📑 الفهرس</option><optgroup label="العهد القديم">';
    BIBLE_BOOKS.forEach(function(b,i){
      if(i===OT)h+='</optgroup><optgroup label="العهد الجديد">';
      h+='<option value="'+i+'">'+b.n+'</option>';
    });
    $('bibBook').innerHTML=h+'</optgroup>';
  }
  function fillChaps(bi){
    var sel=$('bibChap');
    if(bi<0){sel.innerHTML='<option>—</option>';sel.disabled=true;return}
    var b=BIBLE_BOOKS[bi],h='';
    if(b.c.length){for(var i=0;i<b.c.length;i++)h+='<option value="'+b.c[i]+'">أصحاح '+(i+1)+'</option>';sel.disabled=false}
    else{h='<option value="'+b.p+'">'+b.n+'</option>';sel.disabled=true}
    sel.innerHTML=h;
  }
  function sync(){
    var bi=bookOf(page);
    $('bibBook').value=(page<=1||bi<0)?'i':String(bi);
    if(page>1&&bi>=0){
      if($('bibChap').dataset.b!==String(bi)){fillChaps(bi);$('bibChap').dataset.b=bi}
      var ci=chapOf(bi,page);
      if(ci>=0)$('bibChap').value=String(BIBLE_BOOKS[bi].c[ci]);
    }else{fillChaps(-1);$('bibChap').dataset.b=''}
    $('bibNum').value=page;
    $('bibOf').textContent='من '+TOTAL;
    $('bibPrev').disabled=page<=1;$('bibNext').disabled=page>=TOTAL;
    $('bibZoom').textContent=Math.round(zoom*100)+'%';
    $('bibWrap').classList.toggle('night',night);
    $('bibNight').textContent=night?'☀️ نهاري':'🌙 ليلي';
  }

  function msg(t,err){
    $('bibMsg').style.display=t?'block':'none';
    $('bibMsg').textContent=t||'';
    $('bibMsg').classList.toggle('err',!!err);
  }

  function render(){
    if(busy){again=true;return}
    busy=true;again=false;
    sync();save();
    var wanted=page;
    msg('⏳ جاري تحميل الصفحة…');
    open().then(function(d){
      return d.getPage(wanted);
    }).then(function(pg){
      var cv=$('bibCanvas'),box=$('bibWrap');
      var avail=Math.min(box.clientWidth-8,820);
      var base=pg.getViewport({scale:1});
      var scale=(avail/base.width)*zoom;
      var dpr=Math.min(window.devicePixelRatio||1,2.5);
      var vp=pg.getViewport({scale:scale*dpr});
      var off=document.createElement('canvas');
      off.width=Math.floor(vp.width);off.height=Math.floor(vp.height);
      var ctx=off.getContext('2d');
      task=pg.render({canvasContext:ctx,viewport:vp});
      return task.promise.then(function(){
        cv.width=off.width;cv.height=off.height;
        cv.style.width=Math.floor(vp.width/dpr)+'px';
        cv.getContext('2d').drawImage(off,0,0);
        msg('');
        prefetch(wanted+1);
      });
    }).catch(function(e){
      if(e&&e.name==='RenderingCancelledException')return;
      msg('تعذّر تحميل ملف الإنجيل. تأكد إن ملف alkitabalmuqaddas.pdf مرفوع جنب index.html بنفس الاسم.',true);
    }).then(function(){
      busy=false;
      if(again||wanted!==page)render();
    });
  }
  function prefetch(n){
    if(!pdf||n>TOTAL||cache[n])return;
    cache[n]=1;pdf.getPage(n).catch(function(){});
  }

  function setPage(p,scroll){
    p=Math.max(1,Math.min(TOTAL,parseInt(p,10)||1));
    page=p;render();
    if(scroll!==false)window.scrollTo({top:0,behavior:'smooth'});
  }

  function init(){
    if(inited){render();return}
    inited=true;load();fillBooks();
    $('bibBook').onchange=function(){
      var v=this.value;
      if(v==='i')setPage(1);else setPage(BIBLE_BOOKS[+v].p);
    };
    $('bibChap').onchange=function(){setPage(this.value)};
    $('bibPrev').onclick=function(){setPage(page-1)};
    $('bibNext').onclick=function(){setPage(page+1)};
    $('bibNum').onchange=function(){setPage(this.value)};
    $('bibNum').onkeydown=function(e){if(e.key==='Enter'){this.blur()}};
    $('bibZin').onclick=function(){zoom=Math.min(2.5,+(zoom+.15).toFixed(2));render()};
    $('bibZout').onclick=function(){zoom=Math.max(.6,+(zoom-.15).toFixed(2));render()};
    $('bibNight').onclick=function(){night=!night;sync();save()};
    /* سحب بالإصبع على الموبايل: شمال = التالي، يمين = السابق (كتاب عربي) */
    var x0=null,y0=null;
    var w=$('bibWrap');
    w.addEventListener('touchstart',function(e){if(e.touches.length===1){x0=e.touches[0].clientX;y0=e.touches[0].clientY}else x0=null},{passive:true});
    w.addEventListener('touchend',function(e){
      if(x0===null||zoom>1.05)return;
      var t=e.changedTouches[0],dx=t.clientX-x0,dy=t.clientY-y0;x0=null;
      if(Math.abs(dx)>70&&Math.abs(dx)>Math.abs(dy)*1.6){dx<0?setPage(page+1):setPage(page-1)}
    },{passive:true});
    document.addEventListener('keydown',function(e){
      if(!$('s-bible').classList.contains('on'))return;
      var t=(e.target.tagName||'').toLowerCase();if(t==='input'||t==='select'||t==='textarea')return;
      if(e.key==='ArrowLeft')setPage(page+1);else if(e.key==='ArrowRight')setPage(page-1);
    });
    var rt;window.addEventListener('resize',function(){clearTimeout(rt);rt=setTimeout(function(){if($('s-bible').classList.contains('on'))render()},250)});
    render();
  }
  window.bibleInit=init;
})();

/* ===== إضافات الأدمن: كل الحسابات للمنشن / نقاط بسبب / باسورد / حذف حساب / إشعارات التليفون ===== */
let srvUsers=[];
/* بيضيف كل اللي عاملين حساب (من السيرفر) لقائمة الحسابات عشان يظهروا في المنشن والبروفايل */
function mergeUsers(){
  srvUsers.forEach(u=>{
    const id=String(u.username||'').toLowerCase();if(!id)return;
    const a=accts.find(x=>String(x.id).toLowerCase()===id);
    if(a){if(!a.birthdate&&u.birthdate)a.birthdate=u.birthdate}
    else if(u.name)accts.push({id,name:String(u.name),email:id,birthdate:u.birthdate||'',srv:true});
  });
}
let namesAt=0;
async function pullNames(){
  if(!ME||Date.now()-namesAt<120000)return;
  try{
    const d=await call({action:'names'});
    if(d&&Array.isArray(d.users)){namesAt=Date.now();srvUsers=d.users;
      const n=accts.length;mergeUsers();if(accts.length!==n){renderGarden();renderProfile();renderAccts();renderStats()}}
  }catch(e){}
}
/* أسباب النقاط = المهام (الثابتة + أي مهمة اتضافت) + سبب تاني */
function reasonList(){
  const m=new Map();
  [...DEFAULTS,...tasks].forEach(t=>{const k=norm(t.title);if(k&&!m.has(k))m.set(k,{id:t.id,title:t.title})});
  return [...m.values()];
}
function pointsForm(name){
  if(!isAdmin()||!name)return;
  const rs=reasonList();
  modal(`<h2>⭐ إدي نقاط</h2><p style="text-align:center;color:var(--soft);margin-top:0">لـ <b style="color:var(--amber)">${esc(name)}</b> — كل نقطة = نص شجرة 🌱 وبتتحسب في البروفايل وتشكيلة الشهر</p>
  <div class="f"><label>السبب</label><select id="pt_r">${rs.map((r,i)=>`<option value="${i}">✅ ${esc(r.title)}</option>`).join('')}<option value="o">✏️ سبب تاني...</option></select></div>
  <div class="f" id="pt_of" style="display:none"><label>اكتب السبب</label><input id="pt_o" maxlength="60" placeholder="مثلاً: ساعد في تنظيم الرحلة"></div>
  <div class="f"><label>عدد النقاط</label><input type="number" id="pt_n" min="1" max="50" value="1" inputmode="numeric"></div>
  <div class="acts"><button class="btn ghost" onclick="closeM()">إلغاء</button><button class="btn" id="pt_ok">إدّي النقاط</button></div>`);
  $('pt_r').onchange=()=>{$('pt_of').style.display=$('pt_r').value==='o'?'block':'none'};
  $('pt_ok').onclick=()=>{
    const n=Math.floor(+$('pt_n').value||0);if(n<1||n>50)return toast('اكتب عدد من 1 لـ 50',1);
    let r;
    if($('pt_r').value==='o'){const t=$('pt_o').value.trim();if(!t)return toast('اكتب السبب',1);r={id:'bonus',title:t}}
    else r=rs[+$('pt_r').value];
    const now=new Date().toISOString(),wk=ymd(wkStart(new Date()));
    const ens=Array.from({length:n},()=>({id:uid(),taskId:r.id,week:wk,title:r.title,user:name,date:now,by:ME?ME.name:'',bonus:true}));
    closeM();done=[...done,...ens];refresh();toast(`⭐ اتضاف ${n} نقطة لـ ${name} (${n/2} شجرة)`);
    const ids=new Set(ens.map(x=>x.id));
    mutate(DK,c=>[...c,...ens]).catch(()=>{done=done.filter(x=>!ids.has(x.id));refresh();toast('تعذّر حفظ النقاط — حاول تاني',1)});
  };
}
/* الباسورد: القديم متشفّر ومحدش يقدر يشوفه (حتى الأدمن)، فالأدمن بيحط باسورد جديد ويبعته للخادم */
function passForm(a){
  if(!isAdmin())return;
  const rnd=Math.random().toString(36).slice(2,8);
  modal(`<h2>🔑 باسورد ${esc(a.name)}</h2><p style="text-align:center;color:var(--soft);margin-top:0">الباسورد القديم متشفّر لأمان الحسابات ومحدش يقدر يشوفه. اكتب باسورد جديد (أو سيب المقترح) وابعته للخادم.</p>
  <div class="f"><label>الباسورد الجديد</label><input id="pw_n" dir="ltr" value="${attr(rnd)}"></div>
  <div class="acts"><button class="btn ghost" onclick="closeM()">إلغاء</button><button class="btn" id="pw_ok">حفظ الباسورد</button></div>`);
  $('pw_ok').onclick=async()=>{
    const pw=$('pw_n').value.trim();if(pw.length<6)return toast('الباسورد لازم 6 حروف أو أكتر',1);
    const b=$('pw_ok');b.disabled=true;b.textContent='جاري الحفظ...';
    try{
      const d=await call({action:'adminSetPass',username:a.id,password:pw,adminPass:ADMIN_CODE});
      if(d.error){b.disabled=false;b.textContent='حفظ الباسورد';return toast(d.error,1)}
      modal(`<h2>✅ اتغيّر الباسورد</h2><div class="dl"><small>الحساب</small><span dir="ltr">${esc(a.id)}</span></div><div class="dl"><small>الباسورد الجديد</small><b dir="ltr" style="font-size:20px;color:var(--amber)">${esc(pw)}</b></div><p style="color:var(--soft);font-size:13px">ابعته لـ ${esc(a.name)} وهو يقدر يغيّره بعدين من «نسيت كلمة السر».</p><div class="acts"><button class="btn" onclick="closeM()">تمام</button></div>`);
    }catch(e){b.disabled=false;b.textContent='حفظ الباسورد';if(e!==0)toast(netMsg(e),1)}
  };
}
function delAcct(a){
  if(!isAdmin())return;
  if(String(a.id).toLowerCase()===myId().toLowerCase())return toast('مينفعش تمسح حسابك وانت داخل بيه',1);
  modal(`<h2>🗑 حذف الحساب</h2><p style="text-align:center;color:var(--soft)">هتمسح حساب <b style="color:var(--amber)">${esc(a.name)}</b> (<span dir="ltr">${esc(a.id)}</span>) ومش هيقدر يدخل بيه تاني.<br>نشاطه القديم (الافتقاد والمهام) هيفضل محفوظ في السجل.</p>
  <div class="acts"><button class="btn ghost" onclick="closeM()">إلغاء</button><button class="btn red" id="da_ok">حذف نهائي</button></div>`);
  $('da_ok').onclick=async()=>{
    const b=$('da_ok');b.disabled=true;b.textContent='جاري الحذف...';
    try{
      const d=await call({action:'delUser',username:a.id,adminPass:ADMIN_CODE});
      if(d.error){b.disabled=false;b.textContent='حذف نهائي';return toast(d.error,1)}
      const id=String(a.id).toLowerCase(),gone=x=>String(x&&x.id).toLowerCase()===id;
      closeM();accts=accts.filter(x=>!gone(x));srvUsers=srvUsers.filter(u=>String(u.username).toLowerCase()!==id);admins=admins.filter(x=>!gone(x));
      refresh();cacheSave();toast('✅ اتمسح الحساب');
      mutate(AC,c=>c.filter(x=>!gone(x))).catch(()=>{});
      mutate(AK,c=>c.filter(x=>!gone(x))).catch(()=>{});
    }catch(e){b.disabled=false;b.textContent='حذف نهائي';if(e!==0)toast(netMsg(e),1)}
  };
}

/* ===== إشعارات التليفون (بتوصل حتى لو البرنامج مقفول) عن طريق Firebase =====
   حط بيانات مشروع Firebase هنا (الخطوات في الرد). لو فاضية، الإشعارات بتشتغل جوه البرنامج بس */
const FIREBASE={
  apiKey:'',
  projectId:'',
  messagingSenderId:'',
  appId:'',
  vapidKey:''
};
const FB_V='10.12.2';
function loadJs(src){return new Promise((ok,no)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=no;document.head.appendChild(s)})}
let pushBusy=false;
async function initPush(force){
  if(pushBusy||!ME||!FIREBASE.apiKey||!FIREBASE.vapidKey)return;
  if(!('Notification' in window)||!('serviceWorker' in navigator)||Notification.permission!=='granted')return;
  const key='fdk_push_'+myId();
  try{const t=+localStorage.getItem(key+'_at');if(!force&&t&&Date.now()-t<864e5)return}catch(e){}
  pushBusy=true;
  try{
    if(!window.firebase){await loadJs(`https://www.gstatic.com/firebasejs/${FB_V}/firebase-app-compat.js`);await loadJs(`https://www.gstatic.com/firebasejs/${FB_V}/firebase-messaging-compat.js`)}
    if(!firebase.apps.length)firebase.initializeApp(FIREBASE);
    const reg=await navigator.serviceWorker.ready;
    const tok=await firebase.messaging().getToken({vapidKey:FIREBASE.vapidKey,serviceWorkerRegistration:reg});
    if(tok){const d=await call({action:'pushSub',pushToken:tok});if(d&&d.success){try{localStorage.setItem(key+'_at',String(Date.now()))}catch(e){}if(force)toast('✅ إشعارات التليفون شغالة')}}
  }catch(e){if(force)toast('تعذّر تفعيل إشعارات التليفون',1)}
  finally{pushBusy=false}
}

try{const sv=localStorage.getItem('fdk_sec');if(sv&&sv!=='home'&&$('s-'+sv))go(sv)}catch(e){}
boot();
setInterval(render,60000);
const canPoll=()=>TOKEN&&!document.hidden&&!$('mov').classList.contains('on')&&Date.now()>=hold;
setInterval(()=>{if(canPoll())load()},60000);
document.addEventListener('visibilitychange',()=>{if(canPoll())load()});
setInterval(()=>{if(!ME)return;const k=ymd(wkStart(new Date()));if(k!==curWk)renderTasks();else wkHead()},30000);