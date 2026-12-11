#!/usr/bin/env node
// Builds docs/design/styleguide.html from styleguide.src.html + @ada/tokens + brand SVGs. Self-contained except fonts/ and samples/ (relative).
// Run: ADA_CARD_DEPS=<dir with node_modules incl. @fontsource/fraunces|manrope, lucide-static, @resvg/resvg-js, qrcode-generator> node docs/design/styleguide-build/build.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { T, ROOT, require } from '../social-card-prototype/src/env.mjs';
import { iconInner, photo, svgUri } from '../social-card-prototype/src/art.mjs';
import { ratio } from '../../../packages/design-tokens/scripts/contrast.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(here, '..');
const kebabRole = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
const kebab = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/([a-zA-Z])(\d)/g, '$1-$2').toLowerCase();

// ---- fonts: copy woff2 (+ woff) from @fontsource, emit @font-face with the same unicode-range split fontsource uses
const RANGE = {
  latin: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
  'latin-ext': 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF',
};
let fontCss = '';
for (const [pkg, id, name, ws] of [['@fontsource/fraunces', 'fraunces', 'Fraunces', [600, 700]], ['@fontsource/manrope', 'manrope', 'Manrope', [400, 600, 700]]])
  for (const w of ws) for (const s of ['latin', 'latin-ext']) {
    const src = path.join(path.dirname(require.resolve(`${pkg}/package.json`)), 'files', `${id}-${s}-${w}-normal.woff2`);
    const dst = `${id}-${s}-${w}.woff2`; fs.copyFileSync(src, path.join(OUT, 'fonts', dst));
    fontCss += `@font-face{font-family:'${name}';font-style:normal;font-display:swap;font-weight:${w};src:url(fonts/${dst}) format('woff2');unicode-range:${RANGE[s]}}\n`;
  }

// ---- generated blocks
const SEM_GROUPS = [['Yüzeyler', ['bg', 'bgSunken', 'surface', 'surfaceRaised', 'border', 'borderStrong']], ['Metin', ['text1', 'text2', 'text3']], ['Marka ve vurgu', ['brand', 'brandHover', 'brandContrast', 'brandSoft', 'brandSoftText', 'accent', 'accentText', 'accentSoft']], ['Durum (kırmızı yalnızca son dakika)', ['breaking', 'onBreaking', 'breakingSoft', 'success', 'successSoft', 'warning', 'warningSoft', 'info', 'infoSoft']], ['Sistem', ['focusRing', 'skeletonBase', 'skeletonHighlight']]];
const palette = SEM_GROUPS.map(([g, ks]) => `<h3 class="sub">${g}</h3><div class="sw-grid">${ks.map((k) => `<div class="sw"><div class="sw-chip" style="background:var(--ada-${kebab(k)})"></div><div class="sw-meta"><b>${k}</b><code class="hx-l">${T.colors.light[k]}</code><code class="hx-d">${T.colors.dark[k]}</code></div></div>`).join('')}</div>`).join('');
const cats = `<div class="sw-grid cats">${T.categoryIds.map((id) => `<div class="sw"><div class="sw-chip cat" style="background:var(--ada-cat-${id});color:var(--ada-cat-${id}-on)">${id}</div><div class="sw-meta"><b>${id}</b><code class="hx-l">${T.categoryColors.light[id].fill} / ${T.categoryColors.light[id].on}</code><code class="hx-d">${T.categoryColors.dark[id].fill} / ${T.categoryColors.dark[id].on}</code></div></div>`).join('')}</div>`;
const pairs = [['text1', 'bg'], ['text2', 'bg'], ['text3', 'bg'], ['text3', 'surface'], ['brand', 'bg'], ['accentText', 'bg'], ['success', 'bg'], ['warning', 'bg'], ['info', 'bg'], ['breaking', 'bg']];
const cr = (th, a, b) => { const r = ratio(T.colors[th][a], T.colors[th][b]); return `<td class="${r >= 4.5 ? 'ok' : 'bad'}">${r.toFixed(2)}</td>`; };
const contrast = `<table class="tbl"><thead><tr><th>Pair</th><th>Light</th><th>Dark</th><th>Need</th></tr></thead><tbody>${pairs.map(([a, b]) => `<tr><td>${a} on ${b}</td>${cr('light', a, b)}${cr('dark', a, b)}<td>4.5</td></tr>`).join('')}<tr><td>brandContrast on brand</td>${(() => { const f = (th) => { const r = ratio(T.colors[th].brandContrast, T.colors[th].brand); return `<td class="${r >= 4.5 ? 'ok' : 'bad'}">${r.toFixed(2)}</td>`; }; return f('light') + f('dark'); })()}<td>4.5</td></tr><tr><td>onBreaking on breaking</td>${(() => { const f = (th) => { const r = ratio(T.colors[th].onBreaking, T.colors[th].breaking); return `<td class="${r >= 4.5 ? 'ok' : 'bad'}">${r.toFixed(2)}</td>`; }; return f('light') + f('dark'); })()}<td>4.5</td></tr></tbody></table><p class="note">Full table (154 pairs, all passing) in docs/DESIGN.md; regenerate with <code>node packages/design-tokens/scripts/contrast.mjs --md</code>.</p>`;
const typeRows = Object.entries(T.type).map(([k, v]) => { const d = v.web; const m = v.mobile; const fam = d.role === 'display' ? 'var(--ada-font-display)' : 'var(--ada-font-sans)'; const samples = { display: 'Adanın nabzı', h1: 'Girne Limanı’nda yenileme çalışmaları yaz sezonuna yetişecek', h2: 'Güzelyurt’ta narenciye hasadı başladı', h3: 'Nöbetçi eczaneler ve hava durumu', cardHero: 'Lefkoşa’daki hafta sonu maçı öncesi iki takım da kadrosunu açıkladı', cardTitle: 'Üniversite öğrencileri güneş enerjili otobüs durağı geliştirdi', cardCompact: 'Sera sebze fiyatlarında hafta başında düşüş görüldü', lead: 'Belediye, rıhtım ve yaya yolu çalışmalarının Mayıs ayında bitmesini hedefliyor.', bodyLg: 'Sezon öncesi trafik düzenlemesi de planlanıyor; çalışmalar gece saatlerinde yürütülecek.', body: 'Haberin özeti: üreticiler ilk sevkiyatın bu hafta yapılacağını belirtti.', bodySm: 'Kaynağa göre açıklama bugün öğleden sonra yapıldı.', label: 'Siteye git · Orijinali oku', labelSm: 'Kıbrıs · 14:32 · 3 kaynak', caption: 'Görsel: Sahil Postası', overline: 'Gündem · Son dakika', number: '₺43,10  £57,40  €50,05', numberLg: '₺5.980' }; return `<div class="ty-row"><div class="ty-meta"><b>${k}</b><span>web ${d.size}/${d.line} · mobile ${m.size}/${m.line}</span><span>${d.role === 'display' ? 'Fraunces' : 'Manrope'} ${d.weight}</span></div><div class="ty-sample ada-t-${kebabRole(k)}" style="font-family:${fam}">${samples[k] ?? k}</div></div>`; }).join('');
const spacing = Object.entries(T.spacing).filter(([k]) => +k !== 0).map(([k, v]) => `<div class="sp"><span>${k}</span><i style="width:${v}px"></i><code>${v}px</code></div>`).join('');
const radii = Object.entries(T.radii).filter(([k]) => k !== 'none').map(([k, v]) => `<div class="rd"><i style="border-radius:${v}px"></i><b>${k}</b><code>${v}</code></div>`).join('');
const shadows = Object.keys(T.shadows.light).map((k) => `<div class="sh" style="box-shadow:var(--ada-shadow-${k})"><b>${k}</b></div>`).join('');
const curves = Object.entries(T.motion.easing).map(([k, [a, b, c, d]]) => `<div class="curve"><svg viewBox="0 0 100 100" width="96" height="96"><rect x="0" y="0" width="100" height="100" rx="8" fill="var(--ada-bg-sunken)"/><path d="M8 92C${8 + a * 84} ${92 - b * 84} ${8 + c * 84} ${92 - d * 84} 92 8" fill="none" stroke="var(--ada-brand)" stroke-width="3" stroke-linecap="round"/></svg><b>${k}</b><code>${[a, b, c, d].join(', ')}</code></div>`).join('');
const fallbacks = T.categoryIds.map((id) => `<div class="fbk" style="background:linear-gradient(135deg,var(--ada-cat-${id}-grad-a),var(--ada-cat-${id}-grad-b))"><svg class="ic" width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${iconInner(T.icons.categories[id])}</svg><span>${id}</span></div>`).join('');
const iconTable = Object.entries(T.icons).filter(([, v]) => typeof Object.values(v)[0] === 'string' && !('whatsapp' in v && v.whatsapp === 'whatsapp')).map(([g, m]) => `<div class="ico-group"><h4>${g}</h4><div class="ico-grid">${Object.entries(m).map(([k, n]) => { try { return `<div class="ico"><svg class="ic" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${iconInner(n)}</svg><span>${k}</span><code>${n}</code></div>`; } catch { return ''; } }).join('')}</div></div>`).join('');

