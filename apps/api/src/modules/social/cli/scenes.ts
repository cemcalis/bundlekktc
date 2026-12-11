// ada-allow-color-file: sample scenes (dev only).
// Dev/sample only: original vector scenes standing in for publisher photos in sample renders (never used in production paths).
export const SCENES: Record<string, (r: () => number) => string> = {
  harbor: (
    r,
  ) => `<defs><linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#27456B"/><stop offset=".55" stop-color="#E58F5E"/><stop offset="1" stop-color="#F8C26A"/></linearGradient><linearGradient id="se" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3C7E96"/><stop offset="1" stop-color="#0A3446"/></linearGradient></defs>
    <rect width="1200" height="800" fill="url(#sk)"/><circle cx="820" cy="400" r="96" fill="#FFE2A8"/><circle cx="820" cy="400" r="150" fill="#FFE2A8" opacity=".25"/>
    <path d="M0 470L160 400 300 450 470 380 620 440 760 410 900 455 1060 395 1200 450V520H0Z" fill="#35506F" opacity=".85"/>
    <rect y="470" width="1200" height="330" fill="url(#se)"/>${[...Array(14)].map((_, i) => `<rect x="${620 + r() * 400 - 200}" y="${490 + i * 18}" width="${120 - i * 5 + r() * 60}" height="4" rx="2" fill="#FFE2A8" opacity="${0.55 - i * 0.03}"/>`).join("")}
    <path d="M110 640h260l-34 52H150z" fill="#10252E"/><path d="M240 640V470l120 150z" fill="#F7F3EA"/><path d="M228 640V500l-80 120z" fill="#E7DCC4"/>
    <path d="M700 600h200l-24 40H722z" fill="#10252E"/><path d="M800 600V490l82 108z" fill="#F7F3EA"/>
    <rect y="700" width="1200" height="100" fill="#0A2733"/><rect y="700" width="1200" height="10" fill="#C2B697"/>${[140, 480, 820, 1100].map((x) => `<rect x="${x}" y="640" width="8" height="64" fill="#0A2733"/><circle cx="${x + 4}" cy="636" r="12" fill="#F8C26A"/>`).join("")}`,
  orchard: (
    r,
  ) => `<defs><linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9ED0E0"/><stop offset="1" stop-color="#F6EBCB"/></linearGradient></defs><rect width="1200" height="800" fill="url(#sk)"/>
    <circle cx="190" cy="170" r="70" fill="#FFF3C9"/><path d="M0 360C200 300 380 330 560 350S980 300 1200 340V800H0Z" fill="#7F9A55"/><path d="M0 440C260 390 520 430 760 410S1080 400 1200 430V800H0Z" fill="#5F7C3A"/>
    ${[0, 1, 2, 3, 4]
      .map((row) => {
        const y = 470 + row * 70;
        const sc = 0.6 + row * 0.22;
        return [...Array(9 - row)]
          .map((_, i) => {
            const x = (i + 0.5) * (1200 / (9 - row)) + (row % 2) * 30;
            return `<rect x="${x - 5 * sc}" y="${y}" width="${10 * sc}" height="${46 * sc}" fill="#4B3A2A"/><circle cx="${x}" cy="${y - 10 * sc}" r="${50 * sc}" fill="${row % 2 ? "#2F5A2B" : "#386B33"}"/>${[...Array(7)].map(() => `<circle cx="${x + (r() - 0.5) * 78 * sc}" cy="${y - 10 * sc + (r() - 0.5) * 70 * sc}" r="${7 * sc}" fill="#F08A24"/>`).join("")}`;
          })
          .join("");
      })
      .join("")}`,
  stadium: (
    r,
  ) => `<defs><linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0B1B33"/><stop offset="1" stop-color="#274970"/></linearGradient><linearGradient id="gr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3E8A4B"/><stop offset="1" stop-color="#1E5A31"/></linearGradient></defs>
    <rect width="1200" height="800" fill="url(#sk)"/>${[200, 1000].map((x) => `<path d="M${x} 80L${x - 330} 560H${x + 330}Z" fill="#FFF3C9" opacity=".12"/><rect x="${x - 70}" y="60" width="140" height="44" rx="8" fill="#FFF3C9"/>`).join("")}
    <path d="M0 360H1200V470H0Z" fill="#14253F"/>${[...Array(60)].map((_, i) => `<circle cx="${i * 21 + 6}" cy="${380 + r() * 70}" r="5" fill="${["#F2A541", "#9DCAD7", "#E07A5A", "#F7F3EA"][i % 4]}" opacity=".7"/>`).join("")}
    <path d="M0 470H1200V800H0Z" fill="url(#gr)"/>${[...Array(8)].map((_, i) => `<path d="M${i * 150} 470h75l${(i - 3.5) * 40 + 40} 330h-150z" fill="#000" opacity="${i % 2 ? 0.08 : 0}"/>`).join("")}
    <ellipse cx="600" cy="640" rx="140" ry="44" fill="none" stroke="#F7F3EA" stroke-width="5" opacity=".8"/><path d="M600 596V684M100 800L380 520H820L1100 800" stroke="#F7F3EA" stroke-width="5" fill="none" opacity=".8"/><circle cx="700" cy="600" r="16" fill="#F7F3EA"/>`,
  campus: (
    r,
  ) => `<defs><linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7DB9D6"/><stop offset="1" stop-color="#FBE9C3"/></linearGradient></defs><rect width="1200" height="800" fill="url(#sk)"/><circle cx="960" cy="200" r="80" fill="#FFF3C9"/>
    ${[
      [60, 330, 190],
      [270, 260, 230],
      [520, 360, 170],
      [720, 290, 210],
      [950, 340, 190],
    ]
      .map(
        ([x, y, w], i) =>
          `<rect x="${x}" y="${y}" width="${w}" height="${700 - y}" fill="${["#C9B99A", "#B8A583", "#D9CBAE", "#C2B08E", "#CFBF9F"][i]}"/><rect x="${x}" y="${y}" width="${w}" height="16" fill="#8F8062"/>${[...Array(Math.floor((700 - y) / 52))].map((_, j) => [...Array(Math.floor(w / 44))].map((_, k) => `<rect x="${x + 14 + k * 44}" y="${y + 34 + j * 52}" width="24" height="30" fill="${r() > 0.35 ? "#6F9DB4" : "#F8C26A"}"/>`).join("")).join("")}`,
      )
      .join("")}
    <rect y="700" width="1200" height="100" fill="#8A7F66"/><rect x="380" y="560" width="440" height="14" rx="7" fill="#1D5F94"/><rect x="396" y="574" width="12" height="126" fill="#43555D"/><rect x="792" y="574" width="12" height="126" fill="#43555D"/><path d="M380 560L420 520H780L820 560Z" fill="#2E86C1"/><path d="M430 530H770" stroke="#F8C26A" stroke-width="6"/>`,
  festival: (
    r,
  ) => `<defs><linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2A1B4D"/><stop offset=".7" stop-color="#8E2F57"/><stop offset="1" stop-color="#E58F5E"/></linearGradient></defs><rect width="1200" height="800" fill="url(#sk)"/>
    ${[110, 330, 550, 770, 990].map((x) => `<path d="M${x} 800V430a110 110 0 0 1 220 0V800Z" fill="#12082B" opacity=".55"/>`).join("")}
    ${[0, 1, 2]
      .map(
        (k) =>
          `<path d="M0 ${120 + k * 90}Q300 ${220 + k * 90} 600 ${120 + k * 90}T1200 ${120 + k * 90}" stroke="#F7F3EA" stroke-opacity=".5" fill="none" stroke-width="3"/>${[
            ...Array(14),
          ]
            .map((_, i) => {
              const x = 40 + i * 86;
              const y = 120 + k * 90 + Math.sin((x / 1200) * Math.PI * 2 + 0.2) * 52 + 52;
              return `<circle cx="${x}" cy="${y}" r="15" fill="${["#F2A541", "#F7F3EA", "#E07A5A", "#9DCAD7"][(i + k) % 4]}"/><circle cx="${x}" cy="${y}" r="34" fill="#F8C26A" opacity=".13"/>`;
            })
            .join("")}`,
      )
      .join("")}
    <rect y="700" width="1200" height="100" fill="#12082B"/>${[...Array(26)].map((_, i) => `<circle cx="${i * 48 + 20}" cy="${720 + r() * 40}" r="${14 + r() * 8}" fill="#12082B" stroke="#E58F5E" stroke-opacity=".3"/>`).join("")}`,
  market: (
    r,
  ) => `<defs><linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#BCD9E4"/><stop offset="1" stop-color="#F6EBCB"/></linearGradient></defs><rect width="1200" height="800" fill="url(#sk)"/>
    ${[0, 1, 2]
      .map((i) => {
        const x = 40 + i * 390;
        return `<path d="M${x} 300h360l30 90H${x - 30}Z" fill="${["#C95F3C", "#0A5F78", "#738A36"][i]}"/>${[...Array(9)].map((_, j) => `<path d="M${x - 30 + j * 46.7} 390a23.3 23 0 0 0 46.7 0Z" fill="#F7F3EA"/>`).join("")}<rect x="${x + 10}" y="390" width="8" height="300" fill="#4B473D"/><rect x="${x + 342}" y="390" width="8" height="300" fill="#4B473D"/><rect x="${x + 10}" y="580" width="340" height="110" fill="#9C9179"/>${[...Array(22)].map(() => `<circle cx="${x + 28 + r() * 304}" cy="${560 + r() * 22}" r="${15 + r() * 6}" fill="${["#F08A24", "#C4271E", "#738A36", "#F8C26A"][Math.floor(r() * 4)]}"/>`).join("")}`;
      })
      .join("")}
    <rect y="690" width="1200" height="110" fill="#8A7F66"/>`,
};
export const rng = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
