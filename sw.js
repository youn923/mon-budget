// L'appli marche sans internet ; une nouvelle version est prise dès qu'il y a du réseau.
const C='budget-v8',F=['./','index.html','stockage.js','synchro.js','jspdf.umd.min.js','inter.woff2','manifest.webmanifest','icone-180.png','icone-192.png','icone-512.png'];
addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(F)).then(()=>skipWaiting())));
addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('budget-')&&x!==C).map(x=>caches.delete(x)))).then(()=>clients.claim())));
addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
 e.respondWith((async()=>{const c=await caches.open(C),old=await c.match(r,{ignoreSearch:true})||(r.mode==='navigate'?await c.match('./'):null);
  const net=fetch(r,{cache:'no-cache'}).then(x=>{if(x.ok)c.put(r,x.clone());return x});
  if(!old)return net;net.catch(()=>{});
  return Promise.race([net.catch(()=>old),new Promise(s=>setTimeout(()=>s(old),2500))])})())});
