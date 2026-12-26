// Aucun caractère chinois sans son pinyin, sur la page réellement affichée.
//   node tools/pinyin.mjs [recipes.json]
//
// Avec recipes.json (dépôt privé), parcourt chaque fiche, le mode cuisson, les
// courses et l'écran « Montrer au marchand », en français, anglais et tagalog.
// Sans lui, contrôle l'interface et le nom chinois de chaque article de courses.
// En chinois, la page n'affiche volontairement pas de pinyin.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
const contenu = process.argv[2] ? readFileSync(process.argv[2], 'utf8') : null;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json' };
const serveur = createServer((q, r) => {
  const chemin = new URL(q.url, 'http://x').pathname.slice(1) || 'index.html';
  try {
    const b = readFileSync(join(racine, chemin));
    r.writeHead(200, { 'Content-Type': TYPES[extname(chemin)] || 'application/octet-stream' });
    r.end(b);
  } catch { r.writeHead(404).end(); }
});
await new Promise(ok => serveur.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${serveur.address().port}/`;

const navigateur = await chromium.launch();

async function controler(langue) {
  const contexte = await navigateur.newContext({ viewport: { width: 390, height: 844 } });
  await contexte.route(u => !u.href.startsWith(base), r => r.abort());
  await contexte.addInitScript(c => { if (c) localStorage.setItem('carnet-content', c); }, contenu);
  const page = await contexte.newPage();
  await page.goto(base);
  const resultat = await page.evaluate(l => {
    const HANZI = /[\u3400-\u9fff]/, SUITE = /[\u3040-\u30ff\u3400-\u9fff]+/g;
    const manque = new Set();
    LANG = l; applyLang();
    // Une suite chinoise doit finir son nœud de texte et être suivie de son pinyin.
    const lire = (sel, ou) => {
      const racine = document.querySelector(sel);
      const marche = document.createTreeWalker(racine, NodeFilter.SHOW_TEXT);
      for (let n; (n = marche.nextNode());) {
        const suites = (n.data.match(SUITE) || []).filter(s => HANZI.test(s));
        if (!suites.length) continue;
        const suivant = n.nextSibling;
        const ok = suites.length === 1 && n.data.trimEnd().endsWith(suites[0]) && suivant && suivant.className === 'py' && suivant.textContent.trim();
        if (!ok) manque.add(ou + ' : ' + n.data.trim().slice(0, 80));
      }
    };
    const fiches = Object.keys(R);
    for (const id of fiches) {
      openFiche(id); lire('#s-fiche', id);
      A.ftab(document.querySelector('[data-t=rec]')); lire('#s-fiche', id);
      COOK = null; startCook();
      for (COOK.i = 0; COOK.i <= R[id].s.length; COOK.i++) {
        if (!COOK.i && !hasMise(id)) continue;
        draw(); lire('#s-cook', id + ', mode cuisson');
      }
      COOK = null;
      shopKeys(id).forEach(k => BASKET.includes(k) || BASKET.push(k));
    }
    if (fiches.length) { saveBasket(); show('shop'); OPEND = true; redraw(); lire('#s-shop', 'courses'); }
    for (const e of ['home', 'week', 'set']) { show(e); lire('#s-' + e, e); }
    lire('#nav', 'menu');
    // Tables de courses : chaque nom à montrer au marchand a son pinyin.
    for (const [nom, [zh, pinyin]] of Object.entries(SHOP_ZH)) {
      if (HANZI.test(zh) && !(pinyin && (PY[zh] || !fiches.length))) manque.add('article « ' + nom + ' » : ' + zh);
    }
    return { fiches: fiches.length, articles: Object.keys(SHOP_ZH).length, manque: [...manque] };
  }, langue);
  await contexte.close();
  return { langue, ...resultat };
}

let echecs = 0;
try {
  for (const r of await Promise.all(['fr', 'en', 'tl'].map(controler))) {
    console.log(`Pinyin ${r.langue} : ${r.fiches} fiche(s), ${r.articles} article(s), ${r.manque.length} oubli(s).`);
    r.manque.forEach(m => console.log('  - ' + m));
    echecs += r.manque.length;
    if (contenu && !r.fiches) { console.log('  - aucune fiche chargée : contrôle sans valeur'); echecs++; }
  }
} finally { await navigateur.close(); serveur.close(); }
process.exit(echecs ? 1 : 0);
