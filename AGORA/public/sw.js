/* Caché automático de documentos visitados. Conserva las copias existentes de v5. */
const VERSION = 'v5';
const BASE = `agora-base-${VERSION}`;
const ASSETS = `agora-assets-${VERSION}`;
const PAGES = `agora-paginas-${VERSION}-`;
const META = `agora-meta-${VERSION}`;
const META_KEY = '/__agora_offline_user';
const DEV = new URL(self.location.href).searchParams.get('dev') === '1';
const PUBLICOS = ['/offline.html', '/manifest.json', '/icons/icon-192x192.png', '/icons/icon-512x512.png', '/brand/agora_icon.png', '/brand/agora_logo_main.png', '/fontello/css/fontello.css', '/fontello/font/fontello.woff2?10647813'];
let epoca = 0;
let bloqueado = false;
let cola = Promise.resolve();
const serial = fn => { const p = cola.then(fn, fn); cola = p.catch(() => {}); return p; };
const url = value => new URL(value, self.location.origin);
const idValido = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{8,80}$/.test(id);
function pagina(value) {
  const u = url(value); u.hash = '';
  if (u.origin !== self.location.origin || u.searchParams.has('_rsc')) return null;
  if (u.pathname !== '/eventos' && !/^\/eventos\/(?:nuevo|[^/]+(?:\/(?:asistentes|acceso|offline|editar))?)\/?$/.test(u.pathname)) return null;
  return u.href;
}
function recurso(value) {
  const u = url(value);
  if (u.origin === self.location.origin) return u.pathname.startsWith('/_next/static/') || /^\/(brand|icons|fontello)\//.test(u.pathname) || PUBLICOS.includes(u.pathname);
  return ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'].includes(u.origin);
}
async function usuario() {
  const r = await (await caches.open(META)).match(META_KEY);
  return r ? r.text() : null;
}
async function borrarPrivados() {
  await Promise.all((await caches.keys()).filter(n => n.startsWith('agora-paginas-') || n.startsWith('agora-meta-')).map(n => caches.delete(n)));
}
async function salir() {
  ++epoca; bloqueado = true;
  await serial(borrarPrivados);
}
async function snapshot(key, response, esperado, inicio) {
  const id = response.headers.get('X-Agora-Usuario');
  if (!idValido(id) || (esperado && id !== esperado) || !response.ok || response.redirected || response.type === 'opaque' || !response.headers.get('content-type')?.includes('text/html') || pagina(response.url) !== key) return false;
  // Do not replace an authenticated document with a login/error HTML rendered
  // by a streaming server response. Require the real AdminShell marker.
  try { if (!(await response.clone().text()).includes('data-agora-pagina="admin"')) return false; }
  catch { return false; }
  return serial(async () => {
    if (inicio !== epoca) return false;
    // A successful authenticated server document (including login redirect)
    // is the only thing that can reopen the cache after logout.
    bloqueado = false;
    const anterior = await usuario();
    if (anterior !== id) {
      await borrarPrivados();
      await (await caches.open(META)).put(META_KEY, new Response(id));
    }
    try { await (await caches.open(PAGES + id)).put(key, response); return true; }
    catch (e) { console.warn('ÁGORA: no se pudo guardar documento', key, e); return false; }
  });
}
async function guardada(key) {
  if (!key || bloqueado) return null;
  const id = await usuario();
  return id ? (await caches.open(PAGES + id)).match(key, {ignoreVary: true}) : null;
}
async function fallback(key, requestUrl) {
  // Los íconos ya instalados arrancan en /. Redirigir conserva la URL real de Next.
  if (url(requestUrl).pathname === '/' && !bloqueado) {
    const id = await usuario();
    if (id) {
      const cache = await caches.open(PAGES + id);
      const rutas = (await cache.keys()).map(req => pagina(req.url)).filter(Boolean);
      const destino = rutas.includes(url('/eventos').href) ? url('/eventos').href : rutas.at(-1);
      if (destino) return Response.redirect(destino, 302);
    }
  }
  return await guardada(key) || await (await caches.open(BASE)).match('/offline.html') || Response.error();
}
self.addEventListener('install', e => e.waitUntil((async () => {
  await (await caches.open(BASE)).addAll(PUBLICOS);
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  await Promise.all((await caches.keys()).filter(n => n.startsWith('agora-') && ![BASE, ASSETS, META].includes(n) && !n.startsWith(PAGES)).map(n => caches.delete(n)));
  await self.clients.claim();
})()));
async function guardarRecurso(req, res) {
  if ((res.ok || res.type === 'opaque') && !res.redirected) {
    try { await (await caches.open(ASSETS)).put(req, res.clone()); } catch (e) { console.warn('ÁGORA: recurso no guardado', req.url, e); }
  }
}
async function servirRecurso(req) {
  const cache = await caches.open(ASSETS);
  const immutable = url(req.url).pathname.startsWith('/_next/static/') && !DEV;
  if (immutable) { const hit = await cache.match(req, {ignoreVary:true}); if (hit) return hit; }
  try { const res = await fetch(req); await guardarRecurso(req, res); return res; }
  catch { return await cache.match(req, {ignoreVary:true}) || await (await caches.open(BASE)).match(req) || Response.error(); }
}
async function precacheRecursos(values) {
  const cache = await caches.open(ASSETS);
  await Promise.allSettled([...new Set(values)].slice(0, 500).map(async value => {
    if (!recurso(value)) return;
    const u = url(value);
    const req = new Request(u.href, {mode: u.origin === self.location.origin ? 'same-origin' : 'cors', credentials:'same-origin'});
    if (await cache.match(req, {ignoreVary:true}) || await (await caches.open(BASE)).match(req)) return;
    await guardarRecurso(req, await fetch(req));
  }));
}
function recursosHTML(html) {
  return [...html.matchAll(/<(?:script|link|img)\b[^>]*>/gi)].map(m => m[0].match(/\b(?:src|href)=["']([^"']+)["']/i)?.[1]).filter(Boolean).map(s => s.replaceAll('&amp;', '&'));
}
async function completarVisita(data, source) {
  const key = pagina(data.ruta);
  if (!key || !idValido(data.usuarioId) || !source?.url || url(source.url).origin !== self.location.origin) return false;
  const inicio = epoca;
  try {
    // For the first uncontrolled load or a Server Action redirect only: obtain
    // the current document, not other routes. No navigator.onLine dependency in SW.
    let hit = await guardada(key);
    if (!hit || hit.headers.get('X-Agora-Usuario') !== data.usuarioId) {
      const res = await fetch(new Request(key, {credentials:'same-origin', cache:'no-store', headers:{Accept:'text/html'}}));
      const copia = res.clone();
      if (!await snapshot(key, copia, data.usuarioId, inicio)) return false;
      hit = res;
    }
    const html = await hit.text();
    await precacheRecursos([...recursosHTML(html), ...(Array.isArray(data.recursos) ? data.recursos : [])]);
    return true;
  } catch (e) { console.warn('ÁGORA: visita no guardada', key, e); return false; }
}
async function navegar(req, key, e) {
  const inicio = epoca;
  try {
    const res = await fetch(req);
    if (key && [500,502,503,504].includes(res.status)) { const hit = await guardada(key); if (hit) return hit; }
    // A real login page or a denied admin response invalidates private copies.
    if ((res.ok && url(res.url).pathname === '/login') || (key && [401,403].includes(res.status))) await salir();
    if (key && res.ok && !res.redirected) {
      // Write while delivering the original response. Keep the worker alive.
      const copia = res.clone();
      const paraRecursos = res.clone();
      e.waitUntil(snapshot(key, copia, null, inicio).then(async ok => {
        if (ok) await precacheRecursos(recursosHTML(await paraRecursos.text()));
        else await paraRecursos.body?.cancel();
      }).catch(() => {}));
    }
    return res;
  } catch { return fallback(key, req.url); }
}
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = url(req.url);
  // Never intercept RSC, prefetch, mutations, Supabase APIs, or third-party data.
  if (u.searchParams.has('_rsc') || req.headers.has('RSC') || req.headers.has('Next-Router-State-Tree') || req.headers.has('Next-Router-Prefetch') || req.headers.get('accept')?.includes('text/x-component')) return;
  if (req.mode === 'navigate' && u.origin === self.location.origin) { e.respondWith(navegar(req, pagina(req.url), e)); return; }
  if (recurso(req.url)) e.respondWith(servirRecurso(req));
});
self.addEventListener('message', e => {
  const d = e.data || {};
  if (d.type === 'AGORA_CERRAR_SESION') {
    e.waitUntil(salir().then(() => e.ports[0]?.postMessage({ok:true}), () => e.ports[0]?.postMessage({ok:false}))); return;
  }
  if (d.type === 'AGORA_VISITA_CONFIRMADA') {
    e.waitUntil(completarVisita(d, e.source).then(guardada => e.source?.postMessage({type:'AGORA_VISITA_RESULTADO', ruta:d.ruta, guardada}))); return;
  }
  if (d.type === 'AGORA_ESTADO_PANTALLAS') {
    e.waitUntil((async () => {
      const id = await usuario();
      const rutas = id && !bloqueado ? (await (await caches.open(PAGES + id)).keys()).map(r => url(r.url).pathname) : [];
      let accesoListo = false;
      if (d.rutaAcceso && rutas.includes(d.rutaAcceso)) {
        const documento = await guardada(pagina(d.rutaAcceso));
        if (documento) {
          const criticos = recursosHTML(await documento.text()).filter(s => {
            const u = url(s);
            return u.origin === self.location.origin && u.pathname.startsWith('/_next/static/') && /\.(js|css)$/.test(u.pathname);
          });
          const assets = await caches.open(ASSETS);
          const copias = await Promise.all(criticos.map(s => assets.match(url(s).href, {ignoreVary: true})));
          accesoListo = criticos.length > 0 && copias.every(Boolean);
        }
      }
      e.source?.postMessage({type:'AGORA_ESTADO_RESULTADO', id:d.id, rutas, accesoListo});
    })());
  }
});
