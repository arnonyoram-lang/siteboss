#!/usr/bin/env node
// ============================================================================================
// יצירת חומרי ההדרכה של SiteBoss (12.12.2026) — מריצים מחדש אחרי שינוי במסכים:
//     node scripts/make-tour-media.js            (עברית + ערבית)
//     node scripts/make-tour-media.js he         (רק עברית)
// מצלם את המסכים האמיתיים של האפליקציה (Edge/Chrome בלי חלון, עותק בלי ענן, נתוני דוגמה בדויים)
// ובונה בתיקייה tour/:
//   he-1..5.webp, ar-1..5.webp   — תמונות לסיור ההיכרות שבאפליקציה (openTour)
//   siteboss-he.mp4, siteboss-ar.mp4 — סרטון הדרכה של דקה עם כתוביות (720x1280, בלי קול)
//   poster-he.jpg, poster-ar.jpg — תמונת פתיחה לנגן
// וקובץ "סרטון הדרכה - תסריט.md" בשורש — הטקסט לקריינות, אם מקליטים קול.
// דורש: Node 22+, ffmpeg ב-PATH, Edge או Chrome. בלי התקנות npm.
// ============================================================================================
'use strict';
const fs = require('fs'), path = require('path'), http = require('http'), os = require('os'), cp = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'tour');
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-tour-'));
const LANGS = process.argv.slice(2).filter(a => /^(he|ar)$/.test(a));
if (!LANGS.length) LANGS.push('he', 'ar');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const RLM = '‏';

