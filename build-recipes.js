// Fabrique recipes.json à partir de la source des recettes, recipes.src.js,
// rangée dans le dépôt privé Gluminou/carnet-recettes-data :
//   node build-recipes.js <recipes.src.js> <recipes.json>
// Source unique : les blocs "var R_FR = {...}" / "var ORDER_FR=[...]" et
// leurs équivalents anglais.
//
// Le script refuse d'écrire si les deux langues divergent de structure.
// Ce n'est pas du zèle : les cases à cocher de l'application sont indexées
// par position, donc un ingrédient ou une étape en plus d'un côté ferait
// silencieusement correspondre les coches aux mauvaises lignes.
const fs = require('fs');
const src = process.argv[2], out = process.argv[3];
if (!src || !out) throw new Error('usage : node build-recipes.js <recipes.src.js> <recipes.json>');

const s = fs.readFileSync(src, 'utf8');
if (s.indexOf('var R_FR = {') < 0 || s.indexOf('var R_EN={') < 0) throw new Error('blocs R_FR / R_EN introuvables dans ' + src);
// Le chinois est facultatif tant qu'il n'est pas complet : sans bloc R_ZH,
// le carnet reste bilingue et la bascule ne propose que deux langues.
const aZH = s.indexOf('var R_ZH={') >= 0;
const aTL = s.indexOf('var R_TL={') >= 0;
const d = eval(s + '\n({R: R_FR, ORDER: ORDER_FR, R_EN: R_EN, ORDER_EN: ORDER_EN'
  + (aZH ? ', R_ZH: R_ZH, ORDER_ZH: ORDER_ZH' : '')
  + (aTL ? ', R_TL: R_TL, ORDER_TL: ORDER_TL' : '') + '})');

// --- le menu et les données se répondent, dans les deux langues ---
function checkMenu(R, ORDER, lang) {
  const inMenu = [];
  ORDER.forEach(g => g[1].forEach(k => {
    inMenu.push(k);
    if (!R[k]) throw new Error(lang + ' : recette au menu mais absente des données : ' + k);
  }));
  Object.keys(R).forEach(k => {
    if (inMenu.indexOf(k) < 0) throw new Error(lang + ' : recette orpheline, absente du menu : ' + k);
  });
  return inMenu;
}
const fr = checkMenu(d.R, d.ORDER, 'FR');
const en = checkMenu(d.R_EN, d.ORDER_EN, 'EN');
if (fr.join() !== en.join()) throw new Error('ordre des recettes différent entre FR et EN');
if (d.ORDER.length !== d.ORDER_EN.length) throw new Error('nombre de catégories différent entre FR et EN');
if (aZH) {
  const zh = checkMenu(d.R_ZH, d.ORDER_ZH, 'ZH');
  if (fr.join() !== zh.join()) throw new Error('ordre des recettes différent entre FR et ZH');
  if (d.ORDER.length !== d.ORDER_ZH.length) throw new Error('nombre de catégories différent entre FR et ZH');
}
/* Le tagalog se remplit recette par recette : une fiche encore absente est
   servie en anglais, et le compte des manquantes est affiché à la
   fabrication. Les fiches présentes, elles, doivent concorder. */
let tlManque = [];
if (aTL) {
  Object.keys(d.R_TL).forEach(k => {
    if (!d.R[k]) throw new Error('TL : recette inconnue dans le carnet : ' + k);
  });
  tlManque = fr.filter(k => !d.R_TL[k]);
  tlManque.forEach(k => { d.R_TL[k] = d.R_EN[k]; });
  d.ORDER_TL = d.ORDER_TL && d.ORDER_TL.length ? d.ORDER_TL : d.ORDER_EN;
  const tl = checkMenu(d.R_TL, d.ORDER_TL, 'TL');
  if (fr.join() !== tl.join()) throw new Error('ordre des recettes différent entre FR et TL');
  if (d.ORDER.length !== d.ORDER_TL.length) throw new Error('nombre de catégories différent entre FR et TL');
}

