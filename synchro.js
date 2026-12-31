// Synchronisation facultative : un seul fichier, chiffré sur l'appareil (AES-GCM) avant d'être envoyé dans un dépôt GitHub privé.
const synchro=(()=>{
 const CLE='budget-synchro',F='/contents/comptes.json',enc=new TextEncoder(),dec=new TextDecoder();
 let c=null,cle=null,etat={k:'attente'},vue=()=>{},enCours=null,encore=false,modifs=0,tm;
 try{c=JSON.parse(localStorage.getItem(CLE))}catch(e){}
 const b64=u=>{let s='';u=new Uint8Array(u);for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode(...u.subarray(i,i+8192));return btoa(s)};
 const oct=s=>Uint8Array.from(atob(s.replace(/\s/g,'')),x=>x.charCodeAt(0));
 const erreur=(m,code=false)=>Object.assign(Error(m),{finale:true,code});
 const dire=(k,msg='',code=false)=>{const d=new Date;etat={k,msg,code,quand:k==='ok'?String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0'):etat.quand};vue()};
 async function api(cf,chemin,opt={}){const r=await fetch('https://api.github.com/repos/'+cf.depot+chemin,{...opt,cache:'no-store',signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+cf.jeton,Accept:'application/vnd.github+json'}});
  if(r.status===401)throw erreur("Le code d'accès GitHub n'est plus valable.",true);
  if(r.status===403&&r.headers.get('x-ratelimit-remaining')!=='0')throw erreur("Ce code d'accès n'a pas le droit de modifier ce dépôt.",true);return r}
 const deriver=async(mdp,sel)=>b64(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:oct(sel),iterations:600000},await crypto.subtle.importKey('raw',enc.encode(mdp),'PBKDF2',false,['deriveBits']),256));
 const ouvrir=k=>crypto.subtle.importKey('raw',oct(k),'AES-GCM',false,['encrypt','decrypt']);
 async function lire(cf){const r=await api(cf,F);if(r.status===404)return null;if(!r.ok)throw Error('http '+r.status);const j=await r.json();let f;try{f=JSON.parse(atob(j.content.replace(/\s/g,'')))}catch(e){throw erreur('Le fichier en ligne est illisible.')}return{sha:j.sha,f}}
 async function dechiffrer(f,k){try{return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:oct(f.iv)},k,oct(f.d))))}catch(e){throw erreur('Le mot de passe ne correspond pas.')}}
 async function tour(cf,k){for(let i=0;i<5;i++){
  const l=await lire(cf);if(l&&l.f.sel!==cf.sel)throw erreur('Le mot de passe a changé, relie de nouveau cet appareil.');
  const r=l?await dechiffrer(l.f,k):{donnees:{},temps:{}},x=stockage.fusionner(r);if(l&&!x.envoyer)return;
  const iv=crypto.getRandomValues(new Uint8Array(12)),d=await crypto.subtle.encrypt({name:'AES-GCM',iv},k,enc.encode(JSON.stringify(x.etat)));
  const w=await api(cf,F,{method:'PUT',body:JSON.stringify({message:'Synchro',content:btoa(JSON.stringify({v:1,sel:cf.sel,iv:b64(iv),d:b64(d)})),...(l?{sha:l.sha}:{})})});
  if(w.ok)return;if(w.status===404)throw erreur('Dépôt introuvable, ou code sans accès.',true);if(w.status!==409&&w.status!==422)throw Error('http '+w.status);
  await new Promise(s=>setTimeout(s,300+Math.random()*700))}throw Error('occupé')}
 async function verifier(cf){const r=await api(cf,'');if(r.status===404)throw erreur("Dépôt introuvable, ou code d'accès sans droit dessus.");if(!r.ok)throw Error('http');
  if((await r.json()).private!==true)throw erreur('Ce dépôt est public. Mets-le en privé avant de continuer.')}
 const clair=e=>e.finale?e:Error('Connexion impossible. Vérifie internet et réessaie.');
 async function lancer(){if(!c)return;if(enCours){encore=true;return enCours}
  // « ok » seulement si rien n'a changé pendant l'envoi. Une coupure n'efface pas une erreur à réparer.
  const cf=c,vus=modifs;enCours=(async()=>{if(etat.k!=='ok'&&etat.k!=='erreur')dire('cours');try{cle??=await ouvrir(cf.cle);await tour(cf,cle);if(c===cf)dire(vus===modifs?'ok':'cours')}catch(e){if(c===cf&&(e.finale||etat.k!=='erreur'))dire(e.finale?'erreur':'attente',e.message,e.code)}})();
  await enCours;enCours=null;if(encore){encore=false;return lancer()}}
 stockage.surChangement(()=>{if(!c)return;modifs++;if(etat.k!=='erreur')dire('cours');clearTimeout(tm);tm=setTimeout(lancer,700)});
 addEventListener('online',lancer);document.addEventListener('visibilitychange',()=>{if(!document.hidden)lancer()});
 setInterval(()=>{if(!document.hidden)lancer()},45000);setTimeout(lancer,0);
 return{config:()=>c,etat:()=>etat,suivre:f=>{vue=f},lancer,
  defaut:location.hostname.endsWith('.github.io')?location.hostname.split('.')[0]+'/mon-budget-donnees':'',
  oublier(){c=null;cle=null;clearTimeout(tm);localStorage.removeItem(CLE);etat={k:'attente'};vue()},
  async relier(depot,jeton,mdp){depot=depot.replace(/^https:\/\/github\.com\//,'').replace(/(\.git|\/)+$/,'');
   if(!/^[\w.-]+\/[\w.-]+$/.test(depot))throw Error('Écris le dépôt comme ceci : nom/mon-budget-donnees');if(!jeton)throw Error("Colle ton code d'accès GitHub.");if(mdp.length<8)throw Error('Le mot de passe doit avoir au moins 8 caractères.');
   try{const cf={depot,jeton};await verifier(cf);
    const l=await lire(cf);cf.sel=l?l.f.sel:b64(crypto.getRandomValues(new Uint8Array(16)));cf.cle=await deriver(mdp,cf.sel);const k=await ouvrir(cf.cle);
    await tour(cf,k);localStorage.setItem(CLE,JSON.stringify(cf));c=cf;cle=k;dire('ok')}
   catch(e){throw clair(e)}},
  // Change seulement le code d'accès : dépôt et mot de passe restent les mêmes. Rien n'est gardé si le nouveau code ne marche pas.
  async changerCode(jeton){if(!jeton)throw Error("Colle ton nouveau code d'accès GitHub.");const avant=c;
   try{const cf={...avant,jeton};await verifier(cf);const k=await ouvrir(cf.cle);await tour(cf,k);if(c!==avant)return;localStorage.setItem(CLE,JSON.stringify(cf));c=cf;cle=k;dire('ok')}
   catch(e){throw clair(e)}}
 }})();
