const ginger='#EAA05C', cream='#FFF2D9', ink='#252423';
const p=(d,c)=>`<path d="${d}" fill="${c}"/>`;
const dot=(x,y,r,c)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
const g=(t,s)=>`<g transform="${t}">${s}</g>`;
const face='M-26 4L-23 -29Q-23 -32 -20 -29L-7 -15Q1 -18 10 -14L23 -30Q26 -33 25 -27L25 0Q29 19 5 22Q-19 25 -26 10Z';
const defs=`<clipPath id="cheeks"><path d="${face}"/></clipPath><clipPath id="crt"><rect x="32" y="52" width="89" height="56" rx="8"/></clipPath>`;
const mask=p(face,ginger)+'<g clip-path="url(#cheeks)">'+p('M-30 11Q-8 13 -4 2L1 -10L5 5Q10 12 30 8V26H-30Z',cream)+'</g>';
const gaze=(sleepy)=>sleepy?
 p('M-19 0l14 3q-8 5-14-1Z M6 3l13-4q-2 6-13 6Z',ink):
 p('M-20 -1q7-2 15 3q-3 10-11 8q-5-2-4-11ZM5 2q9-5 16-5q1 10-8 12q-6 0-8-7Z',cream)+
 p('M-11 0l4 1v5q-3 3-4-1Z M15-3h4v6q-1 4-4 3Z',ink);
const long=p('M6 84Q20 83 32 76Q49 65 76 69L122 77Q139 82 151 79Q159 79 154 86Q149 91 132 91L31 94Q17 95 15 91L27 85Q12 91 6 87Z',ginger)+
 p('M51 89Q76 81 104 85L138 89Q128 93 99 93H50Z',cream)+g('translate(111 78) scale(.85 .77)',mask+gaze(true));
const coil=p('M27 80C25 51 47 26 75 24C106 20 131 39 135 67C142 100 121 129 88 132C54 137 28 114 27 80ZM65 77Q61 97 83 100Q106 101 109 80Q113 59 93 54Q74 50 65 77Z',ginger)+
 g('translate(68 76) rotate(24) scale(.87)',mask+gaze(true))+
 p('M128 93Q120 120 93 126Q66 132 55 115Q51 107 59 102Q66 98 71 103Q74 107 69 111Q80 122 104 112Q118 106 128 93Z',cream);
const tv=p('M23 44H69L54 27Q52 23 56 23L77 41L96 20Q100 17 101 21L84 44H128Q136 44 136 53V106Q136 117 126 117H29Q22 117 22 109L20 53Q20 47 23 44Z',ginger)+
 '<rect x="32" y="52" width="89" height="56" rx="8" fill="'+ink+'"/><g clip-path="url(#crt)">'+g('translate(77 88) rotate(-7) scale(1.17)',mask+gaze(false))+'</g>'+dot(128,61,3.3,cream);
const game=p('M16 106L24 65Q26 53 38 46L38 29Q38 24 42 28L57 40Q76 36 97 40L111 26Q115 22 115 28L117 46Q131 54 134 67L145 104Q149 119 139 123Q131 126 121 115L100 94Q78 89 59 95L41 115Q31 128 21 122Q15 118 16 106Z',ginger)+
 p('M54 98Q65 85 70 69L77 52L83 69Q86 81 100 94Q78 89 59 95Z',cream)+
 g('translate(79 55) scale(1.13 .96)',gaze(true))+
 p('M38 63h6v7h7v6h-7v7h-6v-7h-7v-6h7Z',ink)+dot(114,70,5,ink);
module.exports={defs,art:[long,coil,tv,game]};
