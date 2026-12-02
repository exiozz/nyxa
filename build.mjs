// Construit le site statique dans dist/ : copie les sources, regroupe les dépendances, génère les listes de mots et les icônes.
import { rmSync, mkdirSync, cpSync, writeFileSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { Resvg } from '@resvg/resvg-js';

const require = createRequire(import.meta.url);
const out = 'dist';
rmSync(out, { recursive: true, force: true });
mkdirSync(out + '/vendor', { recursive: true });
for (const f of ['index.html', 'admin.html', 'manifest.webmanifest', 'sw.js', 'css', 'js', 'assets']) cpSync(f, out + '/' + f, { recursive: true });

await build({ stdin: { contents: "export { joinRoom } from 'trystero'", resolveDir: '.' }, bundle: true, format: 'esm', minify: true, outfile: out + '/vendor/trystero.js', legalComments: 'eof' });
await build({ entryPoints: [require.resolve('qrcode-generator')], minify: true, outfile: out + '/vendor/qrcode.js', legalComments: 'eof' });
await build({ entryPoints: [require.resolve('jsqr')], minify: true, outfile: out + '/vendor/jsqr.js', legalComments: 'eof' });
// Polices auto-hébergées (aucune requête vers un service tiers)
mkdirSync(out + '/fonts', { recursive: true });
for (const [pkg, file] of [['inter', 'inter-latin-wght-normal.woff2'], ['space-grotesk', 'space-grotesk-latin-wght-normal.woff2'], ['jetbrains-mono', 'jetbrains-mono-latin-wght-normal.woff2']])
  cpSync(`node_modules/@fontsource-variable/${pkg}/files/${file}`, `${out}/fonts/${file}`);
cpSync('node_modules/trystero/LICENSE', out + '/vendor/LICENSE-trystero.txt');
cpSync('node_modules/jsqr/LICENSE', out + '/vendor/LICENSE-jsqr.txt');

// Listes de mots : FR (4096 mots simples, an-array-of-french-words, MIT) + EN (liste longue EFF, CC BY 3.0)
const fr = require('an-array-of-french-words');
const bad = /(ais|ait|aient|ions|iez|ons|ent|asse|asses|erai|eras|era|erez|eront|ames|ates|irent|urent|ssiez|sses|rais|rait|rez|ees|ies|aux)$/;
let w = [...new Set(fr.filter(x => /^[a-z]{4,7}$/.test(x) && !bad.test(x) && !x.endsWith('s')))];
let s = 12345; const r = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
for (let i = w.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [w[i], w[j]] = [w[j], w[i]]; }
w = w.slice(0, 4096).sort();
const enRaw = require('eff-diceware-passphrase/wordlist.json');
const en = Array.isArray(enRaw) ? enRaw : Object.values(enRaw);
writeFileSync(out + '/js/words.js', `// FR : an-array-of-french-words (MIT). EN : liste longue de l'EFF (CC BY 3.0).\nexport const FR = ${JSON.stringify(w.join(' '))}.split(' ');\nexport const EN = ${JSON.stringify(en.join(' '))}.split(' ');\n`);

// Icônes PNG depuis le logo SVG
const svg = readFileSync('assets/logo.svg');
for (const size of [192, 512]) writeFileSync(`${out}/assets/icon-${size}.png`, new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng());

// Version du cache hors ligne = date du build
writeFileSync(out + '/sw.js', readFileSync(out + '/sw.js', 'utf8').replace("'nyxa-v1'", `'nyxa-${Date.now()}'`));
console.log('Build OK →', out, '|', w.length, 'mots FR,', en.length, 'mots EN');
