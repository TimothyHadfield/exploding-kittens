// The picture of each deck on the first screen (js/start.js). Original art, drawn here.
// EkStartArt(id) -> an svg that fills its card. The subject sits in the middle 90 of 200 and above y = 72.
(function (root) {
  'use strict';
  const stops = c => c.map((k, i) => `<stop offset="${(i / (c.length - 1)).toFixed(2)}" stop-color="${k}"/>`).join('');
  const glow = (id, x, y, r, ...c) => `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${x}" cy="${y}" r="${r}">${stops(c)}</radialGradient>`;
  const down = (id, ...c) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops(c)}</linearGradient>`;
  const fill = id => `<path fill="url(#${id})" d="M0 0h200v120H0z"/>`;
  const at = (x, y, s, inner, turn) => `<g transform="translate(${x} ${y}) scale(${s})${turn ? ` rotate(${turn})` : ''}">${inner}</g>`;
  const f = v => +v.toFixed(1);
  // light rays from a point: n wedges, every other one filled
  const rays = (x, y, n, col, o, turn) => { let d = ''; for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832 + (turn || 0), b = a + 3.1416 / n; d += `M${x} ${y}L${f(x + 220 * Math.cos(a))} ${f(y + 220 * Math.sin(a))}L${f(x + 220 * Math.cos(b))} ${f(y + 220 * Math.sin(b))}z`; } return `<path d="${d}" fill="${col}" opacity="${o}"/>`; };
  // a spiky explosion: outer / inner radius, n points, a little uneven
  const burst = (x, y, R, r, n, col, turn) => { let d = ''; for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * 6.2832 + (turn || 0), k = i % 2 ? r : R * (1 + .16 * Math.sin(i * 2.4)); d += (i ? 'L' : 'M') + f(x + k * Math.cos(a)) + ' ' + f(y + k * Math.sin(a)); } return `<path d="${d}z" fill="${col}" stroke="${col}" stroke-width="1.5" stroke-linejoin="round"/>`; };
  // smoke: a heap of round puffs [x, y, r]
  const smoke = (list, dark, light) => `<g fill="${dark}">${list.map(([x, y, r]) => `<circle cx="${x}" cy="${y + 2}" r="${r}"/>`).join('')}</g><g fill="${light}">${list.map(([x, y, r]) => `<circle cx="${f(x - r * .14)}" cy="${f(y - r * .1)}" r="${f(r * .84)}"/>`).join('')}</g>`;

  // a kitten that is a bomb: round, ears, big eyes, a fuse. o = { fur, dark, eye, mood, fuse }; about 60 wide, sitting on y = 0
  function bombcat(o) {
    const dark = o.dark, fur = o.fur, eye = o.eye || '#ffd34d', wide = o.mood !== 'calm';
    return `<ellipse cy="1" rx="25" ry="4" fill="#000" opacity=".3"/>
      ${o.fuse === false ? '' : '<path d="M9-52c3-12 12-16 20-11" fill="none" stroke="#7a5a34" stroke-width="3.200" stroke-linecap="round"/><path d="M9-52c3-12 12-16 20-11" fill="none" stroke="#c39a5f" stroke-width="1.200" stroke-dasharray="1.500 2"/>' + spark(30, -63, 1)}
      <path d="M-24-38l-3-21 17 9zM24-38l3-21-17 9z" fill="${fur}" stroke="${fur}" stroke-width="3" stroke-linejoin="round"/><path d="M-21-43l-2-10 9 5zM21-43l2-10-9 5z" fill="#ff8f8f"/>
      <circle cy="-26" r="27" fill="${dark}"/><circle cx="-1.500" cy="-27.500" r="25" fill="${fur}"/><path d="M-20-39c4-8 12-12 20-12" fill="none" stroke="#fff" stroke-width="3.500" stroke-linecap="round" opacity=".28"/>
      <rect x="1" y="-57" width="14" height="8" rx="2.500" fill="${dark}" transform="rotate(14 8 -53)"/><rect x="2" y="-57" width="12" height="3" rx="1.500" fill="#fff" opacity=".25" transform="rotate(14 8 -53)"/>
      <circle cx="-10" cy="-28" r="${wide ? 8 : 6.5}" fill="${eye}"/><circle cx="10" cy="-28" r="${wide ? 8 : 6.5}" fill="${eye}"/>${wide ? '<circle cx="-9" cy="-28" r="3.200" fill="#15151b"/><circle cx="9" cy="-28" r="3.200" fill="#15151b"/>' : '<ellipse cx="-10" cy="-28" rx="1.900" ry="5.500" fill="#15151b"/><ellipse cx="10" cy="-28" rx="1.900" ry="5.500" fill="#15151b"/>'}<circle cx="-11.500" cy="-30.500" r="1.500" fill="#fff"/><circle cx="7.500" cy="-30.500" r="1.500" fill="#fff"/>
      <path d="M-2.500-19h5L0-16z" fill="#ff8f8f"/>${wide ? '<path d="M-6-13c1-3 11-3 12 0 0 6-12 6-12 0z" fill="#5b1420"/><path d="M-3-10.500c2-1.500 4-1.500 6 0-1 2-5 2-6 0z" fill="#ff8f8f"/>' : '<path d="M0-16c0 4-6 4-7 1M0-16c0 4 6 4 7 1" fill="none" stroke="#ffb9a8" stroke-width="1.600" stroke-linecap="round"/>'}
      <path d="M-15-17l-14-3M-15-14l-14 2M15-17l14-3M15-14l14 2" stroke="#fff" stroke-width="1.100" stroke-linecap="round" opacity=".7"/>
      <ellipse cx="-10" cy="-1" rx="7" ry="4" fill="${fur}"/><ellipse cx="10" cy="-1" rx="7" ry="4" fill="${fur}"/>`;
  }
  const spark = (x, y, s) => at(x, y, s, '<path d="M0-9l2 5 6-4-3 6 7 1-6 3 4 6-6-3-2 7-2-7-6 3 4-6-6-3 7-1-3-6 6 4z" fill="#ffb02e"/><circle r="3" fill="#fff6d0"/>');
  // a party hat on a head: tip up, brim on y = 0
  const hat = (x, y, s, a, b, turn) => at(x, y, s, `<path d="M-9 0L0-24 9 0c-5 3-13 3-18 0z" fill="${a}"/><path d="M-6.500-7l11-5 1.500 4-14 6zM-3.500-15l5-2 1.500 4-8 3z" fill="${b}"/><circle cy="-24" r="3.600" fill="#fff"/>`, turn);

  const SCENE = {
    // the moment it goes off
    original: i => `<defs>${glow(i, 100, 46, 120, '#ffd257', '#f2703a', '#8f1f2a', '#3a0f22')}</defs>${fill(i)}${rays(100, 46, 14, '#fff0b0', .16)}
      ${burst(100, 44, 62, 40, 13, '#b5272c', .1)}${burst(100, 44, 50, 32, 13, '#ef6a2c', .3)}${burst(100, 44, 39, 26, 12, '#ffc53d')}
      ${smoke([[34, 74, 15], [16, 66, 13], [54, 82, 13], [166, 74, 15], [184, 64, 13], [146, 82, 13], [100, 92, 18], [76, 88, 15], [124, 88, 15], [0, 84, 18], [200, 84, 18]], '#4a1a2c', '#6d2b3c')}
      ${at(100, 78, 1.02, bombcat({ fur: '#2a2a33', dark: '#131318' }))}
      <g fill="#ffd257"><path d="M52 26l5-3 1 5zM148 22l6 2-4 4zM40 48l6 1-4 4zM160 46l5-4 1 6zM62 8l4 3-5 2zM138 6l3 5-5-1z"/></g>`,
    // everything falls into the kitten with the hole in its face
    imploding: i => { let arms = ''; for (let k = 0; k < 5; k++) arms += `<g transform="rotate(${k * 72} 100 42)"><path d="M100 42c10-22 42-26 78-8-30-6-50 0-62 14z" fill="#5cc3ff" opacity=".28"/><path d="M100 42c16-14 40-12 66 8-26-10-44-6-56 4z" fill="#a98bff" opacity=".3"/></g>`;
      return `<defs>${glow(i, 100, 42, 125, '#3f7fe0', '#24388f', '#131a4a', '#080a22')}</defs>${fill(i)}<g fill="#fff"><circle cx="24" cy="18" r="1"/><circle cx="46" cy="54" r=".8"/><circle cx="60" cy="10" r="1.100"/><circle cx="142" cy="8" r=".9"/><circle cx="170" cy="28" r="1.200"/><circle cx="186" cy="66" r=".9"/><circle cx="12" cy="70" r="1.100"/><circle cx="154" cy="62" r=".8"/></g>${arms}
      ${at(50, 30, .3, '<rect x="-20" y="-28" width="40" height="56" rx="5" fill="#fbf7ef"/><path d="M-20-10h40v33a5 5 0 0 1-5 5h-30a5 5 0 0 1-5-5z" fill="#f0a03c"/><path d="M4-6L-8 10h7l-4 14L10 6H3z" fill="#3a2410"/>', -34)}${at(152, 24, .3, '<rect x="-20" y="-28" width="40" height="56" rx="5" fill="#fbf7ef"/><path d="M-20-10h40v33a5 5 0 0 1-5 5h-30a5 5 0 0 1-5-5z" fill="#3cc0a8"/><path d="M-10 6a10 10 0 0 1 18-5M10 10a10 10 0 0 1-18 5" fill="none" stroke="#0b3a33" stroke-width="4"/>', 40)}${at(148, 66, .26, '<rect x="-20" y="-28" width="40" height="56" rx="5" fill="#fbf7ef"/><path d="M-20-10h40v33a5 5 0 0 1-5 5h-30a5 5 0 0 1-5-5z" fill="#e45fb0"/>', -20)}
      ${at(100, 77, 1.12, `<ellipse cy="1" rx="25" ry="4" fill="#000" opacity=".35"/><path d="M-24-38l-3-21 17 9zM24-38l3-21-17 9z" fill="#3b5fae" stroke="#3b5fae" stroke-width="3" stroke-linejoin="round"/><path d="M-21-43l-2-10 9 5zM21-43l2-10-9 5z" fill="#8fd6ff"/>
        <circle cy="-26" r="27" fill="#1c2c63"/><circle cx="-1.500" cy="-27.500" r="25" fill="#3b5fae"/><path d="M-20-39c4-8 12-12 20-12" fill="none" stroke="#fff" stroke-width="3.500" stroke-linecap="round" opacity=".35"/>
        <circle cy="-26" r="17" fill="#0b0d2a"/><path d="M0-26m-14 0a14 14 0 1 0 28 0a11 11 0 1 0-22 0a8 8 0 1 0 16 0a5 5 0 1 0-10 0" fill="none" stroke="#7fd6ff" stroke-width="2.600" stroke-linecap="round"/><circle cy="-26" r="3" fill="#fff"/>
        <path d="M-18-13l-13 1M-17-10l-12 5M18-13l13 1M17-10l12 5" stroke="#fff" stroke-width="1.100" stroke-linecap="round" opacity=".7"/><ellipse cx="-10" cy="-1" rx="7" ry="4" fill="#3b5fae"/><ellipse cx="10" cy="-1" rx="7" ry="4" fill="#3b5fae"/>`)}`; },
    // a pink kitten, no fur, running for it with a bomb
    streak: i => `<defs>${down(i, '#5a2f8a', '#e0608f', '#ffb27a')}</defs>${fill(i)}<circle cx="146" cy="26" r="15" fill="#fff0c4"/><circle cx="146" cy="26" r="23" fill="#fff0c4" opacity=".25"/>
      <path d="M0 58V38h16V26h18v14h14V20h20v24h12V32h16v14h18V28h20v12h14V34h20v10h14V30h18v28z" fill="#3a1f5c" opacity=".55"/><g fill="#ffe08a" opacity=".85"><path d="M22 32h3v3h-3zM28 32h3v3h-3zM53 26h3v3h-3zM60 26h3v3h-3zM53 34h3v3h-3zM86 38h3v3h-3zM118 34h3v3h-3zM125 40h3v3h-3zM156 40h3v3h-3zM188 36h3v3h-3z"/></g>
      <path d="M0 58h200v62H0z" fill="#4a2a5e"/><path d="M0 58h200v5H0z" fill="#6d3f7e"/><path d="M8 84h26M62 84h26M116 84h26M170 84h26" stroke="#ffd98a" stroke-width="3.500" stroke-linecap="round" opacity=".7"/>
      <path d="M8 36h40M2 47h44M14 58h32M26 26h26" stroke="#fff" stroke-width="2.400" stroke-linecap="round" opacity=".6"/>
      ${at(87, 74, 1,`<ellipse cx="4" cy="3" rx="38" ry="4" fill="#000" opacity=".3"/>
        <path d="M-26-24c-16-2-18-18-8-24" fill="none" stroke="#f3a9bb" stroke-width="5" stroke-linecap="round"/>
        <path d="M-20-14l-14 11M-12-10l-4 13M18-12l16 9M12-10l-1 13" stroke="#e58aa2" stroke-width="7.500" stroke-linecap="round"/>
        <ellipse cx="-1" cy="-21" rx="27" ry="13.500" fill="#e58aa2"/><ellipse cx="-2" cy="-23" rx="26" ry="12.500" fill="#f7b8c8"/><path d="M-15-28c1 4 1 7 0 10M-7-30c1 5 1 9 0 12" stroke="#e58aa2" stroke-width="1.800" fill="none" stroke-linecap="round"/>
        <path d="M14-46l0-18 14 10zM36-48l8-15 4 18z" fill="#f7b8c8" stroke="#f7b8c8" stroke-width="2.500" stroke-linejoin="round"/><path d="M17-50l0-8 7 5zM39-51l4-7 2 9z" fill="#d9607f"/>
        <circle cx="30" cy="-38" r="17" fill="#e58aa2"/><circle cx="29" cy="-39" r="16" fill="#f7b8c8"/>
        <circle cx="25" cy="-41" r="5.500" fill="#fff"/><circle cx="38" cy="-41" r="5" fill="#fff"/><circle cx="27" cy="-41" r="2.300" fill="#15151b"/><circle cx="39.500" cy="-41" r="2.300" fill="#15151b"/><path d="M30-34h4l-2 2.500z" fill="#d9607f"/><path d="M25-31c4 5 11 5 14-1" fill="none" stroke="#9c3551" stroke-width="1.800" stroke-linecap="round"/>
        <g transform="translate(-2 -39)"><circle r="9.500" fill="#1b1b22"/><circle cx="-3" cy="-3" r="3" fill="#fff" opacity=".3"/><path d="M3-9c1-5 5-7 9-5" fill="none" stroke="#c39a5f" stroke-width="2" stroke-linecap="round"/>${spark(13, -15, .55)}</g>`)}`,
    // everybody came
    party: i => { const cols = ['#ffd34d', '#ff6f91', '#5fd3c4', '#8fb4ff', '#fff'], bits = [[14, 12], [30, 30], [48, 8], [62, 22], [84, 6], [110, 12], [132, 6], [150, 22], [168, 10], [186, 28], [20, 50], [178, 48], [40, 44], [160, 42], [96, 20], [72, 38], [128, 36], [6, 32], [194, 12]];
      return `<defs>${glow(i, 100, 30, 130, '#9a5be0', '#5a2c9c', '#2c1660')}</defs>${fill(i)}${rays(100, 78, 12, '#fff', .07, .13)}
      <path d="M0 6c30 16 70 18 100 6 30 12 70 10 100-6" fill="none" stroke="#fff" stroke-width="1.200" opacity=".7"/>${[[16, 12], [40, 18.5], [66, 19], [90, 15], [110, 15], [134, 19], [160, 18.5], [184, 12]].map(([x, y], k) => `<path d="M${x - 6} ${y - 1}h12l-6 12z" fill="${cols[k % 4]}"/>`).join('')}
      ${bits.map(([x, y], k) => `<rect x="${x}" y="${y + 16}" width="4" height="2.400" rx=".6" fill="${cols[k % 5]}" transform="rotate(${(k * 47) % 180} ${x} ${y + 16})"/>`).join('')}
      <path d="M0 78h200v42H0z" fill="#24104e"/>
      ${at(50, 79, .7, bombcat({ fur: '#e58a3c', dark: '#a8551a', mood: 'calm', fuse: false }))}${hat(47, 43, .8, '#5fd3c4', '#fff', -12)}
      ${at(150, 79, .7, bombcat({ fur: '#b9b2c9', dark: '#7f7794', mood: 'calm', eye: '#9be38a', fuse: false }))}${hat(153, 43, .8, '#ffd34d', '#ff6f91', 12)}
      ${at(20, 86, .6, bombcat({ fur: '#6d4a36', dark: '#432a1c', eye: '#8fd0ff', fuse: false }))}${hat(18, 56, .7, '#ff6f91', '#fff', -10)}${at(180, 86, .6, bombcat({ fur: '#f1e3cf', dark: '#bda98b', eye: '#6fb4f0', fuse: false }))}${hat(182, 56, .7, '#8fb4ff', '#fff', 10)}
      ${at(100, 84, .98, bombcat({ fur: '#2a2a33', dark: '#131318' }))}${hat(93, 33, 1, '#ff6f91', '#ffd34d', -8)}`; },
  };
  root.EkStartArt = id => root.START.svg((SCENE[id] || SCENE.original)('ek-' + id));
})(window);