// ---------------------------------- הסצנות ----------------------------------
// tour: מספר הכרטיס בסיור (1-5). he/ar: שתי שורות כתובית. say: נוסח לקריינות. sec: משך בסרטון.
const SCENES = [
  { id: 'title', sec: 3.6,
    he: ['SiteBoss', 'ניהול אתר הבנייה מהטלפון', 'מדריך של דקה'], ar: ['SiteBoss', 'إدارة موقع البناء من الهاتف', 'دليل لدقيقة'],
    sayHe: 'שלום, זה SiteBoss — ניהול אתר הבנייה מהטלפון. בדקה הקרובה תראה איך מתחילים.',
    sayAr: 'مرحباً، هذا SiteBoss — إدارة موقع البناء من الهاتف. في الدقيقة القادمة سترى كيف تبدأ.' },
  { id: 'register', sec: 5.2, he: ['נרשמים פעם אחת', 'שם, טלפון, חברה ופרויקט'], ar: ['تسجّل مرة واحدة', 'الاسم، الهاتف، الشركة والمشروع'],
    sayHe: 'נרשמים פעם אחת: שם, טלפון, החברה והפרויקט.', sayAr: 'تسجّل مرة واحدة: الاسم، الهاتف، الشركة والمشروع.' },
  { id: 'sms', sec: 5.2, he: ['מקלידים את הקוד מה-SMS', 'והנתונים מגובים בענן'], ar: ['تكتب الرمز من رسالة SMS', 'وبياناتك محفوظة في السحابة'],
    sayHe: 'מקבלים קוד ב-SMS, מקלידים — ומעכשיו הנתונים מגובים בענן.', sayAr: 'يصلك رمز في رسالة SMS، تكتبه — ومن الآن بياناتك محفوظة في السحابة.' },
  { id: 'install', sec: 5.4, he: ['מוסיפים למסך הבית', 'ונפתח כמו כל אפליקציה'], ar: ['أضفه إلى الشاشة الرئيسية', 'ويُفتح مثل أي تطبيق'],
    sayHe: 'מוסיפים את האפליקציה למסך הבית, והיא נפתחת כמו כל אפליקציה.', sayAr: 'أضف التطبيق إلى الشاشة الرئيسية، فيُفتح مثل أي تطبيق.' },
  { id: 'home', tour: 1, sec: 5.2, he: ['כל בוקר מתחילים מכאן', 'יומן, ליקויים ובטיחות'], ar: ['كل صباح تبدأ من هنا', 'اليومية، العيوب والسلامة'],
    sayHe: 'כל בוקר מתחילים מכאן: יומן, ליקויים ובטיחות.', sayAr: 'كل صباح تبدأ من هنا: اليومية، العيوب والسلامة.' },
  { id: 'journal', tour: 2, sec: 6, he: ['יומן עבודה בדקה', '״המשך מאתמול״ ממלא את הצוות'], ar: ['يومية العمل بدقيقة', '«متابعة من الأمس» يملأ الطاقم'],
    sayHe: 'ביומן כותבים מה עשינו היום. "המשך מאתמול" ממלא את הצוות של אתמול.', sayAr: 'في اليومية تكتب ماذا أنجزنا اليوم. "متابعة من الأمس" يملأ طاقم الأمس.' },
  { id: 'jsign', sec: 5.2, he: ['חותמים ושומרים', 'היומן ננעל ומקבל מספר'], ar: ['وقّع واحفظ', 'اليومية تُقفل وتأخذ رقماً'],
    sayHe: 'חותמים ושומרים. היומן ננעל ומקבל מספר רץ.', sayAr: 'وقّع واحفظ. اليومية تُقفل وتأخذ رقماً متسلسلاً.' },
  { id: 'defect', tour: 3, sec: 5.6, he: ['ראית ליקוי? מצלמים', 'ושולחים לקבלן בוואטסאפ'], ar: ['رأيت عيباً؟ صوّره', 'وأرسله للمقاول بواتساب'],
    sayHe: 'ראית ליקוי? מצלמים, כותבים מילה, ושולחים לקבלן בוואטסאפ.', sayAr: 'رأيت عيباً؟ صوّره، اكتب كلمة، وأرسله للمقاول بواتساب.' },
  { id: 'safety', tour: 4, sec: 5.4, he: ['בטיחות יומית', '✅ או ❌ לכל שאלה, וחתימה'], ar: ['السلامة اليومية', '✅ أو ❌ لكل سؤال، ثم توقيع'],
    sayHe: 'בבדיקת הבטיחות עונים וי או איקס על כל שאלה, וחותמים בסוף.', sayAr: 'في فحص السلامة تجيب صح أو خطأ على كل سؤال، وتوقّع في النهاية.' },
  { id: 'digest', sec: 5, he: ['סיכום יום למשרד', 'בלחיצה אחת בוואטסאפ'], ar: ['ملخص اليوم للمكتب', 'بضغطة واحدة بواتساب'],
    sayHe: 'בסוף היום — סיכום למשרד בלחיצה אחת.', sayAr: 'في نهاية اليوم — ملخص للمكتب بضغطة واحدة.' },
  { id: 'backup', tour: 5, sec: 0 },   // רק לסיור (גיבוי + מסך הבית)
  { id: 'help', sec: 5.2, he: ['שאלה? כפתור העזרה', 'שם גם הסיור והסרטון'], ar: ['سؤال؟ زر المساعدة', 'وهناك الجولة والفيديو'],
    sayHe: 'יש שאלה? כפתור העזרה בתחתית מסך הבית. שם תמצא גם את הסיור ואת הסרטון.', sayAr: 'عندك سؤال؟ زر المساعدة في أسفل الشاشة الرئيسية. هناك تجد أيضاً الجولة والفيديو.' },
  { id: 'end', sec: 3.4, he: ['SiteBoss', 'בהצלחה באתר! 👷'], ar: ['SiteBoss', 'بالتوفيق في الموقع! 👷'],
    sayHe: 'בהצלחה באתר!', sayAr: 'بالتوفيق في الموقع!' }
];

// נתוני דוגמה (בדויים) לכל שפה
const DEMO = {
  he: { name: 'יוסי לוי', phone: '050-1234567', company: 'בונים לדוגמה בע"מ', project: 'מגדלי הדוגמה — בניין A',
    contractors: ['חשמל אור', 'אינסטלציה זרם', 'טיח ושפכטל הגליל'],
    defects: ['חסר מעקה בקומה 5', 'נזילה בחדר רחצה דירה 12', 'אריח שבור בלובי'],
    newDefect: 'סדק בקיר — קומה 3 דירה 9', jText: 'יציקת תקרה קומה 4.\nפירוק טפסנות קומה 3.\nקבלת משלוח ברזל.', tasks: 'המשך טפסנות קומה 4' },
  ar: { name: 'يوسف خطيب', phone: '050-1234567', company: 'شركة البناء النموذجية', project: 'أبراج النموذج — مبنى A',
    contractors: ['كهرباء النور', 'سباكة الأمل', 'قصارة الكرمل'],
    defects: ['ينقص درابزين في الطابق 5', 'تسرّب في حمام شقة 12', 'بلاطة مكسورة في المدخل'],
    newDefect: 'شق في الجدار — الطابق 3 شقة 9', jText: 'صبّ سقف الطابق 4.\nفكّ القوالب في الطابق 3.\nاستلام شحنة حديد.', tasks: 'متابعة القوالب في الطابق 4' }
};

