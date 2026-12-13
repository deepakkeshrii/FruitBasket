// Generates the bundled product illustrations in public/images/products.
// Each product gets a main image (<key>.svg) and a close-up (<key>-detail.svg).
// Real photos can replace these at any time via the admin image upload.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const outDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'images', 'products');
fs.mkdirSync(outDir, { recursive: true });

const leaf = (x, y, r = 0, s = 1, c = '#3B8A4E') =>
  `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})"><path d="M0 0 C 18 -26 58 -30 78 -12 C 58 6 22 10 0 0 Z" fill="${c}"/><path d="M4 -1 C 26 -10 50 -14 72 -12" stroke="#2A6B3B" stroke-width="2.5" fill="none" stroke-linecap="round"/></g>`;

const shine = (x, y, rx, ry, r = -30) =>
  `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="#fff" opacity=".35" transform="rotate(${r} ${x} ${y})"/>`;

function apple(cx, cy, s, body, dark) {
  return `<g transform="translate(${cx} ${cy}) scale(${s})">
    <path d="M0 -70 C -40 -105 -120 -85 -120 -5 C -120 75 -60 125 -25 112 C -10 107 10 107 25 112 C 60 125 120 75 120 -5 C 120 -85 40 -105 0 -70 Z" fill="${body}"/>
    <path d="M0 -70 C 40 -105 120 -85 120 -5 C 120 75 60 125 25 112 C 50 90 85 40 80 -10 C 76 -55 40 -80 0 -70 Z" fill="${dark}" opacity=".55"/>
    <path d="M-2 -68 C -4 -90 0 -108 12 -122" stroke="#5B3A1E" stroke-width="9" fill="none" stroke-linecap="round"/>
    ${leaf(10, -104, -20, 0.7)}
    ${shine(-62, -30, 16, 34)}
  </g>`;
}

function citrus(cx, cy, s, body, dark, dots) {
  let d = '';
  for (let i = 0; i < 40; i++) {
    const a = (i * 137.5 * Math.PI) / 180;
    const r = 18 + ((i * 53) % 85);
    d += `<circle cx="${(Math.cos(a) * r).toFixed(1)}" cy="${(Math.sin(a) * r).toFixed(1)}" r="2.4" fill="${dots}" opacity=".45"/>`;
  }
  return `<g transform="translate(${cx} ${cy}) scale(${s})">
    <circle r="110" fill="${body}"/><path d="M110 0 A110 110 0 0 1 -60 92 A120 120 0 0 0 90 -60 Z" fill="${dark}" opacity=".45"/>
    ${d}<circle cx="0" cy="-104" r="7" fill="#5E7D2F"/>${leaf(4, -106, -30, 0.65)}${shine(-50, -45, 18, 36)}
  </g>`;
}

function citrusHalf(cx, cy, s, rind, flesh) {
  let seg = '';
  for (let i = 0; i < 10; i++) {
    const a = (i * 36 * Math.PI) / 180;
    const b = ((i * 36 + 30) * Math.PI) / 180;
    seg += `<path d="M0 0 L ${(Math.cos(a) * 92).toFixed(1)} ${(Math.sin(a) * 92).toFixed(1)} A92 92 0 0 1 ${(Math.cos(b) * 92).toFixed(1)} ${(Math.sin(b) * 92).toFixed(1)} Z" fill="${flesh}"/>`;
  }
  return `<g transform="translate(${cx} ${cy}) scale(${s})"><circle r="116" fill="${rind}"/><circle r="102" fill="#FFF6DD"/>${seg}<circle r="10" fill="#FFF6DD"/></g>`;
}

function watermelonSlice(cx, cy, s) {
  let seeds = '';
  [[-60, -40], [-20, -55], [25, -50], [65, -38], [-35, -15], [10, -20], [45, -12]].forEach(([x, y]) => {
    seeds += `<ellipse cx="${x}" cy="${y}" rx="5" ry="9" fill="#2B1B17"/>`;
  });
  return `<g transform="translate(${cx} ${cy}) scale(${s})">
    <path d="M-140 -80 A140 140 0 0 0 140 -80 Z" transform="rotate(180) translate(0 160)" fill="#2F7D3B"/>
    <path d="M-140 0 A140 140 0 0 0 140 0 Z" fill="#2F7D3B"/><path d="M-128 0 A128 128 0 0 0 128 0 Z" fill="#E9F3D1"/>
    <path d="M-118 0 A118 118 0 0 0 118 0 Z" fill="#E6453F"/>
    <g transform="translate(0 40)">${seeds}</g>
  </g>`;
}

