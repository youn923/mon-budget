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
const gh = { fichier: null, sha: 0, prive: true, coupe: false, code: 'bon-code', delai: 0 };
(async () => {
  await new Promise(r => serveur.listen(0, r)); const port = serveur.address().port, nav = await chromium.launch();
  async function appareil({ date = '2030-05-20T10:00:00+02:00', large = 390, comptes = true, sw = 'block' } = {}) {
    const c = await nav.newContext({ viewport: { width: large, height: 844 }, timezoneId: 'Europe/Paris', locale: 'fr-FR', serviceWorkers: sw, acceptDownloads: true });
    await c.route('https://api.github.com/**', async r => {
      const q = r.request(), H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      const rep = (s, o) => r.fulfill({ status: s, headers: H, contentType: 'application/json', body: JSON.stringify(o) });
      if (gh.delai) await new Promise(f => setTimeout(f, gh.delai));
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
  await etape('oubli dans un mois sans détail', async () => {
    const p = await appareil(), ligne = async n => (await p.locator('tr', { hasText: n }).innerText()).replace(/\s+/g, ' '), compare = async () => { await p.onglet('histo'); if (await p.locator('[data-view=""]').count()) await p.click('[data-view=""]'); await p.click('[data-view=cmp]') };
    await compare(); verifie('tiret sans détail', /^Courses – 60(,00)? –$/.test(await ligne('Courses')), await ligne('Courses')); const avant = await ligne('Dépenses');
    await p.click('[data-view=""]'); await p.click('[data-view="2030-04"]'); await p.click('[data-addin]'); await p.locator('#cats .pick', { hasText: 'Courses' }).click(); await p.fill('#amt', '20'); await p.valide(); if (process.env.VOIR) console.log('MOIS', await p.texte('main'));
    const mois = await p.texte('main'); verifie('mois : pas de plafond inventé', mois.includes('que les totaux de ce mois') && !mois.includes('Plafonds') && !mois.includes('Reste') && mois.includes('470,00') && mois.includes('− 20,00'), mois);
    await compare(); for (const c of ['Courses', 'Transports', 'Loyer']) verifie('toujours un tiret après un oubli, ' + c, /^\S+ – \S+ –$/.test(await ligne(c)), await ligne(c)); const t = await p.texte('main'); verifie('tiret expliqué', t.includes('seuls les totaux de ce mois sont connus')); verifie("l'oubli compte dans le total", avant.includes('450') && (await ligne('Dépenses')).includes('470'), await ligne('Dépenses'));
    await p.selectOption('#metric', 'transports'); verifie('graphique : tiret aussi', (await p.locator('[data-p="2030-04"]').innerText()).trim() === '–'); await p.click('[data-p="2030-04"]'); verifie('graphique expliqué', (await p.texte('main')).includes('Pas de détail par catégorie pour ce mois'));
  });
  await etape('épargne dans Comparer', async () => {
    const p = await appareil(), compare = async () => { await p.onglet('histo'); await p.click('[data-view=cmp]') }, barres = m => p.evaluate(m => [...document.querySelectorAll(`[data-p="${m}"] i`)].map(i => { const r = i.getBoundingClientRect(); return { h: r.height, bas: r.bottom } }), m);
    await compare(); let b = await barres('2030-04'); verifie('trois barres', b.length === 3 && (await p.texte('main')).includes('Épargne')); verifie('épargne à la bonne hauteur', Math.abs(b[2].h / b[0].h - 150 / 600) < .01, JSON.stringify(b)); verifie('un seul mois terminé : pas de meilleur mois', !(await p.texte('main')).includes('le plus de côté'));
    const coupe = await p.evaluate(() => ['#ma', '#mb'].some(i => { const s = document.querySelector(i), c = document.createElement('canvas').getContext('2d'); c.font = getComputedStyle(s).font; return Math.max(...[...s.options].map(o => c.measureText(o.text).width)) > s.clientWidth - 24 - 26 })); verifie('mois non coupés', !coupe && (await p.innerText('#ma option:checked')) === 'Avril 2030');
    await p.selectOption('#metric', 'courses'); verifie('une catégorie : une seule barre', (await barres('2030-05')).length === 1 && !(await p.texte('main')).includes('le plus de côté'));
    const q = await appareil({ date: '2030-06-10T09:00:00+02:00' }); await q.ajoute('Dépense', 'Courses', '120'); await q.onglet('histo'); await q.click('[data-view=cmp]'); const t = await q.texte('main'); verifie('meilleur mois', t.includes("C'est en avril 2030 que tu as mis le plus de côté : 150,00 € Ses prêts éventuels sont comptés"), t);
    const g = await q.evaluate(() => [...document.querySelectorAll('[data-p="2030-06"] i')].map(i => i.getBoundingClientRect().height)); verifie('plus dépensé que gagné : pas de barre épargne', g.length === 3 && g[1] > 0 && g[2] === 0 && !t.includes('plus que tes revenus'), JSON.stringify(g));
  });
  await etape('meilleur mois sans les prêts', async () => {
    const p = await appareil({ date: '2030-08-10T09:00:00+02:00', comptes: false }), fiche = (id, d, t, a, plus) => p.evaluate(([id, d, t, a, plus]) => stockage.doc('tx/' + id).set({ d, t, a, l: '', at: 1, ...plus }), [id, d, t, a, plus]), compare = async () => { await p.onglet('histo'); if (await p.locator('[data-view=""]').count()) await p.click('[data-view=""]'); await p.click('[data-view=cmp]'); return p.texte('main') };
    await fiche('j1', '2030-06-05', 'in', 50000, { c: 'bourse' }); await fiche('j2', '2030-06-06', 'out', 30000, { c: 'courses' }); await fiche('j3', '2030-06-07', 'lend', 15000, { p: 'Alix' });
    await fiche('k1', '2030-07-05', 'in', 50000, { c: 'bourse' }); await fiche('k2', '2030-07-06', 'out', 40000, { c: 'courses' }); await fiche('k3', '2030-07-07', 'back', 15000, { p: 'Alix' });
    let t = await compare(); verifie('un prêt rendu ne fait pas gagner un mois', t.includes("C'est en juin 2030 que tu as mis le plus de côté : 200,00 € Sans les prêts ni les remboursements."), t);
    await p.click('[data-p="2030-07"]'); t = await p.texte('main'); verifie('les prêts comptent toujours dans l\'épargne du mois', t.includes('Épargne 250,00 €'), t);
    await fiche('j4', '2030-06-08', 'out', 20000, { c: 'courses' }); await fiche('k4', '2030-07-08', 'out', 10000, { c: 'courses' }); t = await compare(); verifie('seulement des prêts rendus : pas de meilleur mois', !t.includes('le plus de côté'), t);
  });
  await etape('ligne du haut', async () => {
    const p = await appareil({ date: '2030-05-01T10:00:00+02:00' }), etat = async () => (await p.locator('#st').getAttribute('class')) + '|' + await p.texte('#st'), a = async d => { await p.clock.setFixedTime(new Date(d + 'T10:00:00+02:00')); await p.reload(); await p.waitForTimeout(300); return etat() };
    let e = await etat(); verifie('aucune copie : orange', e === 'old|✓ Enregistré sur cet appareil seulement. Aucune copie.', e);
    await p.onglet('regl'); await Promise.all([p.waitForEvent('download'), p.click('#bsave')]); await p.waitForTimeout(150); e = await etat(); verifie('copie faite : vert tout de suite', e === '|✓ Enregistré sur cet appareil seulement. Dernière copie : le 1 mai.', e);
    e = await a('2030-05-31'); verifie('copie de 30 jours : vert', e.startsWith('|'), e); e = await a('2030-06-01'); verifie('copie de 31 jours : orange', e === 'old|✓ Enregistré sur cet appareil seulement. Dernière copie : le 1 mai.', e);
    gh.fichier = null; await p.relie('bon-code', 'motdepasse'); e = await etat(); verifie('synchro active : pas de rappel', e.startsWith('|') && e.includes('synchronisé') && !e.includes('seulement'), e);
    await p.click('#yoff'); await p.waitForTimeout(200); gh.fichier = null; e = await etat(); verifie('synchro retirée : le rappel revient', e.startsWith('old|'), e);
    const v = await appareil({ comptes: false }); verifie('appli vide : pas d\'orange', (await v.locator('#st').getAttribute('class')) === '', await v.texte('#st'));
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
  await etape('synchro arrêtée', async () => {
    const p = await appareil(); await p.relie('bon-code', 'motdepasse'); await p.onglet('regl'); await p.click('#ynow'); await p.waitForTimeout(500); verifie('« Synchroniser » dit que c\'est fait', (await p.texte('#toast')).includes('✓ Synchronisé'));
    gh.code = 'nouveau-code'; gh.delai = 400; await p.click('#ynow'); await p.waitForTimeout(100); verifie('« Synchroniser » réagit tout de suite', await p.locator('#ynow').isDisabled()); await p.waitForTimeout(1500); verifie('« Synchroniser » explique l\'échec', (await p.texte('#toast')).includes("n'est plus valable") && await p.locator('#ynow').isEnabled(), await p.texte('#toast')); gh.delai = 0;
    gh.coupe = true; await p.evaluate(() => synchro.lancer()); await p.waitForTimeout(300); verifie('coupure après un code expiré : alerte gardée', await p.locator('#st.ko').count() === 1 && await p.locator('#ytok').isVisible(), await p.texte('#st')); gh.coupe = false; gh.code = 'bon-code';
    await p.evaluate(() => synchro.lancer()); await p.waitForTimeout(300); verifie('alerte retirée quand la synchro repart', (await p.texte('#st')).includes('synchronisé'), await p.texte('#st'));
  });
  await etape('ajout pendant un envoi', async () => {
    const p = await appareil(); await p.relie('bon-code', 'motdepasse'); await p.ajoute('Dépense', 'Courses', '7'); const avant = gh.sha; gh.delai = 1000; await p.waitForTimeout(2200); await p.ajoute('Dépense', 'Courses', '8'); let faux = 0;
    for (let i = 0; i < 80 && gh.sha < avant + 2; i++) { const t = await p.texte('#st'); if (t.includes('synchronisé') && gh.sha < avant + 2) faux++; await p.waitForTimeout(100) }
    verifie('« synchronisé » jamais annoncé avant l\'envoi', gh.sha === avant + 2 && !faux, faux + ' fois, ' + (gh.sha - avant) + ' envois'); await p.waitForTimeout(1500); verifie('puis annoncé une fois parti', (await p.texte('#st')).includes('synchronisé'), await p.texte('#st')); gh.delai = 0;
  });
  await etape('réglages sur deux appareils', async () => {
    const a = await appareil(), b = await appareil({ comptes: false }), regl = async p => { await p.evaluate(() => synchro.lancer()); await p.waitForTimeout(300) }, lit = () => a.evaluate(() => JSON.parse(localStorage.getItem('budget-donnees')).donnees['settings/main']); await a.relie('bon-code', 'motdepasse'); await b.relie('bon-code', 'motdepasse');
    await a.onglet('regl'); await a.getByLabel('Plafond de Transports').click(); await b.avance(); await b.onglet('regl'); await b.getByLabel('Supprimer Transports').click(); await b.waitForTimeout(100); await regl(b); await regl(a);
    await a.avance(9000); await a.getByLabel('Plafond de Transports').fill('77'); await a.keyboard.press('Tab'); await a.waitForTimeout(500); let s = await lit(); verifie('plafond jamais donné à une autre catégorie', s.cats.map(c => c.cap).join() === '30000,10000,2000,5000', JSON.stringify(s.cats));
    await a.locator('.rec input[aria-label=Montant]').last().click(); await b.avance(20000); await b.getByLabel('Supprimer Loyer').last().click(); await b.waitForTimeout(100); await regl(b); await regl(a); await a.avance(30000); await a.locator('.rec input[aria-label=Montant]').last().fill('210'); await a.keyboard.press('Tab'); await a.waitForTimeout(500); s = await lit(); verifie('montant mis sur la bonne ligne', s.recs.map(r => r.l + r.a).join() === 'Bourse50000,APL21000', JSON.stringify(s.recs));
    const c = await appareil({ date: '2030-06-01T09:00:00+02:00' }); await c.evaluate(async () => { await stockage.doc('tx/skip-2030-06-r-loyer').set({ d: '2030-06-01', for: '2030-06', t: 'skip', rec: 'r-loyer', a: 0 }); await stockage.doc('tx/rec-r-loyer-2030-06').set({ d: '2030-06-01', for: '2030-06', t: 'out', c: 'loyer', rec: 'r-loyer', a: 30000, l: 'Loyer', at: 20 }) }); await c.onglet('bord'); verifie('payé ici, « pas ce mois-ci » ailleurs : payé', (await c.texte('main')).includes('Loyer Payé le 1 juin'), await c.texte('main'));
  });
  await etape('paramètres', async () => {
    const p = await appareil({ large: 1366 }); await p.onglet('regl'); await p.evaluate(() => { document.getElementById('toast').hidden = true });
    for (const b of ['#cadd', '#radd']) { const n = await p.locator('.set').count(); await p.locator(b).scrollIntoViewIfNeeded(); await p.locator('#cc1').evaluate(e => e.focus({ preventScroll: true })); await p.locator('#cc1').evaluate(e => e.select()); await p.keyboard.type(b === '#cadd' ? '120' : '130'); const z = await p.locator(b).boundingBox(); await p.mouse.move(z.x + 20, z.y + 20); await p.mouse.down(); await p.waitForTimeout(90); await p.mouse.up(); await p.waitForTimeout(500); verifie('bouton pris en compte juste après une saisie ' + b, await p.locator('.set').count() === n + 1) }
    await p.fill('#cn1', ''); await p.keyboard.press('Tab'); await p.waitForTimeout(100); verifie('nom vidé : l\'ancien revient', await p.inputValue('#cn1') === 'Courses');
  });
  await etape('fenêtre', async () => {
    const p = await appareil({ large: 1366 }), ouverte = () => p.evaluate(() => document.getElementById('dlg').open); await p.onglet('mouv'); await p.locator('button.li').first().click(); await p.fill('#amt', '123,45');
    const z = await p.locator('#dlg').boundingBox(), m = await p.locator('#amt').boundingBox(); await p.mouse.click(z.x + 6, z.y + z.height / 2); verifie('appui au bord : rien ne se ferme', await ouverte());
    await p.mouse.move(m.x + m.width / 2, m.y + 30); await p.mouse.down(); await p.mouse.move(20, m.y + 30, { steps: 4 }); await p.mouse.up(); verifie('sélection qui déborde : rien ne se ferme', await ouverte() && await p.inputValue('#amt') === '123,45'); await p.mouse.click(20, 300); verifie('appui dehors : fermé', !await ouverte());
  });
  await etape('fichier abîmé', async () => {
    const p = await appareil(), avec = async f => { const d = JSON.parse(fs.readFileSync(FAUX)); f(d.donnees); await p.onglet('regl'); await p.setInputFiles('#bfile', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(d)) }); await p.waitForTimeout(150); return p.locator('#byes').count() };
    for (const [nom, f] of [['catégorie vide', d => { d['settings/main'].cats = [null] }], ['mois inconnu', d => { d['hist/xx'] = { rev: 1, dep: 1 } }], ['mois concerné illisible', d => { d['tx/a2'].for = 'x' }]]) verifie('sauvegarde abîmée refusée : ' + nom, await avec(f) === 0);
    verifie('sauvegarde sans réglages acceptée', await avec(d => { delete d['settings/main'] }) === 1); await p.click('#byes'); await p.waitForTimeout(100); await p.onglet('regl'); verifie('réglages d\'origine repris tout de suite', await p.inputValue('#goal') === '' && await p.locator('.rec').count() === 0);
  });
  await etape('affichage', async () => {
    const p = await appareil(); await p.ajoute('Dépense', 'Divers', '9234,56'); await p.onglet('regl'); await p.fill('#cn4', 'Électroménager et informatique'); await p.keyboard.press('Tab'); await p.waitForTimeout(400); await p.onglet('bord');
    for (const w of [320, 390, 768, 1000, 1366]) { await p.setViewportSize({ width: w, height: 800 }); const c = await p.evaluate(() => [...document.querySelectorAll('.two .big,.lim p span')].filter(e => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().right > e.closest('.card').getBoundingClientRect().right - 4 }).map(e => e.textContent)); verifie('montants entiers à ' + w + 'px', !c.length, c.join(' | ')) }
    verifie('accents décomposés dans le PDF', await p.evaluate(async () => { await stockage.doc('tx/a3').set({ d: '2030-05-04', t: 'out', c: 'courses', a: 4000, l: 'Cafe\u0301', at: 3 }); const s = makePdf('2030-05').output(); return s.includes('Caf\u00e9') && !s.includes('Cafe?') }));
  });
  await etape('largeurs', async () => {
    const p = await appareil(); for (const w of [320, 390, 768, 1000, 1366]) { await p.setViewportSize({ width: w, height: 800 }); for (const o of ['bord', 'mouv', 'ajout', 'histo', 'regl']) { await p.onglet(o); verifie(`rien ne dépasse (${o}, ${w}px)`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)) } }
  });
  await etape('sans internet', async () => { const p = await appareil({ sw: 'allow' }); await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(800); serveur.close(); serveur.closeAllConnections(); await p.reload(); await p.waitForTimeout(3200); verifie("s'ouvre sans internet", (await p.texte()).includes('On me doit 330,00')) });
  verifie('aucune erreur JavaScript', !erreurs.length, erreurs.join(' | '));
  console.log(`${bons} vérifications réussies, ${rates.length} ratée(s)`); rates.forEach(x => console.log(' ✗ ' + x)); await nav.close(); process.exit(rates.length ? 1 : 0);
})();