// --- chaque fiche a la même ossature des deux côtés ---
function count(x) { return Array.isArray(x) ? x.length : 0; }
function compare(f, autre, k, lang, hanzi) {
  const why = msg => { throw new Error(k + ' (' + lang + ') : ' + msg); };

  if (count(f.g) !== count(autre.g)) why('nombre de groupes différent');
  f.g.forEach((grp, gi) => {
    if (count(grp[1]) !== count(autre.g[gi][1])) why('groupe ' + (gi + 1) + ' : nombre d\'ingrédients différent');
    // La version chinoise nomme ses ingrédients en chinois : la pastille
    // de caractères y est redondante, donc facultative. Si elle est là,
    // elle doit correspondre.
    if (!hanzi) return;
    grp[1].forEach((it, ii) => {
      const ai = autre.g[gi][1][ii];
      const fh = (it[2] || {}).h || '', ah = (ai[2] || {}).h || '';
      if (fh !== ah) why('ingrédient ' + (gi + 1) + '.' + (ii + 1) + ' : caractères chinois différents (' + fh + ' / ' + ah + ')');
    });
  });

  if (count(f.pr) !== count(autre.pr)) why('nombre de lignes de préparation différent');
  if (count(f.s) !== count(autre.s)) why('nombre d\'étapes différent');
  if (count(f.no) !== count(autre.no)) why('nombre de notes différent');
  if (!!f.p !== !!autre.p) why('la conclusion existe d\'un seul côté');
  // Le titre chinois en pastille n'a pas de sens dans la version chinoise,
  // où le nom du plat est déjà en chinois : il y vaut la chaîne vide.
  if (hanzi && f.cjk !== autre.cjk) why('titre chinois différent');
  (f.no || []).forEach((n, i) => {
    if (!!n[2] !== !!(autre.no[i] || [])[2]) why('note ' + (i + 1) + ' : marquage différent');
  });
}
fr.forEach(k => {
  compare(d.R[k], d.R_EN[k], k, 'EN', true);
  if (aZH) compare(d.R[k], d.R_ZH[k], k, 'ZH', false);
  if (aTL) compare(d.R[k], d.R_TL[k], k, 'TL', false);
});

/* Numéro de fabrication.
   Il permet à la page d'ignorer un recipes.json plus ancien qu'elle au lieu
   de se laisser écraser : c'est arrivé le 21 novembre 2026, l'artefact
   servant encore un recipes.json d'avant le passage au bilingue, si bien
   que la page affichait 28 recettes alors qu'elle en embarquait 29.
   Il n'augmente que lorsque le contenu change, pour que la CI puisse
   refabriquer le fichier et le retrouver identique. */
const corps = { R: d.R, ORDER: d.ORDER, R_EN: d.R_EN, ORDER_EN: d.ORDER_EN };
if (aZH) { corps.R_ZH = d.R_ZH; corps.ORDER_ZH = d.ORDER_ZH; }
if (aTL) { corps.R_TL = d.R_TL; corps.ORDER_TL = d.ORDER_TL; }
let v = 1;
try {
  const ancien = JSON.parse(fs.readFileSync(out, 'utf8'));
  const avant = { R: ancien.R, ORDER: ancien.ORDER, R_EN: ancien.R_EN, ORDER_EN: ancien.ORDER_EN };
  if (ancien.R_ZH) { avant.R_ZH = ancien.R_ZH; avant.ORDER_ZH = ancien.ORDER_ZH; }
  if (ancien.R_TL) { avant.R_TL = ancien.R_TL; avant.ORDER_TL = ancien.ORDER_TL; }
  const memeContenu = JSON.stringify(avant) === JSON.stringify(corps);
  const vAncien = typeof ancien.v === 'number' ? ancien.v : 0;
  v = memeContenu ? (vAncien || 1) : vAncien + 1;
} catch (e) { /* premier passage */ }

fs.writeFileSync(out, JSON.stringify(Object.assign({ v: v }, corps)));
console.log(fr.length + ' recettes × ' + (2 + (aZH?1:0) + (aTL?1:0)) + ' langues écrites dans ' + out + ' (fabrication ' + v + ')');
if (aTL && tlManque.length) console.log('  tagalog : ' + (fr.length - tlManque.length) + '/' + fr.length + ' traduites, les autres servies en anglais');
d.ORDER.forEach((g, i) => console.log('  ' + g[0] + ' / ' + d.ORDER_EN[i][0] + ' : ' + g[1].length));
