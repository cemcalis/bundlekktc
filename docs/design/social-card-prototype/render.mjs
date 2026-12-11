#!/usr/bin/env node
// Renders all sample cards. Usage: node render.mjs [outDir] [filterSubstring]
import fs from 'node:fs';
import path from 'node:path';
import { require, satori, satoriFonts, ROOT } from './src/env.mjs';
import * as TPL from './src/templates.mjs';
import { stories, digest, services } from './src/sample-data.mjs';
const { Resvg } = require('@resvg/resvg-js');

export async function renderCard(tree, w, h) {
  const svg = await satori(tree, { width: w, height: h, fonts: satoriFonts });
  return new Resvg(svg, { fitTo: { mode: 'width', value: w }, font: { loadSystemFonts: false } }).render().asPng();
}

const out = path.resolve(process.argv[2] || path.join(ROOT, 'docs/design/samples'));
const only = process.argv[3];
fs.mkdirSync(out, { recursive: true });
const jobs = [];
const add = (name, fmt, fn) => jobs.push({ name, fmt, fn });
const { theme } = TPL;
const L = theme('light'); const D = theme('dark');

for (const [fmt, fn] of [['story', TPL.story], ['portrait', TPL.portrait], ['square', TPL.square], ['og', TPL.og]]) {
  add(`card-${fmt}-standard-dark`, fmt, () => fn(stories.harbor, D));
  add(`card-${fmt}-standard-light`, fmt, () => fn(stories.stadium, L));
}
add('card-portrait-noimage-fallback-dark', 'portrait', () => TPL.portrait(stories.noimage, D));
for (const fmt of ['story', 'portrait', 'square', 'og']) add(`card-${fmt}-breaking-dark`, fmt, () => TPL.breaking(stories.breaking, D, fmt));
add('card-portrait-breaking-light', 'portrait', () => TPL.breaking(stories.breakingPower, L, 'portrait'));

add('card-portrait-category-spor-light', 'portrait', () => TPL.categoryColored(stories.stadium, L));
add('card-portrait-category-ekonomi-dark', 'portrait', () => TPL.categoryColored(stories.market, D));
add('card-portrait-category-yasam-light', 'portrait', () => TPL.categoryColored(stories.orchard, L));
add('card-portrait-category-magazin-dark', 'portrait', () => TPL.categoryColored(stories.festival, D));
for (const [th, tn] of [[D, 'dark'], [L, 'light']]) {
  add(`digest-${tn}-0-cover`, 'portrait', () => TPL.digestCover(digest, th));
  digest.items.forEach((it, i) => { if (tn === 'dark' || i === 0) add(`digest-${tn}-${i + 1}-slide`, 'portrait', () => TPL.digestSlide(it, th, i, digest.items.length)); });
  add(`digest-${tn}-6-cta`, 'portrait', () => TPL.digestCta(digest, th));
}
add('card-story-services-dark', 'story', () => TPL.servicesCard(services, D, 'story'));
add('card-story-services-light', 'story', () => TPL.servicesCard(services, L, 'story'));
add('card-portrait-services-light', 'portrait', () => TPL.servicesCard(services, L, 'portrait'));
add('card-portrait-services-dark', 'portrait', () => TPL.servicesCard(services, D, 'portrait'));

let n = 0;
for (const j of jobs) {
  if (only && !j.name.includes(only)) continue;
  const f = TPL.FORMATS[j.fmt]; const png = await renderCard(j.fn(), f.w, f.h);
  fs.writeFileSync(path.join(out, `${j.name}.png`), png); n++;
}
console.log(`${n} cards -> ${out}`);
