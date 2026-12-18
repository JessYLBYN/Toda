// Static study, isolated from the cast-07 exports and both motion packs.
// Run with the same sharp dependency as tools/build_gummy_cast.cjs.
const sharp = require('sharp');
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const out = path.resolve(__dirname, '../assets/notch/gummy-captains/drafts/cast-08-bear');

const poses = {
  a: {
    title: '举手迎战', pigment: ['#ffb781', '#ff4161', '#c20d60'],
    outline: `M26 39 C15 33 16 18 23 12 C32 3 44 7 50 16
      Q51 18 54 17 C59 16 65 16 69 17 Q71 17.5 72.5 15
      C80 3 92 5.5 99 12 C106 19 104.5 33 95 38
      Q94 39 95 41 Q98 51 90.5 59 C96 57 99 50 105 53 C112 57 110 65 103 69
      C98 74 91 76 88.5 79 Q86 81 87.5 87 Q89 92 88 96
      C98 106 85 116 73 117 C57 118 65 104 57 104
      C50 104 58 117 40 116 C26 116 24 109 30 99
      Q27 93 29 88 C19 91 15 82 21 75 Q24 70 33 65
      C24 58 21 51 25.5 41 Q26.3 39.7 26 39Z`,
    ink: small => `<g id="eyes" fill="#fff6e8">
      <g id="left-eye">
        <path d="M39.5 37 Q39.9 36.2 41.5 36.6 L55 40 Q56 40.3 55.8 41.5 C54.5 53.8 36.5 51.5 39.5 37Z"/>
        <ellipse id="left-pupil" cx="48.4" cy="43.8" rx="${small ? 4.45 : 3.75}" ry="${small ? 4.65 : 4.05}" fill="#351832"/>
      </g>
      <g id="right-eye">
        <path d="M66 40.1 L79.6 35.9 Q81 35.5 81.2 36.7 C83.8 51.7 66 53 65.3 41.6 Q65 40.5 66 40.1Z"/>
        <ellipse id="right-pupil" cx="72.8" cy="43.4" rx="${small ? 4.45 : 3.75}" ry="${small ? 4.65 : 4.05}" fill="#351832"/>
      </g>
    </g>
    <path id="mouth"${small ? ' transform="translate(0 1.4)"' : ''} d="M54 52 C56.7 56.4 63.6 56.5 67.1 50.9" stroke="#351832" stroke-width="${small ? 4.5 : 3.5}" stroke-linecap="round" fill="none"/>`,
  },
  b: {
    title: '眨眼出发', pigment: ['#ffcd62', '#ff7056', '#e01b51'],
    outline: `M20 37 C9 27 16 10 29 10 C36 9.5 42 13 45 18
      Q46 19.7 48 19 Q56 16.5 65 16.5 Q67 16.6 68 14.5
      C74 3.2 89 4 96 12.5 C101 19 100 28 94 33
      Q93 34 94 36 Q98 45 94 54
      C97 51 100 44 106 45 C116 46 115 61 104 70
      Q99 74 91 76 C92 82 91 87 88 93
      C96 106 86 115 73 117 C61 118 59 111 58 104
      Q57.5 100 54 100 C49 101 49 112 36 111
      C23 110 18 96 24 89 Q26 86 31 84 Q30 81 30 77
      C23 83 14 83 11 76 C8 68 16 62 23 60
      Q16 51 20 40 Q21 38 20 37Z`,
    ink: small => `<g id="eyes" fill="#351832">
      <g id="left-eye">
        <ellipse id="left-pupil" cx="40.8" cy="44.5" rx="5.3" ry="7.15"/>
        <circle cx="39.3" cy="41.5" r="1.65" fill="#fff6e8"/>
      </g>
      <path id="right-eye" d="M65 43.5 Q70 33.6 79 40.3" stroke="#351832" stroke-width="${small ? 5.7 : 4.9}" stroke-linecap="round" fill="none"/>
    </g>
    <g id="mouth" transform="translate(1.6 1.5) rotate(-7 57 55)">
      <path d="M48 51 Q48 49.8 49.7 50 Q57 50.9 65 50 Q67 49.6 67 51.6 C66 65.7 50 67.3 48 51Z" fill="#351832"/>
      <path d="M52.2 58.1 Q57 54.5 62.8 58 Q58 64.4 52.2 58.1Z" fill="#ff866d"/>
    </g>`,
  },
};