// ---------------------------------- דפדפן ----------------------------------
function findBrowser() {
  const c = [process.env['ProgramFiles(x86)'] + '\\Microsoft\\Edge\\Application\\msedge.exe', process.env.ProgramFiles + '\\Microsoft\\Edge\\Application\\msedge.exe',
    process.env.ProgramFiles + '\\Google\\Chrome\\Application\\chrome.exe', process.env['ProgramFiles(x86)'] + '\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'];
  return c.find(p => p && fs.existsSync(p));
}
function cdp(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl); let id = 0; const pend = new Map(), subs = [];
    ws.onopen = () => resolve({
      send(method, params) { const i = ++id; ws.send(JSON.stringify({ id: i, method, params: params || {} })); return new Promise((r, j) => pend.set(i, { r, j })); },
      on(fn) { subs.push(fn); }, close() { try { ws.close(); } catch (e) {} }
    });
    ws.onerror = e => reject(new Error('CDP: ' + (e.message || 'websocket error')));
    ws.onmessage = ev => { const m = JSON.parse(ev.data);
      if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.j(new Error(m.error.message)) : p.r(m.result); } else subs.forEach(f => f(m)); };
  });
}
function ff(args) {
  const r = cp.spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y'].concat(args), { encoding: 'utf8', timeout: 180000 });
  if (r.status !== 0) throw new Error('ffmpeg: ' + (r.stderr || r.error || 'failed').toString().slice(0, 500));
}

const FB_LINE = 'if (FIREBASE_CONFIG && FIREBASE_CONFIG.projectId) {';
const FRAME_HTML = `<!DOCTYPE html><html dir="rtl"><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Heebo:wght@500;700;800;900&family=Space+Grotesk:wght@700&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{width:720px;height:1280px;overflow:hidden;background:#0A1A2F;color:#fff;font-family:Heebo,'Segoe UI',Tahoma,Arial,sans-serif;position:relative}
#logo{position:absolute;top:26px;left:0;right:0;text-align:center}
#logo span{font:700 30px 'Space Grotesk',Heebo,sans-serif;background:#6161FF;border-radius:10px;padding:4px 14px;letter-spacing:.5px}
#step{position:absolute;top:36px;left:34px;font:600 22px Heebo,sans-serif;color:#8ea0bd;direction:ltr}
#phone{position:absolute;top:98px;left:60px;width:600px;height:720px;border-radius:26px;overflow:hidden;background:#fff;box-shadow:0 0 0 3px #2b3c5a,0 24px 60px rgba(0,0,0,.55)}
#phone img{width:600px;height:720px;display:block}
#cap{position:absolute;left:34px;right:34px;top:850px;bottom:40px;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center}
#l1{font-weight:900;font-size:50px;line-height:1.2}
#l2{font-weight:700;font-size:38px;line-height:1.3;color:#c9d2ff;margin-top:12px}
body.big #phone,body.big #step{display:none}
body.big #logo{top:430px} body.big #logo span{font-size:76px;padding:10px 30px;border-radius:20px}
body.big #cap{top:620px;bottom:auto;height:360px;justify-content:flex-start}
body.big #l1{font-size:50px} body.big #l2{font-size:36px;margin-top:22px}
</style></head><body><div id="logo"><span>SiteBoss</span></div><div id="step"></div><div id="phone"><img id="shot"></div>
<div id="cap"><div id="l1"></div><div id="l2"></div></div></body></html>`;