function watermelonWhole(cx, cy, s) {
  let stripes = '';
  for (let i = -3; i <= 3; i++) stripes += `<path d="M${i * 34} -112 C ${i * 46} -40 ${i * 46} 40 ${i * 34} 112" stroke="#1E5A29" stroke-width="16" fill="none" stroke-linecap="round"/>`;
  return `<g transform="translate(${cx} ${cy}) scale(${s})"><ellipse rx="150" ry="118" fill="#3E8E45"/>${stripes}${shine(-70, -50, 20, 40, -50)}</g>`;
}

function melon(cx, cy, s) {
  let net = '';
  for (let i = -4; i <= 4; i++) net += `<path d="M${i * 26} -105 C ${i * 34} -30 ${i * 34} 30 ${i * 26} 105" stroke="#C9B26B" stroke-width="3" fill="none"/>`;
  for (let j = -3; j <= 3; j++) net += `<path d="M-120 ${j * 28} C -40 ${j * 34} 40 ${j * 34} 120 ${j * 28}" stroke="#C9B26B" stroke-width="2.5" fill="none" opacity=".8"/>`;
  return `<g transform="translate(${cx} ${cy}) scale(${s})"><clipPath id="mc"><ellipse rx="125" ry="108"/></clipPath><ellipse rx="125" ry="108" fill="#E8D28F"/><g clip-path="url(#mc)">${net}</g><circle cy="-108" r="8" fill="#7A6A2C"/></g>`;
}

function melonHalf(cx, cy, s) {
  return `<g transform="translate(${cx} ${cy}) scale(${s})"><path d="M-130 0 A130 130 0 0 0 130 0 Z" fill="#D8C27F"/><path d="M-116 0 A116 116 0 0 0 116 0 Z" fill="#F7A65A"/><ellipse cy="16" rx="58" ry="26" fill="#E98A3E"/><g fill="#F7E3B5">${[-40, -20, 0, 20, 40].map((x) => `<ellipse cx="${x}" cy="16" rx="5" ry="9"/>`).join('')}</g></g>`;
}

function bananas(cx, cy, s, body = '#F4CE3A', dark = '#D9A619', small = false) {
  const one = (r, dx) => `<g transform="rotate(${r}) translate(${dx} 0)"><path d="M-10 -120 C 60 -100 90 0 40 90 C 30 108 10 110 6 96 C 40 10 20 -70 -24 -104 Z" fill="${body}"/><path d="M6 96 C 40 10 20 -70 -24 -104 L -10 -120 C 20 -96 34 -40 28 20 C 26 50 18 76 6 96 Z" fill="${dark}" opacity=".6"/><rect x="-22" y="-130" width="16" height="22" rx="4" fill="#6B5A22" transform="rotate(20 -14 -120)"/></g>`;
  const k = small ? 0.8 : 1;
  return `<g transform="translate(${cx} ${cy}) scale(${s * k})">${one(-28, -40)}${one(-10, -10)}${one(8, 20)}${one(26, 50)}</g>`;
}

