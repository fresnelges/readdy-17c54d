// ─────────────────────────────────────────────────────────────
// ZIFEK — Incrémentation automatique de la version de la plateforme.
//
// Schéma : MAJEUR.MINEUR.CORRECTIF, le MINEUR avance de +1 à chaque
// publication GitHub, et passe au niveau suivant au-delà de 9 :
//   v1.0 → v1.1 → v1.2 … → v1.9 → v2.0 → v2.1 …
// (le correctif est remis à 0 à chaque incrément).
//
// Le script lit `VERSION`, l'incrémente, puis réécrit :
//   • le fichier `VERSION`
//   • la constante ZIFEK_VERSION de `src/lib/platformVersion.ts`
//     (c'est elle qui est affichée dans les tableaux de bord).
//
// Appelé automatiquement par le workflow GitHub à chaque push
// (voir .github/workflows/version-bump.yml).
// ─────────────────────────────────────────────────────────────
import { readFileSync, writeFileSync } from 'node:fs';

const VERSION_FILE = 'VERSION';
const THEME_FILE = 'src/lib/platformVersion.ts';

function readCurrent() {
  try {
    const raw = readFileSync(VERSION_FILE, 'utf8').trim();
    const parts = raw.split('.').map((n) => parseInt(n, 10));
    if (parts.length >= 2 && parts.every((n) => Number.isFinite(n))) {
      return { major: parts[0], minor: parts[1], patch: parts[2] || 0 };
    }
  } catch {
    /* fichier absent : on démarre à la version initiale */
  }
  return { major: 1, minor: 0, patch: 0 };
}

function bump({ major, minor }) {
  let nextMinor = minor + 1;
  let nextMajor = major;
  if (nextMinor > 9) {
    nextMajor += 1;
    nextMinor = 0;
  }
  return { major: nextMajor, minor: nextMinor, patch: 0 };
}

const current = readCurrent();
const next = bump(current);
const label = `${next.major}.${next.minor}.${next.patch}`;

writeFileSync(VERSION_FILE, `${label}\n`, 'utf8');

try {
  let src = readFileSync(THEME_FILE, 'utf8');
  const replaced = src.replace(
    /export const ZIFEK_VERSION = '[^']*';/,
    `export const ZIFEK_VERSION = '${label}';`,
  );
  if (replaced !== src) writeFileSync(THEME_FILE, replaced, 'utf8');
} catch (e) {
  console.error('[bump-version] impossible de mettre à jour platformVersion.ts :', e);
}

console.log(`[bump-version] ${current.major}.${current.minor}.${current.patch} → ${label}`);