const PAGE_HELPERS = String.raw`
window.__w = ms => new Promise(r => setTimeout(r, ms));
window.__noise = function(on){var s=document.getElementById('__nostyle');if(!s){s=document.createElement('style');s.id='__nostyle';document.head.appendChild(s);}
  s.textContent=on?'#toast{display:none!important}'+(on==='keepBanner'?'':'#install-banner{display:none!important}')+'*{transition:none!important;animation:none!important;caret-color:transparent!important}':'';};
window.__spot = function(sels,pad){
  var old=document.getElementById('__spot');if(old)old.remove();
  if(!sels||!sels.length)return null;
  var els=[];sels.forEach(function(s){document.querySelectorAll(s).forEach(function(e){if(e.getClientRects().length)els.push(e);});});
  if(!els.length)return null;
  var b0=els[0].getBoundingClientRect();
  if(b0.top<60||b0.bottom>innerHeight-20)els[0].scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
  if(document.scrollingElement)document.scrollingElement.scrollLeft=0;
  var r={l:1e9,t:1e9,r:-1e9,b:-1e9};
  els.forEach(function(e){var b=e.getBoundingClientRect();r.l=Math.min(r.l,b.left);r.t=Math.min(r.t,b.top);r.r=Math.max(r.r,b.right);r.b=Math.max(r.b,b.bottom);});
  pad=pad==null?6:pad;var d=document.createElement('div');d.id='__spot';
  d.style.cssText='position:fixed;z-index:2147483647;pointer-events:none;border-radius:14px;left:'+(r.l-pad)+'px;top:'+(r.t-pad)+'px;width:'+(r.r-r.l+2*pad)+'px;height:'+(r.b-r.t+2*pad)+'px;box-shadow:0 0 0 4px #6161FF,0 0 0 9999px rgba(10,26,47,.40);';
  document.body.appendChild(d);return {t:r.t,b:r.b};
};
window.__wall = function(){var c=document.createElement('canvas');c.width=900;c.height=680;var x=c.getContext('2d');
  var g=x.createLinearGradient(0,0,900,680);g.addColorStop(0,'#b9b4aa');g.addColorStop(1,'#8f8a80');x.fillStyle=g;x.fillRect(0,0,900,680);
  for(var i=0;i<5000;i++){var v=Math.random()*60-30;x.fillStyle='rgba('+(150+v|0)+','+(146+v|0)+','+(138+v|0)+',.35)';x.fillRect(Math.random()*900,Math.random()*680,3,3);}
  x.strokeStyle='#2d2a26';x.lineWidth=7;x.lineCap='round';x.beginPath();var px=420,py=20;x.moveTo(px,py);
  for(var k=0;k<14;k++){px+=Math.random()*70-35;py+=48;x.lineTo(px,py);}x.stroke();
  x.lineWidth=3;x.beginPath();x.moveTo(430,300);x.lineTo(520,360);x.lineTo(560,440);x.stroke();
  x.fillStyle='#6b6258';x.fillRect(0,600,900,80);return c.toDataURL('image/jpeg',0.82);};
window.__sig = function(cv){var x=cv.getContext('2d');var w=cv.width,h=cv.height;x.strokeStyle='#0A1A2F';x.lineWidth=Math.max(2,w/160);x.lineCap='round';x.beginPath();
  x.moveTo(w*.18,h*.62);x.bezierCurveTo(w*.25,h*.1,w*.32,h*.95,w*.4,h*.45);x.bezierCurveTo(w*.46,h*.2,w*.5,h*.8,w*.58,h*.5);x.bezierCurveTo(w*.64,h*.3,w*.7,h*.7,w*.8,h*.4);x.stroke();};
`;

function seedJs(lang) {
  const d = DEMO[lang];
  return `(async function(){
  var D=${JSON.stringify(d)};
  await DKV.ready;
  var day=864e5,now=Date.now();
  var cs=D.contractors.map(function(n,i){var k=TRADE_KEYS[i%TRADE_KEYS.length];return {name:n,trade:T(k),tradeKey:k,phone:'050000000'+(i+1)};});
  var st=JSON.parse(localStorage.getItem('sb_settings')||'{}');st.contractors=cs;localStorage.setItem('sb_settings',JSON.stringify(st));
  var wk=WKEYS.slice(0,4).map(function(k,i){return {trade:T(k),qty:[6,4,3,2][i]};});
  var y=now-day;
  saveJSON('sb_journals',[{id:y,serial:7,date:new Date(y).toISOString(),ts:y,text:D.jText,workers:wk,weather:0,delays:'',tasks:D.tasks,photos:[],manager:D.name,locked:true,lang:'${lang}'}]);
  saveJSON('dk_journal_serial',7);
  var img=__wall();
  saveJSON('sb_defects',D.defects.map(function(t,i){var id=now-(i+1)*day*2;return {id:id,ts:id,date:new Date(id).toISOString(),desc:t,floor:String(5-i),area:'',contractor:cs[i].name,deadline:'',severity:['urgent','normal','low'][i],status:['open','progress','open'][i],photos:i===0?[img]:[]};}));
  await __w(1200);
  return 'ok';
})()`;
}