function grapes(cx, cy, s, body, dark) {
  const pos = [[-60, -60], [-20, -66], [20, -66], [60, -60], [-40, -24], [0, -26], [40, -24], [-56, 10], [-18, 14], [22, 14], [58, 8], [-36, 50], [2, 52], [40, 48], [-16, 88], [22, 86], [2, 120]];
  return `<g transform="translate(${cx} ${cy}) scale(${s})"><path d="M0 -84 C 4 -110 18 -130 40 -140" stroke="#6E4B26" stroke-width="7" fill="none" stroke-linecap="round"/>${leaf(26, -128, -10, 0.85)}
    ${pos.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="26" fill="${body}"/><circle cx="${x + 8}" cy="${y + 6}" r="20" fill="${dark}" opacity=".35"/><circle cx="${x - 9}" cy="${y - 9}" r="6" fill="#fff" opacity=".45"/>`).join('')}</g>`;
}

function mango(cx, cy, s, body, blush) {
  return `<g transform="translate(${cx} ${cy}) scale(${s})"><path d="M-20 -110 C 80 -120 130 -20 110 50 C 90 120 -10 135 -70 95 C -130 55 -120 -60 -20 -110 Z" fill="${body}"/>
    <path d="M-20 -110 C -120 -60 -130 55 -70 95 C -110 40 -100 -50 -20 -110 Z" fill="${blush}" opacity=".7"/>
    <path d="M-20 -110 C -16 -122 -8 -130 4 -134" stroke="#5B3A1E" stroke-width="7" fill="none" stroke-linecap="round"/>${leaf(0, -130, -40, 0.8)}${shine(40, -40, 14, 34, 30)}</g>`;
}

function pomegranate(cx, cy, s) {
  return `<g transform="translate(${cx} ${cy}) scale(${s})"><circle r="115" fill="#B8262E"/><path d="M115 0 A115 115 0 0 1 -70 90 A125 125 0 0 0 95 -60 Z" fill="#7E1620" opacity=".5"/>
    <path d="M-30 -108 L -24 -140 L -8 -122 L 0 -146 L 10 -122 L 26 -140 L 30 -108 Z" fill="#A32029"/>${shine(-50, -40, 16, 34)}</g>`;
}

function pomegranateHalf(cx, cy, s) {
  let arils = '';
  for (let i = 0; i < 60; i++) {
    const a = (i * 137.5 * Math.PI) / 180;
    const r = 8 + ((i * 29) % 82);
    arils += `<ellipse cx="${(Math.cos(a) * r).toFixed(1)}" cy="${(Math.sin(a) * r).toFixed(1)}" rx="9" ry="11" fill="${i % 3 ? '#D7263D' : '#F05A6E'}"/>`;
  }
  return `<g transform="translate(${cx} ${cy}) scale(${s})"><circle r="118" fill="#9E1F2A"/><circle r="104" fill="#F5D6C6"/>${arils}</g>`;
}

function papaya(cx, cy, s, half) {
  if (half) {
    let seeds = '';
    for (let i = 0; i < 26; i++) seeds += `<circle cx="${(Math.sin(i) * 20).toFixed(1)}" cy="${-50 + i * 4.5}" r="7" fill="#2A1A14"/>`;
    return `<g transform="translate(${cx} ${cy}) scale(${s})"><ellipse rx="95" ry="140" fill="#7DA43A"/><ellipse rx="82" ry="127" fill="#F58A3A"/><ellipse rx="34" ry="78" fill="#E06A28"/>${seeds}</g>`;
  }
  return `<g transform="translate(${cx} ${cy}) scale(${s})"><ellipse rx="95" ry="140" fill="#9DBE3E"/><path d="M95 0 A95 140 0 0 1 -40 126 A100 150 0 0 0 80 -60 Z" fill="#F2A23C" opacity=".8"/><circle cy="-138" r="8" fill="#5B6B22"/>${shine(-40, -50, 16, 44, -10)}</g>`;
}

function pineapple(cx, cy, s) {
  let scales = '';
  for (let r = 0; r < 6; r++) for (let c = 0; c < 5; c++) {
    const x = -64 + c * 32 + (r % 2 ? 16 : 0);
    const y = -50 + r * 30;
    scales += `<path d="M${x} ${y - 12} L ${x + 14} ${y} L ${x} ${y + 12} L ${x - 14} ${y} Z" fill="none" stroke="#B8862A" stroke-width="3"/>`;
  }
  const crown = [-40, -20, 0, 20, 40].map((x, i) => `<path d="M${x / 2} -90 C ${x} -140 ${x * 1.4} -170 ${x * 1.2} ${-190 + Math.abs(x)}" stroke="#3F8A3F" stroke-width="${14 - Math.abs(i - 2) * 2}" fill="none" stroke-linecap="round"/>`).join('');
  return `<g transform="translate(${cx} ${cy + 30}) scale(${s})">${crown}<clipPath id="pc"><ellipse rx="85" ry="110"/></clipPath><ellipse rx="85" ry="110" fill="#E9B84A"/><g clip-path="url(#pc)">${scales}</g></g>`;
}

function guava(cx, cy, s) {
  return `<g transform="translate(${cx} ${cy}) scale(${s})"><path d="M0 -105 C 70 -110 115 -40 110 25 C 105 95 50 120 0 120 C -50 120 -105 95 -110 25 C -115 -40 -70 -110 0 -105 Z" fill="#A9C94B"/><path d="M110 25 C 105 95 50 120 0 120 C 60 90 90 50 80 -20 Z" fill="#7FA032" opacity=".6"/><circle cy="-102" r="8" fill="#5D6E2A"/>${leaf(4, -104, -35, 0.7)}${shine(-50, -30, 14, 34)}</g>`;
}

function guavaHalf(cx, cy, s) {
  let seeds = '';
  for (let i = 0; i < 30; i++) {
    const a = (i * 137.5 * Math.PI) / 180;
    const r = 20 + ((i * 17) % 38);
    seeds += `<circle cx="${(Math.cos(a) * r).toFixed(1)}" cy="${(Math.sin(a) * r).toFixed(1)}" r="4" fill="#E2C98F"/>`;
  }
  return `<g transform="translate(${cx} ${cy}) scale(${s})"><circle r="112" fill="#A9C94B"/><circle r="100" fill="#FBF3E2"/><circle r="62" fill="#F6E4C4"/>${seeds}</g>`;
}

function kiwi(cx, cy, s, half) {
  if (!half) return `<g transform="translate(${cx} ${cy}) scale(${s})"><ellipse rx="120" ry="100" fill="#8A6239"/><ellipse rx="120" ry="100" fill="url(#fuzz)" opacity=".4"/>${shine(-50, -40, 14, 30, -50)}</g>`;
  let seeds = '';
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    seeds += `<ellipse cx="${(Math.cos(a) * 44).toFixed(1)}" cy="${(Math.sin(a) * 44).toFixed(1)}" rx="3" ry="7" fill="#1E1A14" transform="rotate(${(a * 180) / Math.PI + 90} ${(Math.cos(a) * 44).toFixed(1)} ${(Math.sin(a) * 44).toFixed(1)})"/>`;
  }
  return `<g transform="translate(${cx} ${cy}) scale(${s})"><circle r="115" fill="#8A6239"/><circle r="104" fill="#8CC63F"/><circle r="70" fill="#A8D65C" opacity=".7"/><circle r="30" fill="#F1F5D8"/>${seeds}</g>`;
}

function dragonfruit(cx, cy, s, half) {
  if (half) {
    let seeds = '';
    for (let i = 0; i < 70; i++) {
      const a = (i * 137.5 * Math.PI) / 180;
      const r = 6 + ((i * 31) % 86);
      seeds += `<circle cx="${(Math.cos(a) * r * 0.8).toFixed(1)}" cy="${(Math.sin(a) * r).toFixed(1)}" r="2.6" fill="#1D0E14"/>`;
    }
    return `<g transform="translate(${cx} ${cy}) scale(${s})"><ellipse rx="96" ry="120" fill="#E0457B"/><ellipse rx="84" ry="108" fill="#B3123E"/>${seeds}</g>`;
  }
  const scales = [[-60, -60, -40], [60, -60, 40], [-80, 10, -60], [80, 10, 60], [-50, 70, -30], [50, 70, 30], [0, -95, 0]]
    .map(([x, y, r]) => `<path d="M${x} ${y} C ${x - 10} ${y - 30} ${x + 10} ${y - 50} ${x + 30} ${y - 60} C ${x + 20} ${y - 30} ${x + 20} ${y - 10} ${x} ${y} Z" fill="#7DB342" transform="rotate(${r} ${x} ${y})"/>`)
    .join('');
  return `<g transform="translate(${cx} ${cy}) scale(${s})"><ellipse rx="96" ry="120" fill="#E0457B"/>${scales}${shine(-40, -30, 12, 30)}</g>`;
}

function box(cx, cy, s, label, inner) {
  return `<g transform="translate(${cx} ${cy}) scale(${s})">${inner}
    <path d="M-170 0 L 170 0 L 150 140 L -150 140 Z" fill="#C89B62"/><path d="M-170 0 L 170 0 L 165 30 L -165 30 Z" fill="#B3854D"/>
    <rect x="-80" y="58" width="160" height="50" rx="10" fill="#FAF6EC"/><text x="0" y="91" text-anchor="middle" font-family="Arial, sans-serif" font-weight="700" font-size="24" fill="#1F5D3A">${label}</text></g>`;
}

const bg = (tint, accent) =>
  `<rect width="600" height="600" fill="${tint}"/><circle cx="300" cy="320" r="230" fill="${accent}" opacity=".55"/><ellipse cx="300" cy="510" rx="190" ry="22" fill="#1B2A21" opacity=".08"/>`;

const svg = (body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" role="img"><defs><pattern id="fuzz" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#3E2A16"/></pattern></defs>${body}</svg>`;

