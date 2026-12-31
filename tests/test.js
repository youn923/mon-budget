// Lance l'appli dans un vrai navigateur, avec de faux comptes et un faux GitHub.
// npm install && npx playwright install chromium && npm test
// Une partie seulement : node tests/test.js synchro largeurs
const { chromium } = require('playwright'), fs = require('fs'), http = require('http'), path = require('path');
const RACINE = path.join(__dirname, '..'), FAUX = path.join(__dirname, 'faux-comptes.json');
const TYPES = { html: 'text/html', js: 'text/javascript', png: 'image/png', woff2: 'font/woff2', webmanifest: 'application/manifest+json' };
let bons = 0; const rates = [], erreurs = [];
const verifie = (nom, ok, vu = '') => { ok ? bons++ : rates.push(nom + (vu ? ' → ' + String(vu).slice(0, 260) : '')) };
const choix = process.argv.slice(2);
const etape = async (nom, f) => { if (choix.length && !choix.includes(nom)) return; try { await f() } catch (e) { rates.push(nom + ' : ' + e.message.split('\n')[0]) } };
const serveur = http.createServer((q, r) => {
  let u = decodeURIComponent(q.url.split('?')[0]).replace(/^\/mon-budget/, ''); if (u === '/') u = '/index.html';
  try { const b = fs.readFileSync(path.join(RACINE, path.normalize(u))); r.writeHead(200, { 'content-type': TYPES[u.split('.').pop()] || 'text/plain' }); r.end(b) } catch { r.writeHead(404); r.end() }
});
const gh = { fichier: null, sha: 0, prive: true, coupe: false, code: 'bon-code' };
(async () => {
  await new Promise(r => serveur.listen(0, r)); const port = serveur.address().port, nav = await chromium.launch();
  async function appareil({ date = '2030-05-20T10:00:00+02:00', large = 390, comptes = true, sw = 'block' } = {}) {
    const c = await nav.newContext({ viewport: { width: large, height: 844 }, timezoneId: 'Europe/Paris', locale: 'fr-FR', serviceWorkers: sw, acceptDownloads: true });
    await c.route('https://api.github.com/**', r => {
      const q = r.request(), H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      const rep = (s, o) => r.fulfill({ status: s, headers: H, contentType: 'application/json', body: JSON.stringify(o) });
      if (gh.coupe) return r.abort(); if (q.method() === 'OPTIONS') return rep(200, {});
      if (q.headers().authorization !== 'Bearer ' + gh.code) return rep(401, {});
      if (!q.url().includes('/contents/')) return rep(200, { private: gh.prive });
      if (q.method() === 'GET') return gh.fichier ? rep(200, { sha: '' + gh.sha, content: gh.fichier }) : rep(404, {});
      const d = JSON.parse(q.postData()); if (gh.fichier && d.sha !== '' + gh.sha) return rep(409, {}); gh.fichier = d.content; gh.sha++; rep(200, {});
    });
    const p = await c.newPage(); p.setDefaultTimeout(6000); p.on('pageerror', e => erreurs.push(e.message));
    let t = Date.parse(date); await p.clock.setFixedTime(new Date(t)); p.avance = async (ms = 2000) => p.clock.setFixedTime(new Date(t += ms));
    await p.goto(`http://localhost:${port}/mon-budget/`); await p.waitForTimeout(300);
    p.onglet = x => p.click(`[data-tab=${x}]`); p.texte = async (s = 'body') => (await p.innerText(s)).replace(/\s+/g, ' ');
    p.dettes = async () => { await p.onglet('bord'); return (await p.texte('main')).split('Dettes').pop() };
    p.valide = async () => { await p.avance(); await p.click('#ok'); await p.waitForTimeout(150) };
    p.ajoute = async (type, cat, montant, qui) => { await p.onglet('ajout'); await p.locator('#types .pick', { hasText: type }).click(); if (cat) await p.locator('#cats .pick', { hasText: cat }).click(); if (qui) await p.fill('#person', qui); await p.fill('#amt', montant); await p.valide() };
    p.restaure = async () => { await p.onglet('regl'); await p.setInputFiles('#bfile', FAUX); await p.waitForTimeout(150); await p.click('#byes'); await p.waitForTimeout(100) };
    p.relie = async (code, mdp) => { await p.onglet('regl'); await p.fill('#ydep', 'moi/donnees'); await p.fill('#ytok', code); await p.fill('#ypw', mdp); await p.click('#yon'); await p.waitForTimeout(1800); return p.texte() };
    p.synchro = async () => { await p.onglet('regl'); await p.click('#ynow'); await p.waitForTimeout(700); await p.onglet('bord'); return p.texte() };
    if (comptes) await p.restaure(); return p;
  }
  await etape('totaux', async () => {
    const p = await appareil(); await p.onglet('bord'); const t = await p.texte();
    verifie('revenus, dépenses, épargne', t.includes('540,00 €') && t.includes('530,00 €') && t.includes('10,00 €'), t);
    verifie('épargne sans les prêts', t.includes('Sans les prêts ni les remboursements : 70,00 €'), t);
    verifie('dettes', t.includes('On me doit 330,00') && t.includes('Je dois 60,00'), t);
    for (const [c, k] of [['Courses', 'ok'], ['Divers et sorties', 'warn'], ['Abonnements', 'bad']]) verifie('couleur ' + c, await p.locator('.lim', { hasText: c }).locator('small').getAttribute('class') === k);
    verifie('épargne positive en vert', await p.locator('.card.pos').count() === 1);
  });
  await etape('saisie', async () => {
    const p = await appareil(); await p.onglet('ajout'); verifie('aucune catégorie cochée', await p.locator('#cats :checked').count() === 0);
    await p.fill('#amt', 'abc'); await p.valide(); verifie('montant refusé', (await p.texte('#err')).includes('montant'));
    await p.fill('#amt', '12,5'); await p.valide(); verifie('catégorie obligatoire', (await p.texte('#err')).includes('catégorie'));
    await p.fill('#date', '2030-06-02'); await p.locator('#cats .pick').first().click(); await p.valide(); verifie('date future refusée', (await p.texte('#err')).includes('pas encore'));
    await p.onglet('bord'); await p.onglet('ajout'); verifie('brouillon gardé', await p.inputValue('#amt') === '12,5');
    await p.fill('#date', '2030-05-20'); await p.avance(); await p.evaluate(() => { const o = document.getElementById('ok'); o.click(); o.click() }); await p.waitForTimeout(150);
    await p.onglet('mouv'); verifie('double appui compté une fois', await p.locator('button.li').count() === 10);
    await p.locator('button.li').first().click(); await p.click('#del'); await p.waitForTimeout(150); verifie('suppression', await p.locator('button.li').count() === 9);
    await p.click('#toast button'); await p.waitForTimeout(150); verifie('rétablir', await p.locator('button.li').count() === 10);
    await p.reload(); await p.waitForTimeout(300); await p.onglet('mouv'); verifie('gardé après fermeture', await p.locator('button.li').count() === 10);
  });
  await etape('filtre', async () => {
    const p = await appareil(); await p.onglet('mouv'); await p.click('[data-flt=courses]'); verifie('filtre Courses', await p.locator('button.li').count() === 2 && (await p.texte()).includes('total − 60,00'), await p.texte());
    await p.click('[data-flt=""]'); verifie('Tout', await p.locator('button.li').count() === 9);
  });
  await etape('dettes', async () => {
    const p = await appareil(), bouton = async x => { await p.avance(); await p.locator('#ask button', { hasText: x }).click(); await p.waitForTimeout(150) };
    await p.ajoute('Remboursement', 'On me rembourse', '50', 'Alix'); let d = await p.dettes(); verifie('remboursement partiel', d.includes('Alix 200,00'), d); verifie('compté en revenu', (await p.texte()).includes('590,00'));
    await p.ajoute('Remboursement', 'On me rembourse', '10', 'Basil'); verifie('faute de nom signalée', (await p.texte('#ask')).includes('Tu voulais dire Basile')); await bouton('Basile'); d = await p.dettes(); verifie('nom corrigé', d.includes('Basile 70,00'), d);
    await p.ajoute('Remboursement', 'On me rembourse', '90', 'Basile'); verifie('trop rendu signalé', (await p.texte('#ask')).includes('20,00 € en trop')); await bouton('quand même'); verifie('dette soldée', !(await p.dettes()).includes('Basile'));
    await p.ajoute('Prêt', 'Je prête', '40', 'Denis'); verifie('prêt : nouvelle personne', (await p.dettes()).includes('Denis 40,00')); verifie('compté en dépense', (await p.texte()).includes('570,00'));
    await p.ajoute('Remboursement', 'Je rembourse', '60', 'Chloe'); d = await p.dettes(); verifie('accents ignorés, je ne dois plus rien', !d.includes('Je dois'), d);
    await p.ajoute('Remboursement', 'On me rembourse', '5', ''); verifie('magasin sans nom accepté', await p.locator('#ask').isHidden());
  });
  await etape('nouveau mois', async () => {
    const p = await appareil({ date: '2030-06-01T09:00:00+02:00' }); await p.onglet('bord'); let t = await p.texte(); verifie('mois remis à zéro', t.includes('Juin 2030') && t.includes('Mai 2030 est terminé') && t.includes('Loyer À payer'), t); verifie('dettes gardées', t.includes('On me doit 330,00'));
    const [f] = await Promise.all([p.waitForEvent('download'), p.locator('[data-pdf]').first().click()]); verifie('PDF', f.suggestedFilename() === 'Budget_Mai_2030.pdf' && fs.statSync(await f.path()).size > 5000, f.suggestedFilename());
    await p.click('[data-rec=r-loyer]'); await p.valide(); verifie('loyer en deux touches', (await p.texte()).includes('Payé le 1 juin'), await p.texte());
    await p.onglet('histo'); t = await p.texte(); verifie('historique', t.includes('Mai 2030') && t.includes('Avril 2030') && t.includes('150,00')); await p.click('[data-view=cmp]'); verifie('comparer', (await p.texte()).includes('Un mois face à un autre'));
  });
  await etape('sauvegarde', async () => {
    const p = await appareil(); await p.onglet('regl'); await p.setInputFiles('#bfile', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') }); await p.waitForTimeout(150); verifie('mauvais fichier refusé', (await p.texte('#toast')).includes("n'est pas"));
    const [f] = await Promise.all([p.waitForEvent('download'), p.click('#bsave')]); const a = JSON.parse(fs.readFileSync(await f.path())).donnees, b = JSON.parse(fs.readFileSync(FAUX)).donnees; verifie('copie complète', JSON.stringify(Object.keys(a).sort()) === JSON.stringify(Object.keys(b).sort()));
  });
  await etape('synchro', async () => {
    const a = await appareil(), b = await appareil({ large: 1280, comptes: false });
    verifie('mauvais code', (await a.relie('faux', 'motdepasse')).includes("n'est plus valable")); gh.prive = false; verifie('dépôt public refusé', (await a.relie('bon-code', 'motdepasse')).includes('est public') && !gh.fichier); gh.prive = true;
    verifie('relié', (await a.relie('bon-code', 'motdepasse')).includes('✓ Relié')); verifie('fichier chiffré', !!gh.fichier && !/alix|loyer/i.test(Buffer.from(gh.fichier, 'base64').toString()));
    verifie('mauvais mot de passe', (await b.relie('bon-code', 'autremotdepasse')).includes('ne correspond pas')); await b.relie('bon-code', 'motdepasse'); await b.onglet('bord'); verifie('deuxième appareil rempli', (await b.texte()).includes('On me doit 330,00'));
    gh.coupe = true; await a.ajoute('Dépense', 'Courses', '7'); await b.ajoute('Dépense', 'Courses', '3'); await a.waitForTimeout(1200); verifie('hors ligne annoncé', (await a.texte()).includes('synchro dès que possible')); gh.coupe = false; await a.waitForTimeout(900); await a.synchro(); await b.synchro(); const ta = await a.synchro(), tb = await b.synchro(); verifie('fusion', ta.includes('540,00 €') && ta.includes('70,00 € / 100,00 €') && tb.includes('70,00 € / 100,00 €'), ta);
    const c = await appareil({ date: '2030-06-01T09:00:00+02:00', comptes: false }), d = await appareil({ date: '2030-06-01T09:00:00+02:00', comptes: false }); await c.relie('bon-code', 'motdepasse'); await d.relie('bon-code', 'motdepasse');
    for (const x of [c, d]) { await x.onglet('bord'); await x.click('[data-rec=r-loyer]'); await x.valide() } await c.waitForTimeout(1500); await c.synchro(); await d.synchro(); await c.synchro(); await c.onglet('mouv'); verifie('loyer confirmé sur deux appareils : une fois', await c.locator('button.li').count() === 1);
  });
  await etape('code expiré', async () => {
    const p = await appareil(); await p.relie('bon-code', 'motdepasse'); await p.onglet('bord'); verifie('synchro en marche : pas d\'alerte', await p.locator('#st.ko').count() === 0 && (await p.texte('#st')).includes('synchronisé'), await p.texte('#st'));
    gh.code = 'nouveau-code'; await p.ajoute('Dépense', 'Courses', '7'); await p.waitForTimeout(1300);
    verifie('synchro arrêtée : alerte rouge', await p.locator('#st.ko').count() === 1 && (await p.texte('#st')).includes('Synchro arrêtée'), await p.texte('#st'));
    await p.click('#st button'); verifie('Réparer ouvre la case du code', await p.locator('#ytok').isVisible() && await p.locator('#ypw').count() === 0);
    await p.fill('#ytok', 'encore-faux'); await p.click('#ycode'); await p.waitForTimeout(500); verifie('nouveau code refusé', (await p.texte('#yerr')).includes("n'est plus valable") && await p.evaluate(() => JSON.parse(localStorage.getItem('budget-synchro')).jeton) === 'bon-code');
    const avant = gh.sha; await p.fill('#ytok', 'nouveau-code'); await p.click('#ycode'); await p.waitForTimeout(900); const t = await p.texte();
    verifie('code changé sans tout reconnecter', t.includes('✓ Relié') && gh.sha > avant && await p.locator('#st.ko').count() === 0 && await p.locator('#ycode').count() === 0, t);
    await p.reload(); await p.waitForTimeout(900); verifie('nouveau code gardé', (await p.texte('#st')).includes('synchronisé'), await p.texte('#st')); gh.code = 'bon-code';
  });
  await etape('restauration pendant une synchro', async () => {
    const p = await appareil(); await p.relie('bon-code', 'motdepasse'); await p.setInputFiles('#bfile', FAUX); await p.waitForTimeout(150); await p.evaluate(() => synchro.lancer()); await p.waitForTimeout(500);
    verifie('« Remplacer » reste affiché', await p.locator('#byes').isVisible()); await p.click('#byes'); await p.waitForTimeout(150); verifie('comptes restaurés', (await p.texte()).includes('On me doit 330,00'));
    await p.onglet('regl'); await p.setInputFiles('#bfile', FAUX); await p.waitForTimeout(150); await p.onglet('bord'); await p.onglet('regl'); verifie('changer d\'onglet annule la restauration', await p.locator('#byes').count() === 0);
  });
  await etape('montant proposé', async () => {
    const p = await appareil(), apl = async (id, d, a) => { await p.evaluate(([id, d, a]) => stockage.doc('tx/' + id).set({ d, a, l: 'APL', t: 'in', c: 'apl', rec: 'r-apl', for: d.slice(0, 7), at: 1 }), [id, d, a]); await p.onglet('bord'); return p.texte('main') };
    let t = await apl('v1', '2030-02-05', 60000); verifie('rattrapage pas reproposé', /APL À recevoir Reçu/.test(t), t);
    await apl('v2', '2030-03-05', 20000); t = await apl('v3', '2030-04-05', 20000); verifie('montant habituel proposé', t.includes('APL À recevoir : 200,00'), t);
    await p.click('[data-rec=r-apl]'); verifie('montant prérempli', await p.inputValue('#amt') === '200,00'); await p.click('#close');
    await apl('v4', '2030-05-05', 45000); await p.clock.setFixedTime(new Date('2030-06-01T09:00:00+02:00')); await p.onglet('bord'); t = await p.texte('main'); verifie('mois suivant un rattrapage', t.includes('Juin 2030') && t.includes('APL À recevoir : 200,00'), t);
  });
  await etape('largeurs', async () => {
    const p = await appareil(); for (const w of [320, 390, 768, 1000, 1366]) { await p.setViewportSize({ width: w, height: 800 }); for (const o of ['bord', 'mouv', 'ajout', 'histo', 'regl']) { await p.onglet(o); verifie(`rien ne dépasse (${o}, ${w}px)`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)) } }
  });
  await etape('sans internet', async () => { const p = await appareil({ sw: 'allow' }); await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(800); serveur.close(); serveur.closeAllConnections(); await p.reload(); await p.waitForTimeout(3200); verifie("s'ouvre sans internet", (await p.texte()).includes('On me doit 330,00')) });
  verifie('aucune erreur JavaScript', !erreurs.length, erreurs.join(' | '));
  console.log(`${bons} vérifications réussies, ${rates.length} ratée(s)`); rates.forEach(x => console.log(' ✗ ' + x)); await nav.close(); process.exit(rates.length ? 1 : 0);
})();
