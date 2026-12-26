// L'artifact installé sur les téléphones sert-il exactement les fichiers du dépôt ?
//   node tools/artifact.mjs <liste.json>
//
// liste.json est la réponse de l'outil list_files sur l'artifact de l'app
// (« files » : path, sha256). Il n'y a pas d'autre accès possible depuis un
// script : l'artifact est privé. À lancer après chaque publication ; tant que
// ce script sort en erreur, la publication n'est pas terminée.
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
if (!process.argv[2]) { console.error('usage : node tools/artifact.mjs <liste.json>'); process.exit(2); }

const FICHIERS = ['index.html', 'sync.js', 'updates.js', 'version.json', 'changelog.json', 'manifest.webmanifest',
  ...readdirSync(racine).filter(n => /^icon-\d+\.png$/.test(n)),
  ...readdirSync(join(racine, 'fonts')).filter(n => n.endsWith('.woff2')).map(n => 'fonts/' + n)];
const servis = new Map(JSON.parse(readFileSync(process.argv[2], 'utf8')).files.map(f => [f.path, f.sha256]));

const ecarts = FICHIERS.flatMap(n => {
  const ici = createHash('sha256').update(readFileSync(join(racine, n))).digest('hex');
  if (!servis.has(n)) return [`${n} : absent de l'artifact`];
  return servis.get(n) === ici ? [] : [`${n} : différent`];
});
if (ecarts.length) {
  console.log('ARTIFACT EN RETARD, à publier de nouveau :');
  ecarts.forEach(e => console.log('  - ' + e));
  process.exit(1);
}
console.log(`Artifact à jour : ${FICHIERS.length} fichiers identiques au dépôt.`);
