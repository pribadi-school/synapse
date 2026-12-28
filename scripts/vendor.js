'use strict';
// Copies the fonts and icons Synapse uses into public/vendor, so pages load nothing from other sites.
const fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '..'), mod = p => path.join(root, 'node_modules', p), out = path.join(root, 'public/vendor');
fs.mkdirSync(out, { recursive: true });
let css = '';
for (const [style, file, cls] of [['regular', 'Phosphor', 'ph'], ['duotone', 'Phosphor-Duotone', 'ph-duotone']]) {
  fs.copyFileSync(mod(`@phosphor-icons/web/src/${style}/${file}.woff2`), path.join(out, file + '.woff2'));
  css += fs.readFileSync(mod(`@phosphor-icons/web/src/${style}/style.css`), 'utf8').replace(/src:[\s\S]*?;/, `src: url("./${file}.woff2") format("woff2");`).replace(/font-display: block;?/, 'font-display: block;') + '\n';
}
const font = (family, pkg, file, style, weight, scope = '@fontsource-variable') => { fs.copyFileSync(mod(`${scope}/${pkg}/files/${file}.woff2`), path.join(out, file + '.woff2')); css += `@font-face{font-family:"${family}";font-style:${style};font-weight:${weight};font-display:swap;src:url("./${file}.woff2") format("woff2")}\n`; };
font('Fraunces', 'fraunces', 'fraunces-latin-opsz-normal', 'normal', '100 900');
font('Fraunces', 'fraunces', 'fraunces-latin-opsz-italic', 'italic', '100 900');
font('Plus Jakarta Sans', 'plus-jakarta-sans', 'plus-jakarta-sans-latin-wght-normal', 'normal', '200 800');
// Arabic for Qur'an Tahfiz, and the two libraries Brain Break needs
font('Amiri Quran', 'amiri-quran', 'amiri-quran-arabic-400-normal', 'normal', '400', '@fontsource');
fs.copyFileSync(mod('three/build/three.min.js'), path.join(out, 'three.min.js'));
fs.copyFileSync(mod('chess.js/chess.js'), path.join(out, 'chess.js'));
fs.copyFileSync(mod('jspdf/dist/jspdf.umd.min.js'), path.join(out, 'jspdf.umd.min.js'));
fs.writeFileSync(path.join(out, 'vendor.css'), css.replace(/\n\s+/g, '').replace(/\n{2,}/g, '\n'));