const RED = ['#D63B33', '#8E1F1D'];
const GOLD = ['#F2C94C', '#C99A1E'];
const GALA = ['#E0563C', '#A12A22'];
const GREEN = ['#8BC34A', '#4E8A2A'];

const images = {
  'apple-red': [bg('#FBEFEA', '#F6D5CC') + apple(300, 310, 1.45, ...RED), bg('#FAF6EC', '#E7F0E5') + apple(200, 330, 0.9, ...RED) + apple(400, 330, 0.9, ...RED) + apple(300, 240, 0.9, ...RED)],
  'apple-golden': [bg('#FCF5E1', '#F4E2AE') + apple(300, 310, 1.45, ...GOLD), bg('#FAF6EC', '#E7F0E5') + apple(210, 330, 0.95, ...GOLD) + apple(390, 330, 0.95, ...GOLD)],
  'apple-gala': [bg('#FBEFE8', '#F5D3C4') + apple(300, 310, 1.45, ...GALA), bg('#FAF6EC', '#E7F0E5') + apple(220, 320, 0.95, ...GALA) + apple(390, 340, 0.85, ...GALA)],
  'apple-green': [bg('#EFF6E6', '#D6EAC3') + apple(300, 310, 1.45, ...GREEN), bg('#FAF6EC', '#E7F0E5') + apple(210, 320, 0.9, ...GREEN) + apple(390, 330, 0.9, ...GREEN)],
  'apple-box': [bg('#FAF6EC', '#E7F0E5') + box(300, 330, 1.1, '10 kg', apple(-90, -40, 0.55, ...RED) + apple(0, -55, 0.55, ...RED) + apple(90, -40, 0.55, ...RED)), bg('#FBEFEA', '#F6D5CC') + apple(300, 310, 1.45, ...RED)],
  'apple-gift': [bg('#FAF6EC', '#E7F0E5') + box(300, 330, 1.1, 'Gift box', apple(-90, -40, 0.55, ...RED) + apple(0, -55, 0.55, ...GOLD) + apple(90, -40, 0.55, ...GREEN)), bg('#FAF6EC', '#E7F0E5') + apple(200, 330, 0.85, ...RED) + apple(300, 250, 0.85, ...GOLD) + apple(400, 330, 0.85, ...GREEN)],
  orange: [bg('#FDF1E2', '#FAD8AE') + citrus(300, 310, 1.55, '#F7931E', '#D9700B', '#C25E05'), bg('#FAF6EC', '#E7F0E5') + citrusHalf(300, 310, 1.5, '#F7931E', '#F9A949')],
  kinnow: [bg('#FDF1E2', '#FAD8AE') + citrus(300, 310, 1.5, '#F28A1A', '#CF6A0A', '#B95A06'), bg('#FAF6EC', '#E7F0E5') + citrusHalf(300, 310, 1.5, '#F28A1A', '#F7A23C')],
  mosambi: [bg('#F2F6DF', '#E1EBB8') + citrus(300, 310, 1.5, '#C5D64A', '#97A832', '#7E8D23'), bg('#FAF6EC', '#E7F0E5') + citrusHalf(300, 310, 1.5, '#B9CC3E', '#F4E79A')],
  watermelon: [bg('#EDF5E7', '#D3E8C8') + watermelonWhole(300, 320, 1.3), bg('#FBEFEA', '#F6D5CC') + watermelonSlice(300, 280, 1.6)],
  muskmelon: [bg('#FCF4E3', '#F3E1B7') + melon(300, 310, 1.45), bg('#FAF6EC', '#E7F0E5') + melonHalf(300, 280, 1.6)],
  banana: [bg('#FCF6DC', '#F5E7A6') + bananas(300, 320, 1.4), bg('#FAF6EC', '#E7F0E5') + bananas(300, 320, 1.1)],
  'banana-yelakki': [bg('#FCF6DC', '#F5E7A6') + bananas(300, 320, 1.4, '#F2D04F', '#CDA62A', true), bg('#FAF6EC', '#E7F0E5') + bananas(300, 320, 1.2, '#F2D04F', '#CDA62A', true)],
  'grapes-green': [bg('#F1F7E4', '#DCEBBF') + grapes(300, 300, 1.35, '#A8CF5A', '#6E9A2E'), bg('#FAF6EC', '#E7F0E5') + grapes(300, 300, 1.1, '#B6D76B', '#7FA83A')],
  'grapes-black': [bg('#F2EDF4', '#DDCFE3') + grapes(300, 300, 1.35, '#4B2A5C', '#26132F'), bg('#FAF6EC', '#E7F0E5') + grapes(300, 300, 1.1, '#5A3470', '#2E1739')],
  'mango-alphonso': [bg('#FDF3DE', '#F8DFA5') + mango(300, 320, 1.4, '#F6B126', '#E8752A'), bg('#FAF6EC', '#E7F0E5') + mango(220, 330, 0.9, '#F6B126', '#E8752A') + mango(390, 320, 0.9, '#F6B126', '#E8752A')],
  'mango-kesar': [bg('#FDF3DE', '#F8DFA5') + mango(300, 320, 1.4, '#E9C03A', '#8FB03C'), bg('#FAF6EC', '#E7F0E5') + mango(220, 330, 0.9, '#E9C03A', '#8FB03C') + mango(390, 320, 0.9, '#E9C03A', '#8FB03C')],
  pomegranate: [bg('#FBECEC', '#F3CACC') + pomegranate(300, 320, 1.4), bg('#FAF6EC', '#E7F0E5') + pomegranateHalf(300, 310, 1.5)],
  papaya: [bg('#F5F5E1', '#E6EAB9') + papaya(300, 310, 1.35, false), bg('#FDF1E2', '#FAD8AE') + papaya(300, 310, 1.35, true)],
  pineapple: [bg('#FCF5E1', '#F4E2AE') + pineapple(300, 330, 1.2), bg('#FAF6EC', '#E7F0E5') + pineapple(300, 330, 1.05)],
  guava: [bg('#F1F7E4', '#DCEBBF') + guava(300, 320, 1.4), bg('#FAF6EC', '#E7F0E5') + guavaHalf(300, 310, 1.5)],
  kiwi: [bg('#F1F7E4', '#DCEBBF') + kiwi(220, 330, 0.95, false) + kiwi(390, 300, 0.95, true), bg('#FAF6EC', '#E7F0E5') + kiwi(300, 310, 1.5, true)],
  dragonfruit: [bg('#FBEAF0', '#F3C6D6') + dragonfruit(300, 320, 1.4, false), bg('#FAF6EC', '#E7F0E5') + dragonfruit(300, 310, 1.4, true)],
};

let n = 0;
for (const [key, [main, detail]] of Object.entries(images)) {
  fs.writeFileSync(path.join(outDir, `${key}.svg`), svg(main));
  fs.writeFileSync(path.join(outDir, `${key}-detail.svg`), svg(detail));
  n += 2;
}
console.log(`Wrote ${n} images to ${outDir}`);
