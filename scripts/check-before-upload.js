#!/usr/bin/env node
// ============================================================================================
// בדיקה אוטומטית לפני כל העלאה של SiteBoss (12.12.2026)
// רצה לבד לפני כל push (.git/hooks/pre-push) — נכשלה = לא מעלים. אפשר גם ידנית:
//     node scripts/check-before-upload.js
// 1. בדיקות קבצים: index.html זהה ל-siteboss.html, הקוד תקין, כל טקסט קיים בעברית ובערבית,
//    ואין קובץ CNAME במאגר הזה (היה מפנה את הכתובת של מחמוד ומשאיר את הנתונים שלו מאחור).
// 2. הרצה אמיתית בדפדפן בלי חלון (Edge/Chrome), על עותקים בלי ענן (Firebase כבוי + חסום):
//    - "המעבר של מחמוד": הגרסה שבאוויר עכשיו + נתונים בהיקף שלו → הגרסה החדשה על אותו טלפון:
//      אף רשומה לא משתנה, הכפתורים באותו סדר, והוא לא נזרק למסך הרשמה.
//    - כל המסכים נפתחים בלי שגיאות, בעברית ובערבית, ברוחב טלפון (375) בלי גלישה לצד.
//    - הרשמה של מנהל חדש עובדת (בלי ענן = נכנס מיד).
// ============================================================================================
'use strict';
const fs = require('fs'), path = require('path'), http = require('http'), os = require('os');
const cp = require('child_process'), vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const HOOK = process.argv.includes('--hook');
// התקנה במחשב חדש: node scripts/check-before-upload.js --install  (כותב .git/hooks/pre-push)
if (process.argv.includes('--install')) {
  const hp = path.join(ROOT, '.git', 'hooks', 'pre-push');
  fs.writeFileSync(hp, '#!/bin/sh\n# SiteBoss: בדיקה אוטומטית לפני כל העלאה (scripts/check-before-upload.js). נכשלה = ההעלאה נעצרת.\nexec node scripts/check-before-upload.js --hook\n');
  try { fs.chmodSync(hp, 0o755); } catch (e) {}
  console.log('✅ הותקן: ' + hp); process.exit(0);
}
const GIT = ['-c', 'safe.directory=*'];
const fails = [], notes = [];
const fail = m => fails.push(m), note = m => notes.push(m);

function git(args, opts) {
  return cp.execFileSync('git', GIT.concat(args), Object.assign({ cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] }, opts || {}));
}

// ---------- מה בודקים: בהעלאה — הגרסה שנדחפת; ידנית — מה שבתיקייה ----------
let SHA = null, OLD_REF = 'origin/master';
function readStdin() { try { return fs.readFileSync(0, 'utf8'); } catch (e) { return ''; } }
if (HOOK) {
  const lines = readStdin().split('\n').map(l => l.trim().split(/\s+/)).filter(a => a.length === 4);
  const zero = /^0+$/;
  const l = lines.find(a => !zero.test(a[1]));
  if (!l) { console.log('בדיקה לפני העלאה: אין מה לבדוק (מחיקה/ללא שינוי).'); process.exit(0); }
  SHA = l[1];
  if (!zero.test(l[3])) { try { git(['cat-file', '-e', l[3]]); OLD_REF = l[3]; } catch (e) {} }
  const stamp = path.join(ROOT, '.git', 'sb-check-pass');
  try { if (fs.readFileSync(stamp, 'utf8').trim() === SHA) { console.log('בדיקה לפני העלאה: הגרסה הזו כבר נבדקה ועברה ✓'); process.exit(0); } } catch (e) {}
}
function readNew(name) { return SHA ? git(['show', SHA + ':' + name]) : fs.readFileSync(path.join(ROOT, name), 'utf8'); }
function readNewBuf(name) { try { return SHA ? cp.execFileSync('git', GIT.concat(['show', SHA + ':' + name]), { cwd: ROOT, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] }) : fs.readFileSync(path.join(ROOT, name)); } catch (e) { return null; } }
function readOld(name) { try { return git(['show', OLD_REF + ':' + name]); } catch (e) { return null; } }
function existsNew(name) {
  if (!SHA) return fs.existsSync(path.join(ROOT, name));
  try { git(['cat-file', '-e', SHA + ':' + name]); return true; } catch (e) { return false; }
}