// Only the pigment gets displaced. The single candy outline and the facial
// paths keep hard edges and stable anchors in the 124-unit cast coordinate system.
function portrait({ title, pigment: [sun, fruit, berry], outline, ink }, small = false) {
  // For the 22 point icon widen the face and increase ink contrast, without
  // changing the silhouette. The large version retains the finer expression.
  const bloom = (name, color) => `<radialGradient id="${name}">
    <stop stop-color="${color}" stop-opacity=".9"/>
    <stop offset=".6" stop-color="${color}" stop-opacity=".58"/>
    <stop offset=".86" stop-color="${color}" stop-opacity=".22"/>
    <stop offset=".94" stop-color="${color}" stop-opacity=".34"/>
    <stop offset="1" stop-color="${color}" stop-opacity="0"/>
  </radialGradient>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="512" height="512" viewBox="0 0 124 124">
  <title>01 · 覆盆子小熊 · ${title}</title>
  <defs>
    <path id="silhouette" d="${outline}"/>
    <clipPath id="candy"><use xlink:href="#silhouette"/></clipPath>
    <linearGradient id="base" x1=".24" y1="0" x2=".64" y2="1">
      <stop stop-color="${sun}" stop-opacity=".94"/>
      <stop offset=".44" stop-color="${fruit}" stop-opacity=".92"/>
      <stop offset=".7" stop-color="${fruit}" stop-opacity=".98"/>
      <stop offset="1" stop-color="${berry}" stop-opacity=".97"/>
    </linearGradient>
    ${bloom('light', sun)}
    ${bloom('raspberry', fruit)}
    ${bloom('deep', berry)}
    <filter id="wash" x="-16" y="-16" width="156" height="156" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency=".044 .065" numOctaves="4" seed="8" result="grain"/>
      <feDisplacementMap in="SourceGraphic" in2="grain" scale="11" xChannelSelector="R" yChannelSelector="G"/>
      <feGaussianBlur stdDeviation="1.5"/>
    </filter>
    <filter id="pool" x="-16" y="-16" width="156" height="156" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency=".12 .16" numOctaves="4" seed="9" result="mottle"/>
      <feColorMatrix in="mottle" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 2.4 0 0 0 -.95" result="density"/>
      <feComposite in="SourceGraphic" in2="density" operator="in"/>
    </filter>
  </defs>
  <g id="body">
    <use xlink:href="#silhouette" fill="url(#base)"/>
    <g id="pigment" clip-path="url(#candy)">
      <g filter="url(#wash)">
        <ellipse cx="85" cy="19" rx="35" ry="32" fill="url(#raspberry)"/>
        <ellipse cx="41" cy="42" rx="40" ry="24" fill="url(#light)" transform="rotate(-17 41 42)" opacity=".82"/>
        <ellipse cx="71" cy="91" rx="48" ry="15" fill="url(#deep)" transform="rotate(-32 71 91)" opacity=".57"/>
        <ellipse cx="28" cy="71" rx="13" ry="25" fill="url(#light)" transform="rotate(49 28 71)" opacity=".41"/>
        <ellipse cx="78" cy="102" rx="26" ry="10" fill="url(#raspberry)" transform="rotate(-21 78 102)"/>
        <ellipse cx="39" cy="101" rx="19" ry="10" fill="url(#raspberry)" opacity=".85"/>
        <use xlink:href="#silhouette" fill="none" stroke="${berry}" stroke-width="6" opacity=".22"/>
      </g>
      <g filter="url(#pool)">
        <ellipse cx="37" cy="33" rx="64" ry="52" fill="url(#light)" opacity=".55"/>
        <ellipse cx="70" cy="91" rx="47" ry="50" fill="url(#deep)" opacity=".46"/>
        <use xlink:href="#silhouette" fill="none" stroke="${berry}" stroke-width="4" opacity=".26"/>
      </g>
    </g>
  </g>
  <g id="face"${small ? ' transform="translate(62 42) scale(1.13 1.09) translate(-60 -43)"' : ''}>
    ${ink(small)}
  </g>
</svg>\n`;
}

async function build() {
  for (const [variant, pose] of Object.entries(poses)) {
    const folder = path.join(out, variant);
    await fs.mkdir(folder, { recursive: true });
    const base = path.join(folder, '01-bear');
    const svg = portrait(pose);
    await fs.writeFile(base + '.svg', svg);
    const mini = portrait(pose, true);
    await fs.writeFile(base + '-small.svg', mini);
    for (const [suffix, size] of [['', 512], ['@2x', 44], ['@1x', 22]]) {
      const file = base + suffix + '.png';
      await sharp(Buffer.from(size === 512 ? svg : mini)).resize(size, size).png().toFile(file);
      const { data, info } = await sharp(file).extractChannel('alpha').raw().toBuffer({resolveWithObject:true});
      assert.equal(info.width, size);
      assert.equal(info.height, size);
      let left = size, top = size, right = -1, bottom = -1;
      for (let i = 0; i < data.length; i++) {
        const x = i % size, y = Math.floor(i / size);
        if ((x === 0 || x === size-1) && (y === 0 || y === size-1)) assert.equal(data[i], 0);
        if (data[i] < 128) continue;
        left = Math.min(left,x); right = Math.max(right,x);
        top = Math.min(top,y); bottom = Math.max(bottom,y);
      }
      assert(left > 0 && top > 0 && right < size-1 && bottom < size-1 && bottom-top > size*.75);
      console.log(variant, size, 'silhouette', right-left+1, bottom-top+1, 'transparent corners');
    }
  }
}
build().catch(e => { console.error(e); process.exitCode = 1; });
