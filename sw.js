/* Offline shell. Cache only known local resources and retire only Zoh OS
   caches on activation. No responses or cache keys contain user records. */
const PREFIX = 'zoh-shell:' + self.registration.scope + ':';
const CACHE = PREFIX + 'z-mark';
const CORE = [
  './index.html','./manifest.webmanifest?v=z-mark',
  ...['app', 'shell', 'insights', 'outcomes', 'capital', 'training', 'reflection', 'today', 'calendar', 'phone'].map(n=>'./css/'+n+'.css?v=z-mark'),
  ...['outcomes', 'reflection', 'signals', 'store', 'belt', 'model', 'icons', 'ui', 'screens', 'sheets', 'insights', 'capital', 'training', 'today', 'commands', 'calendar', 'pay', 'main'].map(n=>'./js/'+n+'.js?v=z-mark'),
  './assets/inter.woff2','./assets/plex-mono.woff2',
  './icons/icon-192.png?v=z-mark','./icons/icon-512.png?v=z-mark','./icons/apple-touch-icon.png?v=z-mark','./icons/icon.svg?v=z-mark',
];
const paths = new Set(CORE.map(path=>new URL(path,self.registration.scope).href));
self.addEventListener('install', event => {
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE);
    await cache.addAll(CORE.map(path=>new Request(new URL(path,self.registration.scope),{cache:'reload'})));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    for(const key of await caches.keys()){
      if((key.startsWith(PREFIX)&&key!==CACHE)||key==='zoh-os-v4-1')await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET')return;
  const url=new URL(request.url), base=new URL(self.registration.scope);
  if(url.origin!==base.origin)return;
  let target=request.url;
  if(request.mode==='navigate'&&[base.pathname,base.pathname+'index.html',base.pathname+'vector.html'].includes(url.pathname)){
    // Prefer a fresh shell on launch. Keep the last complete installation offline.
    event.respondWith((async()=>{
      const cached=await (await caches.open(CACHE)).match(base.href+'index.html');
      const abort=new AbortController();
      const timer=setTimeout(()=>abort.abort(),3500);
      try {
        const response=await fetch(request,{cache:'no-store',signal:abort.signal});
        if(response.ok && !response.redirected && (response.headers.get('content-type')||'').includes('text/html')
          && (await response.clone().text()).includes('id="screen-today"'))return response;
        return cached||response;
      } catch {return cached||Response.error();}
      finally {clearTimeout(timer);}
    })());
    return;
  }
  if(!paths.has(target))return;
  // A saved page must not cache personal records or the initial download.
  event.respondWith(caches.open(CACHE).then(async cache=>(await cache.match(target))||fetch(request)));
});