// ================================ 1. בדיקות קבצים ================================
const app = readNew('siteboss.html');
const idx = readNew('index.html');
const admin = readNew('admin.html');
if (app !== idx) fail('index.html לא זהה ל-siteboss.html (צריך: cp siteboss.html index.html)');

function checkScripts(name, html) {
  const re = /<script(\b[^>]*)>([\s\S]*?)<\/script>/g; let m, i = 0;
  while ((m = re.exec(html))) {
    i++; const code = m[2]; if (!code.trim()) continue;
    try {
      if (/module/.test(m[1])) new Function('return (async()=>{' + code.replace(/^\s*import[\s\S]*?from\s*['"][^'"]+['"];?/mg, '') + '})');
      else new Function(code);
    } catch (e) { fail(name + ': שגיאת תחביר בסקריפט ' + i + ' — ' + e.message); }
  }
}
checkScripts('siteboss.html', app);
checkScripts('admin.html', admin);

(function checkStrings() {
  const start = app.indexOf('const STRINGS=');
  if (start < 0) { fail('לא נמצא STRINGS'); return; }
  let i = app.indexOf('{', start), d = 0, j = i;
  for (; j < app.length; j++) { if (app[j] === '{') d++; else if (app[j] === '}') { d--; if (!d) break; } }
  const ctx = {};
  try { vm.runInNewContext('S=' + app.slice(i, j + 1), ctx); } catch (e) { fail('STRINGS לא נקרא: ' + e.message); return; }
  const S = ctx.S, he = Object.keys(S.he || {}), ar = Object.keys(S.ar || {});
  const onlyHe = he.filter(k => !(k in S.ar)), onlyAr = ar.filter(k => !(k in S.he));
  if (onlyHe.length) fail('טקסטים בלי ערבית: ' + onlyHe.join(', '));
  if (onlyAr.length) fail('טקסטים בלי עברית: ' + onlyAr.join(', '));
  const used = new Set();
  for (const r of app.matchAll(/data-tp?="([A-Za-z0-9_]+)"/g)) used.add(r[1]);
  for (const r of app.matchAll(/\bT\('([A-Za-z0-9_]+)'\)/g)) used.add(r[1]);
  const missing = [...used].filter(k => !(k in S.he) || !(k in S.ar));
  if (missing.length) fail('טקסטים שבשימוש וחסרים: ' + missing.join(', '));
  const empty = he.filter(k => S.he[k] === '').concat(ar.filter(k => S.ar[k] === ''));
  if (empty.length) fail('טקסטים ריקים: ' + empty.join(', '));
  note('טקסטים: ' + he.length + ' בעברית, ' + ar.length + ' בערבית');
})();

try { JSON.parse(readNew('manifest.json').replace(/^﻿/, '')); } catch (e) { fail('manifest.json לא תקין: ' + e.message); }
if (!existsNew('sw.js')) fail('sw.js חסר');
// סיור ההיכרות: האפליקציה מפנה לקבצים האלה (נוצרים ב-scripts/make-tour-media.js)
if (/function openTour\(/.test(app)) {
  const need = ['he', 'ar'].flatMap(l => [1, 2, 3, 4, 5].map(n => 'tour/' + l + '-' + n + '.webp').concat(['tour/siteboss-' + l + '.mp4', 'tour/poster-' + l + '.jpg']));
  const miss = need.filter(f => !existsNew(f));
  if (miss.length) fail('חסרים קבצי סיור (להריץ node scripts/make-tour-media.js ולהוסיף ל-git): ' + miss.join(', '));
}
// השומר של מחמוד: אסור שתהיה כתובת משלו למאגר הזה
if (existsNew('CNAME')) fail('יש קובץ CNAME במאגר — זה יפנה את הכתובת של המנהלים הקיימים (מחמוד) ויאבד להם את הנתונים. למחוק!');
try {
  const wf = readNew('.github/workflows/new-address.yml');
  if (wf.indexOf("if: github.repository == 'arnonyoram-lang/siteboss-app'") < 0) fail('new-address.yml: חסר התנאי שמריץ אותו רק במאגר siteboss-app');
} catch (e) { /* אין קובץ — לא חובה */ }

// מספר גרסה: האפליקציה השתנתה → DK_VER חייב להשתנות (כדי שביומן התקלות יהיה ברור מאיזו גרסה כל תקלה)
(function checkVersion() {
  const ver = h => { const m = /var DK_VER='([^']+)'/.exec(h || ''); return m ? m[1] : null; };
  const nv = ver(app), old = readOld('siteboss.html'), ov = ver(old);
  if (!nv) { fail("חסר DK_VER בראש הסקריפט של siteboss.html"); return; }
  if (old && old !== app && ov && ov === nv) fail("האפליקציה השתנתה אבל DK_VER נשאר " + nv + " — לעדכן (למשל " + new Date().toISOString().slice(0, 10).replace(/-/g, '.') + "-2)");
  else note('גרסה: ' + nv + (ov && ov !== nv ? ' (הייתה ' + ov + ')' : ''));
})();

