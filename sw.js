/* حملة الخلف — العمل دون إنترنت + تحديث صامت في الخلفية
   - أول فتح (مع إنترنت): يُحفظ التطبيق كاملًا على الجوال.
   - بعد ذلك: يُفتح فورًا من الجوال، وإن وُجد إنترنت جُلبت نسخة أحدث بصمت وحُفظت،
     فتظهر عند الفتح التالي دون أي تنبيه أو إعادة تحميل أثناء استعمالك. */
const CACHE = 'khalaf-app-v2';
const SCOPE = self.registration.scope;                 // مثل https://…/khalaf/
const INDEX = new URL('index.html', SCOPE).href;
const CORE = [
  'index.html', 'manifest.webmanifest', 'apple-touch-icon-v2.png', 'icon-192.png', 'icon-512.png',
  'fonts/amiri.css', 'fonts/noto.css', 'fonts/sch.css',
];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    // الأساسيات أولًا؛ فشل ملف ثانوي لا يمنع التثبيت
    await c.add(new Request(INDEX, { cache: 'reload' }));
    await Promise.allSettled(CORE.slice(1).map(async p => {
      const r = await fetch(new Request(new URL(p, SCOPE).href, { cache: 'reload' }));
      if (!r.ok) throw new Error(p);
      await c.put(new URL(p, SCOPE).href, r.clone());
      if (p.endsWith('.css')) {                         // احفظ ملفات الخطوط التي يشير إليها
        const txt = await r.text();
        const urls = [...txt.matchAll(/url\(([^)]+\.woff2)\)/g)].map(m => new URL(m[1].replace(/['"]/g, ''), new URL(p, SCOPE)).href);
        await Promise.allSettled(urls.map(async u => { const fr = await fetch(u); if (fr.ok) await c.put(u, fr); }));
      }
    }));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE && k.startsWith('khalaf-app-')) await caches.delete(k);
    await self.clients.claim();
  })());
});

// جلب نسخة جديدة من index.html وحفظها (بعد التحقق أنها صفحة سليمة)
async function refreshIndex() {
  try {
    const r = await fetch(new Request(INDEX, { cache: 'no-cache' }));
    if (!r.ok) return;
    const txt = await r.clone().text();
    if (!/<title>/.test(txt) || txt.length < 100000) return;     // لا تحفظ صفحة خطأ أو ناقصة
    const c = await caches.open(CACHE);
    await c.put(INDEX, r);
  } catch (e) { /* لا إنترنت: لا بأس */ }
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || !url.href.startsWith(SCOPE)) return;

  // فتح الصفحة (أي رابط/وسم/?v=…): من الجوال فورًا + تحديث في الخلفية
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      const hit = await c.match(INDEX);
      if (hit) { e.waitUntil(refreshIndex()); return hit; }
      try { const r = await fetch(req); e.waitUntil(refreshIndex()); return r; }
      catch (err) { return new Response('التطبيق غير محفوظ بعد. افتحه مرة واحدة مع الإنترنت.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }); }
    })());
    return;
  }

  // بقية الملفات (خطوط، أيقونات…): من الجوال، وتُحدَّث في الخلفية إن تغيّرت
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(req, { ignoreSearch: true });
    const net = fetch(req).then(r => { if (r && r.ok) c.put(req, r.clone()); return r; }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    return (await net) || new Response('', { status: 504 });
  })());
});