// ---- template expansion
let html = fs.readFileSync(path.join(here, 'styleguide.src.html'), 'utf8');
const gens = { palette, cats, contrast, typeRows, spacing, radii, shadows, curves, fallbacks, iconTable };
html = html.replace(/\{\{GEN:(\w+)\}\}/g, (_, k) => gens[k] ?? `MISSING:${k}`);
html = html.replace(/\{\{in:([A-Za-z0-9]+)\}\}/g, (_, n) => iconInner(n));
html = html.replace(/\{\{i:([A-Za-z0-9]+)(?::(\d+))?\}\}/g, (_, n, s = '18') => `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconInner(n)}</svg>`);
const photoCache = {};
html = html.replace(/\{\{p:(\w+):(\d+):(\d+)\}\}/g, (_, n, w, h) => (photoCache[`${n}${w}${h}`] ??= photo(n, +w, +h, { fx: 0.5, fy: 0.55 })));
const brandSvg = (f) => fs.readFileSync(path.join(ROOT, 'design/brand', f), 'utf8').replace(/<!--[\s\S]*?-->/g, '').replace(/fill="#10252E"/g, 'fill="currentColor"').replace(/<svg /, '<svg class="brandsvg" ');
html = html.replace(/\{\{svg:([\w.-]+)\}\}/g, (_, f) => brandSvg(f).replace(/id="bg"/g, `id="bg-${f.replace(/\W/g, '')}"`).replace(/url\(#bg\)/g, `url(#bg-${f.replace(/\W/g, '')})`));
html = html.replace('{{FONTS_CSS}}', fontCss).replace('{{TOKENS_CSS}}', fs.readFileSync(path.join(ROOT, 'packages/design-tokens/src/tokens.css'), 'utf8'));
fs.writeFileSync(path.join(OUT, 'styleguide.html'), html);
console.log('styleguide.html', Math.round(html.length / 1024), 'KB');