// ================================ 2. הרצה בדפדפן ================================
const FB_LINE = 'if (FIREBASE_CONFIG && FIREBASE_CONFIG.projectId) {';
function noCloud(html, label) {
  const n = html.split(FB_LINE).length - 1;
  if (n !== 1) throw new Error(label + ': שורת החיבור לענן השתנתה (' + n + ' מופעים) — הבדיקה לא תרוץ מול הענן האמיתי. לעדכן את FB_LINE בבדיקה.');
  return html.replace(FB_LINE, 'if (false) {');
}
function findBrowser() {
  const c = [
    process.env['ProgramFiles(x86)'] + '\\Microsoft\\Edge\\Application\\msedge.exe',
    process.env.ProgramFiles + '\\Microsoft\\Edge\\Application\\msedge.exe',
    process.env.ProgramFiles + '\\Google\\Chrome\\Application\\chrome.exe',
    process.env['ProgramFiles(x86)'] + '\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  ];
  return c.find(p => p && fs.existsSync(p));
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

function cdp(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl); let id = 0; const pend = new Map(), subs = [];
    ws.onopen = () => resolve({
      send(method, params) { const i = ++id; ws.send(JSON.stringify({ id: i, method, params: params || {} })); return new Promise((r, j) => pend.set(i, { r, j })); },
      on(fn) { subs.push(fn); }, close() { try { ws.close(); } catch (e) {} }
    });
    ws.onerror = e => reject(new Error('CDP: ' + (e.message || 'websocket error')));
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.j(new Error(m.error.message)) : p.r(m.result); }
      else subs.forEach(f => f(m));
    };
  });
}

