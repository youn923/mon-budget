// Les comptes sont gardés dans cet appareil. Chaque fiche a une heure de modification, pour pouvoir fusionner deux appareils.
const stockage=(()=>{
 const CLE='budget-donnees',vues=new Set();let local=()=>{};
 const charger=()=>{const t=localStorage.getItem(CLE),x=t?JSON.parse(t):{};return{donnees:x.donnees||{},temps:x.temps||{}}};
 let E=charger();
 const annoncer=()=>vues.forEach(f=>f());
 // On relit avant d'écrire, pour ne pas écraser un autre onglet ouvert.
 const garder=n=>{localStorage.setItem(CLE,JSON.stringify(n));E=n;annoncer()};
 const poser=(n,k,v)=>{n.temps[k]=Math.max(Date.now(),(n.temps[k]||0)+1);if(v)n.donnees[k]=v;else delete n.donnees[k]};
 const doc=k=>({id:k.split('/')[1],exists:k in E.donnees,data:()=>E.donnees[k],metadata:{fromCache:false,hasPendingWrites:false}});
 const suivre=g=>{vues.add(g);g()};
 addEventListener('storage',e=>{if(e.key===CLE){E=charger();annoncer()}});
 navigator.storage?.persist?.().catch(()=>{});
 const ok=o=>o&&typeof o==='object'&&!Array.isArray(o);
 function valider(d){if(!ok(d))throw Error('format');const o={};
  for(const[k,v]of Object.entries(d)){if(!/^(tx|settings|hist|pdf)\/[\w.:~@+-]+$/.test(k)||!ok(v))throw Error('format');
   if(k.startsWith('tx/')&&!(/^\d{4}-\d\d-\d\d$/.test(v.d)&&Number.isFinite(v.a)&&typeof v.t==='string'))throw Error('format');o[k]=v}
  const s=o['settings/main'];if(s&&!(Array.isArray(s.cats)&&Array.isArray(s.recs)))throw Error('format');return o}
 return{
  doc:k=>({set:async v=>{const n=charger();poser(n,k,structuredClone(v));garder(n);local()},delete:async()=>{const n=charger();poser(n,k,null);garder(n);local()},onSnapshot:f=>suivre(()=>f(doc(k)))}),
  collection:c=>({onSnapshot:f=>suivre(()=>f({docs:Object.keys(E.donnees).filter(k=>k.startsWith(c+'/')).map(doc)}))}),
  exporter:()=>JSON.stringify({appli:'mon-budget',version:1,donnees:charger().donnees}),
  lire(t){const x=JSON.parse(t);if(x?.appli!=='mon-budget')throw Error('format');const o=valider(x.donnees),s=o['settings/main'];
   // Un fichier abîmé empêcherait l'appli de s'ouvrir : on le refuse avant de remplacer quoi que ce soit.
   if(s&&![...s.cats,...s.recs].every(l=>ok(l)&&typeof l.id==='string'))throw Error('format');
   for(const k in o)if(k.startsWith('hist/')&&!/^hist\/\d{4}-\d\d$/.test(k)||k.startsWith('tx/')&&o[k].for!==undefined&&!/^\d{4}-\d\d$/.test(o[k].for))throw Error('format');
   return o},
  remplacer(o){const n=charger();for(const k of new Set([...Object.keys(n.donnees),...Object.keys(o)]))poser(n,k,o[k]);garder(n);local()},
  // Garde la version la plus récente de chaque fiche. Dit si cet appareil a du plus récent à envoyer.
  fusionner(r){const n=charger(),d=valider(r.donnees);let recu=false;
   for(const[k,t]of Object.entries(r.temps))if(Number.isFinite(t)&&t>(n.temps[k]||0)){n.temps[k]=t;if(d[k])n.donnees[k]=d[k];else delete n.donnees[k];recu=true}
   if(recu)garder(n);return{etat:n,envoyer:Object.keys(n.temps).some(k=>n.temps[k]>(r.temps[k]||0))}},
  surChangement:f=>{local=f},
  copie:d=>{try{if(d)localStorage.setItem('budget-copie',d);return localStorage.getItem('budget-copie')}catch(e){return null}}
 }})();
// Sur téléphone : feuille de partage (« Enregistrer dans Fichiers »). Sur ordinateur : téléchargement.
const fichiers={async save({filename,data}){
 const f=new File([data],filename,{type:data.type||'application/pdf'});
 if(matchMedia('(pointer:coarse)').matches&&navigator.canShare?.({files:[f]})){await navigator.share({files:[f]});return}
 const u=URL.createObjectURL(f),a=document.createElement('a');a.href=u;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000)}};