async function main() {
  const exe = findBrowser(); if (!exe) throw new Error('לא נמצא Edge או Chrome');
  try { cp.execFileSync('ffmpeg', ['-hide_banner', '-version'], { stdio: 'ignore', timeout: 20000 }); } catch (e) { throw new Error('ffmpeg לא נמצא ב-PATH'); }
  fs.mkdirSync(OUT, { recursive: true });
  const app = fs.readFileSync(path.join(ROOT, 'siteboss.html'), 'utf8');
  if (app.split(FB_LINE).length !== 2) throw new Error('שורת החיבור לענן השתנתה — לעדכן FB_LINE');
  const files = { '/__app.html': app.replace(FB_LINE, 'if (false) {'), '/__frame.html': FRAME_HTML };
  const server = http.createServer((req, res) => {
    const u = decodeURIComponent(req.url.split('?')[0]);
    let body = files[u], type = 'text/html; charset=utf-8';
    if (body == null && u.startsWith('/__shots/')) { try { body = fs.readFileSync(path.join(WORK, path.basename(u))); type = 'image/png'; } catch (e) {} }
    if (body == null && /^\/(sw\.js|manifest\.json|tour\/[\w.-]+)$/.test(u)) { try { body = fs.readFileSync(path.join(ROOT, u)); type = u.endsWith('.js') ? 'text/javascript' : u.endsWith('.json') ? 'application/json' : u.endsWith('.webp') ? 'image/webp' : u.endsWith('.jpg') ? 'image/jpeg' : 'video/mp4'; } catch (e) {} }
    if (body == null) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(body);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const BASE = 'http://127.0.0.1:' + server.address().port;
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-tour-prof-'));
  const br = cp.spawn(exe, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-gpu', '--hide-scrollbars', '--window-size=720,1280', 'about:blank'], { stdio: 'ignore' });
  let c;
  try {
    let port = null;
    for (let i = 0; i < 100 && !port; i++) { await sleep(150); try { port = fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0].trim(); } catch (e) {} }
    if (!port) throw new Error('הדפדפן לא עלה');
    let target = null;
    for (let i = 0; i < 40 && !target; i++) { try { target = (await (await fetch('http://127.0.0.1:' + port + '/json/list')).json()).find(t => t.type === 'page'); } catch (e) {} if (!target) await sleep(150); }
    c = await cdp(target.webSocketDebuggerUrl);
    const errs = [];
    c.on(m => { if (m.method === 'Runtime.exceptionThrown') { const d = m.params.exceptionDetails; errs.push((d.exception && d.exception.description || d.text).split('\n')[0]); } });
    await c.send('Page.enable'); await c.send('Runtime.enable'); await c.send('Network.enable');
    await c.send('Network.setBlockedURLs', { urls: ['*gstatic.com/firebasejs*', '*firestore.googleapis.com*', '*identitytoolkit*', '*securetoken*', '*firebasestorage*', '*firebaseinstallations*', '*firebaseio.com*', '*firebaseapp.com*', '*google.com/recaptcha*', '*recaptcha.net*'] });
    await c.send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' });
    const ev = async expr => { const r = await c.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, timeout: 60000 });
      if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text).split('\n')[0]); return r.result.value; };
    const phone = () => c.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
    const go = async (u, wait) => {
      const loaded = new Promise(r => c.on(m => { if (m.method === 'Page.loadEventFired') r(); }));
      await c.send('Page.navigate', { url: BASE + u }); await Promise.race([loaded, sleep(20000)]);
      await ev('document.fonts?document.fonts.ready.then(function(){return 1;}):1'); await sleep(wait || 700); await ev(PAGE_HELPERS);
    };
    const shot = async file => {
      await ev('new Promise(function(r){requestAnimationFrame(function(){requestAnimationFrame(function(){setTimeout(function(){r(1);},120);});});})');
      const r = await c.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(WORK, file), Buffer.from(r.data, 'base64')); };

    const tourCrops = {}, rects = tourCrops;
    for (const lang of LANGS) {
      const D = DEMO[lang];
      console.log('📸 מצלם מסכים (' + lang + ')...');
      await phone();
      await go('/__app.html', 300);
      await ev("localStorage.clear();sessionStorage.clear();new Promise(function(r){var q=indexedDB.deleteDatabase('dk_vault');q.onsuccess=q.onerror=q.onblocked=function(){r(1);};})");
      await go('/__app.html', 900);
      await ev('__noise(true)');
      // --- הרשמה ---
      await ev(`(function(){if('${lang}'==='ar')setLang('ar');
        document.getElementById('reg-name').value=${JSON.stringify(D.name)};document.getElementById('reg-phone').value=${JSON.stringify(D.phone)};
        document.getElementById('reg-company').value=${JSON.stringify(D.company)};document.getElementById('reg-project').value=${JSON.stringify(D.project)};return 1;})()`);
      await sleep(200);
      rects[lang + '-register'] = await ev("__spot(['#reg-name','#reg-phone','#reg-company','#reg-project'],10)"); await sleep(150); await shot(lang + '-register.png');
      // --- קוד SMS ---
      await ev(`(function(){__spot(null);_phoneLayout('register');document.getElementById('phone-step1').style.display='none';document.getElementById('phone-step2').style.display='';
        document.getElementById('phone-sec-code').value='482917';openModal('modal-phone');return 1;})()`);
      await sleep(400); rects[lang + '-sms'] = await ev("__spot(['#phone-sec-code'],8)"); await sleep(150); await shot(lang + '-sms.png');
      await ev("__spot(null);closeModal('modal-phone');1");
      // --- רישום + נתוני דוגמה ---
      await ev(`(function(){localStorage.setItem('sb_settings',JSON.stringify({managerName:${JSON.stringify(D.name)},managerPhone:'0501234567',companyName:${JSON.stringify(D.company)},projectName:${JSON.stringify(D.project)},lang:'${lang}',registered:true,registeredAt:new Date().toISOString(),consentTerms:true,consentOffers:false}));
        localStorage.setItem('dk_onboard_tip','1');localStorage.setItem('dk_usage',JSON.stringify({modJournal:9,modDefects:6,modSafety:5}));return 1;})()`);
      await go('/__app.html', 900);
      await ev(seedJs(lang));
      await go('/__app.html', 1200);
      await ev('__noise(true)');
      // --- מסך הבית ---
      await ev("showScreen('s-home');window.scrollTo(0,0);1"); await sleep(300);
      let rect = await ev("__spot(['#home-mod-journal','#home-mod-defects','#home-mod-safety'],8)"); await sleep(150); await shot(lang + '-home.png'); tourCrops[lang + '-home'] = rect;
      // --- הוספה למסך הבית ---
      await ev("__spot(null);_deferredPrompt=null;installAction();1"); await sleep(400);
      rects[lang + '-install'] = await ev("__spot(['#modal-install .modal-sheet'],0)"); await ev("var s=document.getElementById('__spot');if(s)s.style.boxShadow='none';1");
      await sleep(150); await shot(lang + '-install.png'); await ev("__spot(null);closeModal('modal-install');1");
      // --- יומן ---
      await ev(`(function(){showScreen('s-journal');copyLastJournal();document.getElementById('jnl-text').value=${JSON.stringify(D.jText)};return 1;})()`); await sleep(500);
      await ev("document.querySelector('#s-journal .screen-body').scrollTop=0;window.scrollTo(0,0);1");
      rect = await ev("__spot(['#s-journal button[onclick=\"copyLastJournal()\"]','#jnl-text'],8)"); await sleep(150); await shot(lang + '-journal.png'); tourCrops[lang + '-journal'] = rect;
      await ev("__spot(null);__sig(document.getElementById('jnl-sign-canvas'));1");
      rects[lang + '-jsign'] = await ev("__spot(['#jnl-sign-canvas','#s-journal button[onclick=\"saveJournal()\"]'],8)"); await sleep(150); await shot(lang + '-jsign.png');
      // --- ליקוי ---
      await ev(`(function(){__spot(null);showScreen('s-defects');openAddDefect();APP.defectPhotos=[__wall()];renderDefectPhotos();
        document.getElementById('def-desc').value=${JSON.stringify(D.newDefect)};var s=document.getElementById('def-contractor');if(s&&s.options.length>1)s.selectedIndex=1;return 1;})()`);
      await sleep(500);
      rect = await ev("__spot(['#modal-defect button[onclick=\"saveDefect()\"]'],6)"); await sleep(150); await shot(lang + '-defect.png'); tourCrops[lang + '-defect'] = rect;
      await ev("__spot(null);closeModal('modal-defect');1");
      // --- בטיחות ---
      await ev("(function(){showScreen('s-safety');var q=getActiveQs();for(var i=0;i<3;i++)answerSQ(q[i].qKey,'ok');return 1;})()"); await sleep(400);
      rect = await ev("__spot([],0)||(function(){var b=document.querySelectorAll('#safety-questions-container .sq-btns')[3];b.setAttribute('data-spot','1');return __spot(['[data-spot=\"1\"]'],8);})()");
      await sleep(150); await shot(lang + '-safety.png'); tourCrops[lang + '-safety'] = rect;
      // --- סיכום יום ---
      await ev("__spot(null);showScreen('s-home');1"); await sleep(300);
      rects[lang + '-digest'] = await ev("__spot(['#home-digest-btn'],6)"); await sleep(150); await shot(lang + '-digest.png');
      // --- גיבוי + מסך הבית (לסיור) ---
      await ev("__spot(null);__noise('keepBanner');var b=document.getElementById('install-banner');if(b)b.style.display='flex';var v=document.getElementById('home-verify-card');if(v)v.style.display='';1"); await sleep(300);
      rect = await ev("__spot(['#home-verify-card','#install-banner'],6)"); await sleep(150); await shot(lang + '-backup.png'); tourCrops[lang + '-backup'] = rect;
      await ev("__spot(null);__noise(true);var v=document.getElementById('home-verify-card');if(v)v.style.display='none';1");
      // --- עזרה ---
      await ev("showScreen('s-help');window.scrollTo(0,0);1"); await sleep(300);
      rects[lang + '-help'] = await ev("__spot(['#help-start-card'],6)"); await sleep(150); await shot(lang + '-help.png');
      await ev('__spot(null);1');
    }
    if (errs.length) console.log('⚠️ שגיאות בדף בזמן הצילום: ' + errs.slice(0, 5).join(' | '));

    // ---------------- תמונות הסיור ----------------
    for (const lang of LANGS) {
      for (const sc of SCENES.filter(s => s.tour)) {
        const r = tourCrops[lang + '-' + sc.id] || { t: 200, b: 400 };
        const cy = (r.t + r.b) / 2, y0 = Math.round(Math.max(0, Math.min(812 - 400, cy - 200)));
        ff(['-i', path.join(WORK, lang + '-' + sc.id + '.png'), '-vf', 'crop=750:800:0:' + (y0 * 2) + ',scale=600:640:flags=lanczos', '-c:v', 'libwebp', '-quality', '74', path.join(OUT, lang + '-' + sc.tour + '.webp')]);
      }
      console.log('🖼️  תמונות סיור (' + lang + '): ' + SCENES.filter(s => s.tour).map(s => lang + '-' + s.tour + '.webp').join(', '));
    }

    // ---------------- סרטון ----------------
    await c.send('Emulation.setDeviceMetricsOverride', { width: 720, height: 1280, deviceScaleFactor: 1, mobile: false });
    await go('/__frame.html', 600);
    const vids = SCENES.filter(s => s.sec > 0);
    for (const lang of LANGS) {
      const segs = [];
      let n = 0;
      for (const sc of vids) {
        const big = sc.id === 'title' || sc.id === 'end';
        if (!big) { const r = rects[lang + '-' + sc.id] || { t: 300, b: 500 }, y0 = Math.round(Math.max(0, Math.min(812 - 450, (r.t + r.b) / 2 - 225)));
          ff(['-i', path.join(WORK, lang + '-' + sc.id + '.png'), '-vf', 'crop=750:900:0:' + (y0 * 2) + ',scale=600:720:flags=lanczos', path.join(WORK, lang + '-' + sc.id + '-crop.png')]); }
        const lines = sc[lang], l1 = big ? lines[1] : lines[0], l2 = big ? (lines[2] || '') : lines[1];
        if (!big) n++;
        await ev(`(function(){document.documentElement.dir='rtl';document.body.className=${big ? "'big'" : "''"};
          document.getElementById('l1').textContent=${JSON.stringify(RLM + l1)};document.getElementById('l2').textContent=${JSON.stringify(l2 ? RLM + l2 : '')};
          document.getElementById('step').textContent=${JSON.stringify(big ? '' : n + '/' + (vids.length - 2))};
          var im=document.getElementById('shot');${big ? '' : `im.src='/__shots/${lang}-${sc.id}-crop.png?'+Date.now();`}
          return new Promise(function(r){if(${big})return r(1);if(im.complete&&im.naturalWidth)return r(1);im.onload=function(){r(1);};im.onerror=function(){r(0);};});})()`);
        await sleep(120);
        const f = lang + '-frame-' + String(segs.length).padStart(2, '0') + '.png';
        await shot(f);
        const seg = path.join(WORK, lang + '-seg-' + String(segs.length).padStart(2, '0') + '.mp4');
        const D = sc.sec, fd = 0.35;
        ff(['-loop', '1', '-framerate', '30', '-t', String(D), '-i', path.join(WORK, f), '-vf', `fade=t=in:st=0:d=${fd}:color=0x0A1A2F,fade=t=out:st=${(D - fd).toFixed(2)}:d=${fd}:color=0x0A1A2F,format=yuv420p`,
          '-c:v', 'libx264', '-preset', 'medium', '-tune', 'stillimage', '-crf', '25', '-r', '30', seg]);
        segs.push(seg);
        if (sc.id === 'title') ff(['-i', path.join(WORK, f), '-q:v', '4', path.join(OUT, 'poster-' + lang + '.jpg')]);
      }
      const list = path.join(WORK, lang + '-list.txt');
      fs.writeFileSync(list, segs.map(s => "file '" + s.replace(/\\/g, '/') + "'").join('\n'));
      const mp4 = path.join(OUT, 'siteboss-' + lang + '.mp4');
      ff(['-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', mp4]);
      const total = vids.reduce((a, s) => a + s.sec, 0);
      console.log('🎬 ' + path.relative(ROOT, mp4) + ' — ' + total.toFixed(1) + ' שניות, ' + Math.round(fs.statSync(mp4).size / 1024) + 'KB');
    }

    // ---------------- תסריט קריינות ----------------
    let t = 0, md = '# סרטון הדרכה של SiteBoss — תסריט וקריינות\n\nנוצר אוטומטית ב-`scripts/make-tour-media.js` (לשנות שם את הטקסט ולהריץ מחדש). הסרטון בלי קול; אם מקליטים קריינות — לקרוא כל משפט בתוך הזמן שלו.\n\n| זמן | מה רואים | כתובית | קריינות בעברית | قراءة بالعربية |\n|---|---|---|---|---|\n';
    for (const sc of vids) {
      const a = t, b = t + sc.sec; t = b;
      const big = sc.id === 'title' || sc.id === 'end';
      md += '| ' + a.toFixed(1) + '–' + b.toFixed(1) + ' | ' + sc.id + ' | ' + (big ? sc.he.slice(1) : sc.he).join(' / ') + ' | ' + sc.sayHe + ' | ' + sc.sayAr + ' |\n';
    }
    fs.writeFileSync(path.join(ROOT, 'סרטון הדרכה - תסריט.md'), md);
    console.log('📝 סרטון הדרכה - תסריט.md');
  } finally {
    if (c) c.close();
    try { br.kill(); } catch (e) {}
    server.close();
    await sleep(500);
    if (!process.env.KEEP_WORK) { try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (e) {} } else console.log('קבצי עבודה: ' + WORK);
    try { fs.rmSync(prof, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) {}
  }
}
main().then(() => console.log('✅ מוכן'), e => { console.error('❌ ' + e.message); process.exit(1); });