// --- קוד שרץ בתוך הדף ---
const PAGE_HELPERS = String.raw`
window.__w = ms => new Promise(r => setTimeout(r, ms));
window.__img = function(w,h,t){var c=document.createElement('canvas');c.width=w;c.height=h;var x=c.getContext('2d');x.fillStyle='#3a6';x.fillRect(0,0,w,h);x.fillStyle='#fff';x.font='bold 20px sans-serif';x.fillText(t,8,h/2);for(var i=0;i<30;i++){x.fillStyle='rgba(0,0,0,'+(i%7)/20+')';x.fillRect((i*37)%w,(i*53)%h,18,18);}return c.toDataURL('image/jpeg',0.7);};
window.__sig = function(t){var c=document.createElement('canvas');c.width=260;c.height=90;var x=c.getContext('2d');x.strokeStyle='#0A1A2F';x.lineWidth=3;x.beginPath();x.moveTo(10,55);for(var i=0;i<10;i++)x.lineTo(20+i*22,25+((i*31)%45));x.stroke();x.fillText(t,190,80);return c.toDataURL('image/png');};
window.__fp = async function(){
  async function h(s){var b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return Array.from(new Uint8Array(b)).slice(0,10).map(function(x){return x.toString(16).padStart(2,'0');}).join('');}
  var keys=[];for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(/^(sb_journals|sb_defects|sb_safety|sb_settings|dk_incidents|dk_permits|dk_onboard|dk_equipment|dk_trainings|dk_journal_serial|dk_messages|dk_briefs|dk_features|pres_)/.test(k))keys.push(k);}
  keys.sort();var out={};for(var j=0;j<keys.length;j++)out[keys[j]]=await h(localStorage.getItem(keys[j]));
  var vault=await new Promise(function(res){var rq=indexedDB.open('dk_vault');rq.onerror=function(){res('none');};rq.onsuccess=function(){var db=rq.result;if(!db.objectStoreNames.contains('photos')){db.close();res('empty');return;}
    var tx=db.transaction('photos','readonly'),st=tx.objectStore('photos'),ks=st.getAllKeys(),vs=st.getAll();tx.oncomplete=function(){var a=ks.result.map(function(k,i){return k+'='+String(vs.result[i]).length;}).sort();db.close();res(a.length+':'+a.join('|'));};tx.onerror=function(){db.close();res('err');};};});
  out.__vault=await h(vault);out.__vaultCount=vault.split(':')[0];
  var btns=Array.prototype.slice.call(document.querySelectorAll('#s-home .home-btn')).filter(function(b){return b.offsetParent;}).map(function(b){return b.id;});
  return {data:out,btns:btns,screen:(document.querySelector('.screen.active')||{}).id};
};
`;
const SEED = String.raw`(async function(){
  await DKV.ready;
  var base=Date.now()-320*864e5,day=864e5,names=['Somchai','Anan','אחמד','מוחמד','Nikolai','Abebe','Wang Lei','Ravi'],langs=['th','th','ar','ar','ru','am','zh','hi'];
  var ws=[];for(var i=0;i<60;i++){var t=base+i*36e5*5;ws.push({id:t,ts:t,date:new Date(t).toISOString(),name:names[i%8]+' '+(i+1),workerType:i%3?'israeli':'foreign',permit:String(30000000+i*7919),permitPhoto:__img(240,150,'P'+i),heightPhoto:i%3?null:__img(240,150,'H'+i),heightExp:i%3?'':'2027-0'+(1+i%9)+'-15',lang:langs[i%8],signature:__sig('w'+i),project:'מגדלי הים',by:'מחמוד בדיקה',phone:'05'+(20000000+i),contractor:['שפיר','אלקטרה','דניה'][i%3],facePhoto:__img(90,90,'F'+i)});}
  ws.reverse();
  var js=[];for(var j=0;j<300;j++){var t2=base+j*day;js.push({id:t2,serial:j+1,date:new Date(t2).toISOString(),ts:t2,text:'יומן עבודה '+(j+1),workers:[{trade:'טפסנים',count:4},{trade:'ברזלנים',count:3}],weather:0,delays:j%6?'':'עיכוב בטון',tasks:'המשך',photos:j%10?[]:[__img(320,240,'J'+(j+1))],managerSign:__sig('j'+j),manager:'מחמוד בדיקה',locked:true,supervisorApproval:j%5?null:{name:'מפקח',sign:__sig('s'+j),ts:t2+36e5},lang:'he'});}
  js.reverse();
  var ds=[];for(var d=0;d<150;d++){var t3=base+d*day+5e6;ds.push({id:t3,ts:t3,date:new Date(t3).toISOString(),desc:'ליקוי '+(d+1),floor:String(d%12),area:'דירה '+d,contractor:'שפיר',deadline:'',severity:['urgent','normal','low'][d%3],status:['open','progress','done'][d%3],photos:d%10?[]:[__img(320,240,'D'+d)]});}
  ds.reverse();
  var qs=(typeof getActiveQs==='function'?getActiveQs():[]).slice(0,12);
  var ss=[];for(var s=0;s<120;s++){var t4=base+s*day+7e6,ans={};qs.forEach(function(q,qi){ans[q.qKey]=(qi===1&&s%6===0)?'fail':'ok';});ss.push({id:t4,ts:t4,date:new Date(t4).toISOString(),stages:[],stageLabel:'כללי',answers:ans,questions:qs,signature:__sig('s'+s),lang:'he',gps:null});}
  ss.reverse();
  var tr=[];for(var k=0;k<40;k++){var w=ws[k],t5=base+150*day+k*day;tr.push({id:t5,ts:t5,kind:'training',workerId:w.id,workerName:w.name,date:new Date(t5).toISOString().slice(0,10),notes:'עבודה בגובה',lang:w.lang,sign:__sig('t'+k),by:'מחמוד בדיקה',project:'מגדלי הים'});}
  tr.reverse();
  var inc=[];for(var n=0;n<10;n++){var t6=base+n*day*15+9e6;inc.push({id:t6,ts:t6,date:new Date(t6).toISOString(),type:'near',desc:'כמעט תאונה '+n,photos:[]});}
  var msgs=[];for(var m=0;m<12;m++)msgs.push({ts:base+m*day*15,title:'הודעה מהמשרד '+(m+1),body:'תוכן',link:''});msgs.reverse();
  saveJSON('sb_journals',js);saveJSON('sb_defects',ds);saveJSON('sb_safety',ss);saveJSON('dk_trainings',tr);saveJSON('dk_incidents',inc);saveJSON('dk_messages',msgs);saveJSON('dk_journal_serial',js.length);
  for(var p=0;p<30;p++){var dd=new Date(Date.now()-(p+1)*day);var key='pres_'+dd.getFullYear()+'-'+('0'+(dd.getMonth()+1)).slice(-2)+'-'+('0'+dd.getDate()).slice(-2);localStorage.setItem(key,JSON.stringify([{name:'Somchai 1',trade:'טפסן',inTs:dd.getTime()}]));}
  var ok=await dkSaveVaulted('dk_onboard','onboard',ws);
  await __w(2500);
  return {ok:ok,workers:getOnboarded().length,journals:loadJSON('sb_journals',[]).length};
})()`;
const WALK = String.raw`(async function(lang){
  var R={lang:lang,bad:[],wide:[],visited:0};
  if(lang==='ar')setLang('ar');
  var ids=Array.prototype.slice.call(document.querySelectorAll('.screen')).map(function(s){return s.id;}).filter(function(id){return id!=='s-register'&&id!=='s-report'&&id!=='s-onboard-view';});
  async function look(label){await __w(160);var sw=document.documentElement.scrollWidth;if(sw>380)R.wide.push(label+':'+sw);
    var a=document.querySelector('.screen.active');if(a&&a.scrollWidth>a.clientWidth+4)R.wide.push(label+'(screen):'+a.scrollWidth);R.visited++;}
  for(var i=0;i<ids.length;i++){try{showScreen(ids[i]);}catch(e){R.bad.push(ids[i]+': '+e.message);}await look(ids[i]);}
  try{var j=loadJSON('sb_journals',[]);if(j[0]){showJournalReportById(j[0].id);await look('journal-report');}
      var jp=j.filter(function(x){return x.photos&&x.photos.length;})[0];if(jp){showJournalReportById(jp.id);await look('journal-report-photo');}}catch(e){R.bad.push('journal report: '+e.message);}
  try{var s=loadJSON('sb_safety',[]);if(s[0]){showSafetyReportById(s[0].id);await look('safety-report');}}catch(e){R.bad.push('safety report: '+e.message);}
  try{var w=getOnboarded();if(w[0]){viewOnboard(w[0].id);await look('worker-card');}}catch(e){R.bad.push('worker card: '+e.message);}
  try{showScreen('s-home');await look('home-again');}catch(e){R.bad.push('home: '+e.message);}
  try{if(typeof openTour==='function'){openTour(true);for(var t=0;t<5;t++){await __w(250);var im=document.querySelector('.tour-img img');if(!im||!im.complete||!im.naturalWidth)R.bad.push('tour card '+(t+1)+': picture did not load');await look('tour-'+(t+1));if(t<4)tourGo(1);}
      openTourVideo();await __w(400);var v=document.querySelector('#dk-video video');if(!v||v.error)R.bad.push('tour video: '+(v&&v.error&&v.error.code));closeTourVideo();closeTour();}}catch(e){R.bad.push('tour: '+e.message);}
  return R;
})`;

