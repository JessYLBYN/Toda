// 14 · A single coiled ribbon. The seam runs continuously from the loose end
// to the curl. Its wider bottom turn leaves room for the face at 22 points.
module.exports = function licorice(size) {
 const mini = size <= 44;
 const silhouette = 'M95 79 C101 73 105 63 112 68 C121 74 113 97 90 108 C65 121 34 113 18 93 C2 73 6 45 21 28 C37 8 66 5 86 16 C107 28 114 59 95 79Z';
 const seam = 'M95 79 C85 90 73 100 53 96 C33 92 20 74 24 52 C28 32 46 22 66 25 C83 27 95 39 92 53 C89 65 77 67 64 66 C51 65 40 59 42 49 C44 41 55 37 64 40 C75 44 74 55 61 52';
 const lavender = '#d19bff', grape = '#7039ce', plum = '#350e67';
 return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${size}" height="${size}" viewBox="0 0 124 124">
 <title>14 · 甘草卷</title>
 <defs>
  <path id="silhouette" d="${silhouette}"/>
  <clipPath id="candy"><use xlink:href="#silhouette"/></clipPath>
  <path id="spiral" d="${seam}"/>
  <linearGradient id="body-color" x1=".15" y1=".04" x2=".72" y2=".97">
   <stop stop-color="${lavender}"/><stop offset=".28" stop-color="${grape}"/>
   <stop offset=".68" stop-color="${plum}"/><stop offset="1" stop-color="${grape}"/>
  </linearGradient>
  <radialGradient id="light">
   <stop stop-color="${lavender}"/><stop offset=".52" stop-color="${lavender}" stop-opacity=".72"/>
   <stop offset=".86" stop-color="${lavender}" stop-opacity=".22"/><stop offset=".94" stop-color="${lavender}" stop-opacity=".30"/>
   <stop offset="1" stop-color="${lavender}" stop-opacity="0"/>
  </radialGradient>
  <filter id="pigment" filterUnits="userSpaceOnUse" x="-8" y="-8" width="140" height="140" color-interpolation-filters="sRGB">
   <feTurbulence type="fractalNoise" baseFrequency=".068 .085" numOctaves="4" seed="14" result="noise"/>
   <feDisplacementMap in="SourceGraphic" in2="noise" scale="9" xChannelSelector="R" yChannelSelector="B"/>
   <feGaussianBlur stdDeviation="1.65"/>
  </filter>
  <filter id="settle" filterUnits="userSpaceOnUse" x="-8" y="-8" width="140" height="140" color-interpolation-filters="sRGB">
   <feTurbulence type="fractalNoise" baseFrequency=".102 .148" numOctaves="4" seed="14" result="grains"/>
   <feColorMatrix in="grains" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  2 0 0 0 -.8" result="density"/>
   <feComposite in="SourceGraphic" in2="density" operator="in"/>
  </filter>
  <filter id="blur" filterUnits="userSpaceOnUse" x="-10" y="-10" width="144" height="144" color-interpolation-filters="sRGB">
   <feGaussianBlur stdDeviation="2.2"/>
  </filter>
 </defs>
 <g id="licorice" transform="translate(62 62) scale(.955) translate(-62 -62)">
 <g id="body">
  <use xlink:href="#silhouette" stroke="${grape}" stroke-width="3" fill="none" opacity=".23" filter="url(#blur)"/>
  <use xlink:href="#silhouette" fill="url(#body-color)" opacity=".96"/>
  <g clip-path="url(#candy)">
   <g id="wash" filter="url(#pigment)">
    <ellipse cx="38" cy="34" rx="38" ry="28" fill="url(#light)" opacity=".8"/>
    <ellipse cx="72" cy="59" rx="28" ry="16" fill="url(#light)" opacity=".78" transform="rotate(-23 72 59)"/>
    <ellipse cx="58" cy="81" rx="41" ry="24" fill="url(#light)" opacity=".87"/>
    <ellipse cx="103" cy="83" rx="26" ry="12" fill="url(#light)" opacity=".9" transform="rotate(-47 103 83)"/>
    <use xlink:href="#silhouette" fill="none" stroke="${plum}" stroke-width="5" opacity=".4"/>
   </g>
   <g filter="url(#settle)" opacity=".45">
    <ellipse cx="82" cy="50" rx="20" ry="44" fill="url(#light)" opacity=".91" transform="rotate(22 82 50)"/>
    <ellipse cx="31" cy="54" rx="30" ry="54" fill="url(#light)" opacity=".85"/>
    <ellipse cx="58" cy="100" rx="43" ry="17" fill="url(#light)" opacity=".65"/>
   </g>
   <g id="turns" fill="none" stroke-linecap="round">
    <use xlink:href="#spiral" stroke="${lavender}" stroke-width="10" transform="translate(-1 2)" opacity=".57" filter="url(#blur)"/>
    <use xlink:href="#spiral" stroke="${plum}" stroke-width="7" opacity=".53" filter="url(#blur)"/>
    <use xlink:href="#spiral" stroke="${plum}" stroke-width="${mini ? 4.8 : 2.5}" opacity="${mini ? .96 : .63}"/>
   </g>
  </g>
 </g>
 <g id="face" transform="translate(61 79) rotate(4) scale(${mini?1.10:1})">
  <g id="eyes" fill="#fff8f4">
   <g id="left-eye"><ellipse cx="-11.4" cy="-1" rx="6.5" ry="7.5"/><ellipse id="left-pupil" cx="-9.4" cy="-1.5" rx="3.8" ry="4.75" fill="#291737"/></g>
   <g id="right-eye"><ellipse cx="11.4" cy="-1.3" rx="6.5" ry="7.5"/><ellipse id="right-pupil" cx="13.4" cy="-1.8" rx="3.8" ry="4.75" fill="#291737"/></g>
  </g>
  <path id="mouth" d="M-4 7.6 Q1 12.7 5.5 6.9" fill="none" stroke="#291737" stroke-width="${mini?4.4:3.2}" stroke-linecap="round"/>
 </g>
 </g>
</svg>`;
};
