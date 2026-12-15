/* Field Tool Kit service worker: keeps the app on the device so it opens with no internet.
   Workbook data is not cached here — the app keeps it in IndexedDB and uploads it itself. */
const VERSION = 'e392f2340627';
const CACHE = 'ftk-' + VERSION;
const FILES = ["index.html", "manifest.webmanifest", "download.html", "lib/exceljs.min.js", "lib/jspdf.plugin.autotable.min.js", "lib/jspdf.umd.min.js", "tools/T001.png", "tools/T002.png", "tools/T003.png", "tools/T004.png", "tools/T005.png", "tools/T006.png", "tools/T007.png", "tools/T008.png", "tools/T009.png", "tools/T010.png", "tools/T011.png", "tools/T012.png", "tools/T013.png", "tools/T014.png", "tools/T015.png", "tools/T016.png", "tools/T017.png", "tools/T018.png", "tools/T019.png", "tools/T020.png", "tools/T021.png", "tools/T022.png", "tools/T023.png", "tools/T024.png", "tools/T025.png", "tools/T026.png", "tools/T027.png", "tools/T028.png", "tools/T029.png", "tools/T030.png", "tools/T031.png", "tools/T032.png", "tools/T033.png", "tools/T034.png", "tools/T035.png", "tools/T036.png", "tools/T037.png", "tools/T038.png", "tools/T039.png", "tools/T040.png", "tools/T041.png", "tools/T042.png", "tools/T043.png", "tools/T044.png", "tools/T045.png", "tools/T046.png", "tools/T047.png", "tools/T048.png", "tools/T049.png", "tools/T050.png", "tools/T051.png", "tools/T052.png", "tools/T053.png", "tools/T054.png", "tools/T055.png", "tools/T056.png", "tools/T057.png", "tools/T058.png", "tools/T059.png", "tools/T060.png", "tools/T061.png", "tools/T062.png", "tools/T063.png", "tools/T064.png", "tools/T065.png", "tools/T066.png", "tools/T067.png", "tools/T068.png", "tools/T069.png", "tools/T070.png", "tools/T071.png", "tools/T072.png", "tools/T073.png", "tools/T074.png", "tools/T075.png", "tools/T076.png", "tools/T077.png", "tools/T078.png", "tools/T079.png", "tools/T080.png", "tools/T081.png", "tools/T082.png", "tools/T083.png", "tools/T084.png", "tools/T085.png", "tools/T086.png", "tools/T087.png", "tools/T088.png", "tools/T089.png", "tools/T090.png", "tools/T091.png", "tools/T092.png", "tools/T093.png", "tools/T094.png", "tools/T095.png", "tools/T096.png", "tools/T097.png", "tools/T098.png", "tools/T099.png", "tools/T100.png", "tools/T101.png", "tools/T102.png", "tools/T103.png", "tools/T104.png", "tools/T105.png", "tools/T106.png", "tools/T107.png", "tools/T108.png", "tools/T109.png", "tools/T110.png", "tools/T111.png", "tools/T112.png", "tools/T113.png", "tools/T114.png", "tools/T115.png", "tools/T116.png", "tools/T117.png", "tools/T118.png", "tools/T119.png", "tools/T120.png", "tools/T121.png", "tools/T122.png", "tools/T123.png", "tools/T124.png", "tools/T125.png", "tools/T126.png", "tools/T127.png", "tools/T128.png", "tools/T129.png", "tools/T130.png", "tools/T131.png", "tools/T132.png", "tools/T133.png", "tools/T134.png", "tools/T135.png", "tools/T136.png", "tools/T137.png", "tools/T138.png", "tools/T139.png", "tools/T140.png", "tools/T141.png", "tools/T142.png", "tools/T143.png", "tools/T144.png", "tools/T145.png", "tools/T146.png", "tools/T147.png", "tools/T148.png", "tools/T149.png", "tools/T150.png", "tools/T151.png", "tools/T152.png", "tools/T153.png", "tools/T154.png", "tools/T155.png", "tools/T156.png", "tools/T157.png", "tools/T158.png", "tools/T159.png", "tools/T160.png", "tools/T161.png", "tools/T162.png", "tools/T163.png", "tools/T164.png", "tools/T165.png", "tools/T166.png", "tools/T167.png", "tools/T168.png", "tools/T169.png", "tools/T170.png", "tools/T171.png", "tools/T172.png", "tools/T173.png", "tools/T174.png", "tools/T175.png", "tools/T176.png", "tools/T177.png", "tools/T178.png", "tools/T179.png", "tools/T180.png", "tools/T181.png", "tools/T182.png", "tools/T183.png", "tools/T184.png", "tools/T185.png", "tools/T186.png", "tools/T187.png", "tools/T188.png", "tools/T189.png", "tools/T190.png", "tools/T191.png", "tools/T192.png", "tools/T193.png", "tools/T194.png", "tools/T195.png", "tools/T196.png", "tools/T197.png", "tools/T198.png", "tools/T199.png", "tools/T200.png", "tools/T201.png", "tools/T202.png", "tools/T203.png", "tools/T204.png", "tools/T205.png", "tools/T206.png", "tools/T207.png", "tools/T208.png", "tools/T209.png", "tools/T210.png", "tools/T211.png", "tools/T212.png", "tools/T213.png", "tools/T214.png", "tools/T215.png", "tools/T216.png", "tools/T217.png", "tools/T218.png", "tools/T219.png", "tools/T220.png", "tools/T221.png", "tools/T222.png", "tools/T223.png", "tools/T224.png", "tools/T225.png", "tools/T226.png", "tools/T227.png", "tools/T228.png", "tools/T229.png", "tools/T230.png", "tools/T231.png", "tools/T232.png", "tools/T233.png", "tools/T234.png", "tools/T235.png", "tools/T236.png", "tools/T237.png", "tools/T238.png", "tools/T239.png", "tools/T240.png", "tools/T241.png", "tools/T242.png", "tools/T243.png", "tools/T244.png", "tools/T245.png", "tools/T246.png", "tools/T247.png", "tools/T248.png", "tools/T249.png", "tools/T250.png", "tools/T251.png", "tools/T252.png", "tools/T253.png", "tools/T254.png", "tools/T255.png", "tools/T256.png", "tools/T257.png", "tools/T258.png", "tools/T259.png", "tools/T260.png", "tools/T261.png", "tools/T262.png", "tools/T263.png", "tools/T264.png", "tools/T265.png", "tools/T266.png", "tools/T267.png", "tools/T268.png", "tools/T269.png", "tools/T270.png", "tools/T271.png", "tools/T272.png", "tools/T273.png", "tools/T274.png", "tools/T275.png", "tools/T276.png", "tools/T277.png", "tools/T278.png", "tools/T279.png", "tools/T280.png", "tools/T281.png", "tools/T282.png", "tools/T283.png", "tools/T284.png", "tools/T285.png", "tools/T286.png", "tools/T287.png", "tools/T288.png", "tools/T289.png", "tools/T290.png", "tools/T291.png", "tools/T292.png", "tools/T293.png", "tools/T294.png", "tools/T295.png", "tools/T296.png", "tools/T297.png", "tools/T298.png", "tools/T299.png", "tools/T300.png", "tools/T301.png", "tools/T302.png", "tools/T303.png", "tools/T304.png", "tools/T305.png", "tools/T306.png", "tools/T307.png", "tools/T308.png", "tools/T309.png", "tools/T310.png", "tools/T311.png", "tools/T312.png", "tools/T313.png", "tools/T314.png", "tools/T315.png", "tools/T316.png", "tools/T317.png", "tools/T318.png", "tools/T319.png", "tools/T320.png", "tools/T321.png", "tools/T322.png", "tools/T323.png", "tools/T324.png", "tools/T325.png", "tools/T326.png", "tools/T327.png", "tools/T328.png", "tools/T329.png", "tools/T330.png", "tools/T331.png", "tools/T332.png", "tools/T333.png", "tools/T334.png", "tools/T335.png", "tools/T336.png", "tools/T337.png", "tools/T338.png", "tools/T339.png", "tools/T340.png", "tools/T341.png", "tools/T342.png", "tools/T343.png", "tools/T344.png", "tools/T345.png", "tools/T346.png", "tools/T347.png", "tools/T348.png", "tools/T349.png", "tools/T350.png", "tools/T351.png", "tools/T352.png", "tools/T353.png", "tools/T354.png", "tools/T355.png", "tools/T356.png", "tools/T357.png", "tools/T358.png", "tools/T359.png", "tools/T360.png", "tools/T361.png", "tools/T362.png", "tools/T363.png", "tools/T364.png", "tools/T365.png", "tools/T366.png", "tools/T367.png", "tools/T368.png", "tools/T369.png", "tools/T370.png", "tools/T371.png", "tools/T372.png", "tools/T373.png", "tools/T374.png", "tools/T375.png", "tools/T376.png", "fonts/barlow-condensed-latin-600-normal.woff2", "fonts/barlow-condensed-latin-700-normal.woff2", "fonts/barlow-latin-400-normal.woff2", "fonts/barlow-latin-500-normal.woff2", "fonts/barlow-latin-600-normal.woff2", "fonts/barlow-latin-700-normal.woff2", "icons/apple-touch-icon.png", "icons/favicon-32.png", "icons/icon-192.png", "icons/icon-512.png", "icons/maskable-192.png", "icons/maskable-512.png", "icons/yj-logo.png"];
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    for (let i = 0; i < FILES.length; i += 40) await c.addAll(FILES.slice(i, i + 40).map(f => new Request(f, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('ftk-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== self.location.origin || u.pathname.startsWith('/api/') || u.pathname === '/healthz') return;
  if (r.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 4000);
        const res = await fetch(r, { signal: ctl.signal }); clearTimeout(t);
        if (res.ok && (u.pathname === '/' || u.pathname.endsWith('index.html'))) (await caches.open(CACHE)).put('index.html', res.clone());
        return res;
      } catch (err) { return (await caches.match(u.pathname === '/download.html' ? 'download.html' : 'index.html')) || Response.error(); }
    })());
    return;
  }
  e.respondWith((async () => {
    const hit = await caches.match(r, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(r);
    if (res.ok) (await caches.open(CACHE)).put(r, res.clone());
    return res;
  })());
});

/* push notifications (for example: a supervisor has not opened a workbook for 24 hours) */
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { d = { title: 'Field Tool Kit', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Field Tool Kit', { body: d.body || '', tag: d.tag || undefined, data: { url: d.url || '/' }, icon: 'icons/icon-192.png', badge: 'icons/favicon-32.png' }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || '/', self.registration.scope).href;
  e.waitUntil((async () => {
    const wins = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) if (new URL(w.url).origin === new URL(url).origin) { await w.focus(); w.postMessage({ type: 'open', url }); return; }
    await clients.openWindow(url);
  })());
});