async function runBrowser() {
  const exe = findBrowser();
  if (!exe) { fail('לא נמצא Edge או Chrome להרצת הבדיקה'); return; }
  const oldApp = readOld('siteboss.html');
  if (!oldApp) note('אין גרסה קודמת להשוואה (' + OLD_REF + ') — בדיקת המעבר של מחמוד דולגה');
  const files = {
    '/__new.html': noCloud(app, 'הגרסה החדשה'),
    '/__old.html': oldApp ? noCloud(oldApp, 'הגרסה שבאוויר') : null,
    '/sw.js': readNew('sw.js'),
    '/manifest.json': readNew('manifest.json')
  };
  const server = http.createServer((req, res) => {
    const u = req.url.split('?')[0]; let body = files[u];
    if (body == null && /^\/tour\/[\w.-]+\.(webp|jpg|mp4)$/.test(u)) { body = readNewBuf(u.slice(1)); if (body) { res.writeHead(200, { 'Content-Type': u.endsWith('.webp') ? 'image/webp' : u.endsWith('.jpg') ? 'image/jpeg' : 'video/mp4' }); res.end(body); return; } }
    if (body == null) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': u.endsWith('.js') ? 'text/javascript; charset=utf-8' : u.endsWith('.json') ? 'application/json' : 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(body);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const BASE = 'http://127.0.0.1:' + server.address().port;
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-check-'));
  const br = cp.spawn(exe, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-gpu', '--disable-background-networking', '--window-size=375,812', 'about:blank'], { stdio: 'ignore' });
  let c = null;
  const errs = [];
  let phase = 'start';
  try {
    let port = null;
    for (let i = 0; i < 100 && !port; i++) { await sleep(150); try { port = fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0].trim(); } catch (e) {} }
    if (!port) throw new Error('הדפדפן לא עלה');
    let target = null;
    for (let i = 0; i < 40 && !target; i++) { try { const l = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json(); target = l.find(t => t.type === 'page'); } catch (e) {} if (!target) await sleep(150); }
    if (!target) throw new Error('אין חלון בדפדפן');
    c = await cdp(target.webSocketDebuggerUrl);
    const IGN = /navigator\.vibrate|favicon|ERR_BLOCKED_BY_CLIENT|fonts\.g|googleapis|gstatic/i;
    c.on(m => {
      if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails; const t = (d.exception && d.exception.description) || d.text; if (!IGN.test(t)) errs.push(phase + ': ' + t.split('\n').slice(0, 3).join(' | ')); }
      else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') { const t = m.params.args.map(a => a.value || a.description || '').join(' '); if (!IGN.test(t)) errs.push(phase + ' (console): ' + t.slice(0, 300)); }
      else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') { const t = m.params.entry.text + ' ' + (m.params.entry.url || ''); if (!IGN.test(t)) errs.push(phase + ' (log): ' + t.slice(0, 300)); }
    });
    await c.send('Page.enable'); await c.send('Runtime.enable'); await c.send('Log.enable'); await c.send('Network.enable');
    // ענן אמיתי — חסום לגמרי (גם אם מישהו ישכח לכבות את החיבור בעותק)
    await c.send('Network.setBlockedURLs', { urls: ['*googleapis.com*', '*gstatic.com*', '*firebaseio.com*', '*firebaseapp.com*', '*cloudfunctions.net*', '*google.com*'] });
    await c.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
    const go = async (u, wait) => {
      const loaded = new Promise(r => { const f = m => { if (m.method === 'Page.loadEventFired') r(); }; c.on(f); });
      await c.send('Page.navigate', { url: BASE + u });
      await Promise.race([loaded, sleep(20000)]);
      await sleep(wait || 900);
      await ev(PAGE_HELPERS);
    };
    const ev = async (expr) => {
      const r = await c.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, timeout: 60000 });
      if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text).split('\n')[0]);
      return r.result.value;
    };
    const seedSettings = `localStorage.setItem('sb_settings',JSON.stringify({managerName:'מחמוד בדיקה',managerPhone:'0521112233',companyName:'דניה',projectName:'מגדלי הים',lang:'he',registered:true,registeredAt:'2026-06-01T08:00:00.000Z',officePhone:'0501234567'}));
      localStorage.setItem('dk_onboard_tip','1');localStorage.setItem('dk_features',JSON.stringify({modOnboard:true,modPresence:true,modEquipment:true,modIncidents:true,modPermits:true,modReminders:true}));
      localStorage.setItem('dk_usage',JSON.stringify({modOnboard:50,modPresence:30,modJournal:20,modSafety:5}));'ok'`;

    // ---- א. המעבר של מחמוד: הגרסה שבאוויר → החדשה ----
    const startPage = oldApp ? '/__old.html' : '/__new.html';
    phase = oldApp ? 'גרסה שבאוויר' : 'גרסה חדשה';
    await go(startPage);
    await ev(seedSettings);
    await go(startPage);
    const seeded = await ev(SEED);
    if (!seeded || !seeded.ok || seeded.workers !== 60 || seeded.journals !== 300) fail('הזנת נתוני הבדיקה נכשלה: ' + JSON.stringify(seeded));
    await go(startPage, 1500);
    const before = await ev('__fp()');
    if (oldApp) {
      phase = 'גרסה חדשה (אחרי עדכון)';
      await go('/__new.html', 2500);
      const after = await ev('__fp()');
      if (after.screen !== 's-home') fail('אחרי העדכון המנהל לא במסך הבית אלא ב-' + after.screen + ' (נזרק להרשמה?)');
      if (JSON.stringify(after.btns) !== JSON.stringify(before.btns)) fail('סדר הכפתורים בבית השתנה אחרי העדכון: ' + before.btns.join(',') + ' → ' + after.btns.join(','));
      const changed = Object.keys(before.data).filter(k => before.data[k] !== after.data[k]);
      const gone = Object.keys(before.data).filter(k => !(k in after.data));
      if (changed.length) fail('נתונים השתנו בטלפון אחרי העדכון: ' + changed.join(', '));
      if (gone.length) fail('נתונים נעלמו אחרי העדכון: ' + gone.join(', '));
      if (!changed.length && !gone.length) note('המעבר של מחמוד: ' + Object.keys(before.data).length + ' סוגי נתונים + ' + before.data.__vaultCount + ' תמונות/חתימות בכספת — זהים לפני ואחרי; ' + after.btns.length + ' כפתורים באותו סדר');
    }
    // ---- ב. כל המסכים, עברית וערבית ----
    for (const lang of ['he', 'ar']) {
      phase = 'מסכים (' + lang + ')';
      await go('/__new.html', 1500);
      const r = await ev(WALK + '(' + JSON.stringify(lang) + ')');
      r.bad.forEach(b => fail('מסך נכשל (' + lang + '): ' + b));
      r.wide.forEach(w => fail('גלישה לצד ברוחב 375 (' + lang + '): ' + w));
      note('מסכים (' + lang + '): ' + r.visited + ' נפתחו');
      if (lang === 'ar') await ev("setLang('he');'ok'");
    }
    const q = await ev("localStorage.getItem('dk_err_q')||'[]'");
    const qa = JSON.parse(q); if (qa.length) fail('יומן התקלות של האפליקציה תפס ' + qa.length + ': ' + qa.map(e => e.msg).join(' | ').slice(0, 300));
    // ---- ג. מנהל חדש ----
    phase = 'הרשמה חדשה';
    await ev("localStorage.clear();new Promise(function(r){var q=indexedDB.deleteDatabase('dk_vault');q.onsuccess=q.onerror=q.onblocked=function(){r('ok');};})");
    await go('/__new.html', 1200);
    const reg = await ev(`(async function(){var s0=document.querySelector('.screen.active').id;
      document.getElementById('reg-name').value='מנהל חדש';document.getElementById('reg-phone').value='050-123-4567';submitRegistration();await __w(500);
      var st=JSON.parse(localStorage.getItem('sb_settings')||'{}');return {s0:s0,s1:document.querySelector('.screen.active').id,reg:!!st.registered,terms:!!st.consentTerms,offers:st.consentOffers,phone:st.managerPhone};})()`);
    if (reg.s0 !== 's-register') fail('מנהל חדש לא רואה מסך הרשמה (' + reg.s0 + ')');
    if (reg.s1 !== 's-home' || !reg.reg) fail('הרשמה בלי ענן לא נכנסה לבית: ' + JSON.stringify(reg));
    if (!reg.terms || reg.offers !== false || reg.phone !== '0501234567') fail('פרטי ההרשמה/ההסכמה לא נשמרו נכון: ' + JSON.stringify(reg));
    note('הרשמה חדשה: עובדת');
  } catch (e) {
    fail('ההרצה בדפדפן נעצרה (' + phase + '): ' + e.message);
  } finally {
    if (c) c.close();
    try { br.kill(); } catch (e) {}
    server.close();
    await sleep(400);
    try { fs.rmSync(prof, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) {}
  }
  errs.forEach(e => fail('שגיאה בדפדפן — ' + e));
}

(async function main() {
  const t0 = Date.now();
  console.log('🔎 בדיקה לפני העלאה' + (SHA ? ' (גרסה ' + SHA.slice(0, 7) + ', מול ' + String(OLD_REF).slice(0, 12) + ')' : ' (התיקייה, מול ' + OLD_REF + ')') + '...');
  if (!fails.length) await runBrowser();
  const sec = Math.round((Date.now() - t0) / 1000);
  notes.forEach(n => console.log('  ✓ ' + n));
  if (fails.length) {
    console.log('\n❌ הבדיקה נכשלה (' + sec + ' שניות) — לא מעלים:');
    fails.forEach(f => console.log('  • ' + f));
    process.exit(1);
  }
  console.log('✅ הבדיקה עברה (' + sec + ' שניות)');
  if (SHA) { try { fs.writeFileSync(path.join(ROOT, '.git', 'sb-check-pass'), SHA); } catch (e) {} }
  process.exit(0);
})();
