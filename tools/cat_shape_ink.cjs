// One light cut along the outline keeps the ink silhouettes legible on the notch.
module.exports=function renderCoat(ginger){
const ink='#252423', paper=ginger?'#FFF2D9':'#FFF7E5', orange='#DA8045';
const fur=ginger?'#EAA05C':ink, ear=ginger?'#F2B097':orange, stripe=ginger?'#A65F38':orange;
const p=(d,c=fur)=>`<path d="${d}" fill="${c}"/>`;
const stroke=(d,w,c)=>`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const g=(t,s)=>`<g transform="${t}">${s}</g>`;
const dot=(x,y,r,c)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
// A single offset pupil rather than a highlight; the upper lid sets the attitude.
const eyes=(look,open=1)=>g('scale(1 '+open+')',
 p('M-23 -4Q-13 -6 -3 0Q-7 9 -16 8Q-22 7 -23 -4ZM3 0Q12 -6 23 -6Q23 5 15 8Q7 9 3 0Z',paper)+
 stroke(look==='left'?'M-18 -3v6M10 -2v6':'M-8 -1v6M18 -4v7',3.5,ink));
const headForm='M-26 6Q-27 -3 -22 -9L-20 -29Q-20 -32 -17 -29L-6 -15Q1 -17 9 -16L21 -32Q23 -34 23 -29L24 -9Q30 0 28 9Q22 20 3 21Q-15 22 -26 12Z';
const head=p(headForm)+(ginger?`<defs><clipPath id="muzzle"><path d="${headForm}"/></clipPath></defs><g clip-path="url(#muzzle)">`+p('M-30 9Q-7 13 -3 2L2 -12L4 -4Q5 9 29 8V24H-30Z',paper)+'</g>':'')+
 p('M-18 -27l2 15 6-3Z M20 -26l-6 12 7 1Z',ear)+
 p('M-1 5L2 -5L4 6Q5 12 15 14Q6 20 -3 18L-9 16Q-2 14 -1 5Z',paper)+p('M2 12l6 2-4 2Z',orange);
const stretch=p('M6 83Q18 86 29 77Q39 69 54 72Q66 65 93 70L119 78Q130 82 146 80Q155 80 156 85Q154 89 141 89L121 90Q99 97 64 94L19 96Q12 96 13 92Q14 89 23 88Q12 90 6 88Q1 85 6 83Z')+
 p('M34 77Q45 69 62 72Q69 67 84 70L74 74L52 77L62 73Z',stripe)+
 p('M47 90Q68 86 86 87L106 91Q79 96 47 93Z',paper)+
 g('translate(110 77) rotate(4) scale(.92 .78)',head+eyes('right',.45))+
 stroke('M108 92q14 1 28-1',4,paper);
const coil=p('M28 79C24 51 44 29 67 23C97 14 125 34 134 59C144 88 129 118 103 128C75 139 40 124 30 100Q27 91 28 79ZM60 77Q58 94 75 100Q94 106 104 88Q115 68 99 56Q82 45 70 56Q63 63 60 77Z')+
 p('M39 52Q47 30 72 25Q85 22 99 26Q76 25 64 39L69 29Q60 32 49 47L52 36Z',stripe)+
 g('translate(70 77) rotate(22) scale(.92)',head+eyes('left',.62))+
 p('M129 94Q125 121 99 130Q76 139 58 125Q48 116 54 106Q60 97 70 100Q78 103 70 110Q66 114 75 117Q96 123 113 109Z',orange)+
 p('M58 122Q48 116 54 106Q61 95 71 101Q77 104 70 110Q65 115 73 118Q63 116 58 122Z',paper);
const tv=stroke('M63 49L46 27m19 21 24-30',3.4,ink)+dot(90,18,2.6,orange)+
 p('M22 46Q55 42 127 45Q135 46 135 55L134 107Q133 114 126 115L121 121H112L110 116L42 117L37 122H27L28 116Q20 115 20 108L18 56Q18 49 22 46Z',ink)+
 p('M30 53Q62 49 101 53Q106 54 106 60L105 99Q104 106 98 106Q60 110 31 105Q26 103 26 98L25 62Q25 55 30 53Z',paper)+
 '<g clip-path="url(#crt)">'+g('translate(68 95) rotate(-9) scale(1.36)',head+eyes('right',1.22))+'</g>'+
 dot(120,63,7,orange)+stroke('M117 66l6-6',2,ink)+
 stroke('M115 85l10-1m-10 7 10-1m-10 7 10-1',2.8,paper)+
 p('M39 104q1-5 7-5q7 0 8 5l-1 4H40Z',orange);
const controller=p('M17 100L22 66Q24 53 37 47L36 27Q36 23 40 26L58 39Q74 36 94 39L109 24Q112 21 113 26L116 44Q130 50 134 62L145 101Q148 115 140 121Q132 128 121 117L100 95Q79 90 59 96L41 118Q30 129 21 122Q13 117 17 100Z')+
 p('M38 29l3 16 11-5Z M110 28l-9 13 12 3Z',ear)+
 p('M20 99q5 12 18 13l7-2-6 9q-12 13-19 2q-4-6 0-22Z M121 110q12 4 22-9q5 14-3 20q-7 6-19-11Z',ginger?paper:orange)+
 g('translate(80 54) scale(1.28 1.15)',eyes('left',1))+
 p('M76 72l4-11 3 9 6 4-8 5Z',paper)+p('M82 74l5-1 3 2-6 2Z',orange)+
 p('M38 66h6v7h7v6h-7v7h-6v-7h-7v-6h7Z',ginger?ink:paper)+dot(112,72,4.4,paper)+dot(122,79,4.4,ginger?ink:orange);
return {art:[stretch,coil,tv,controller],
 defs:'<clipPath id="crt"><path d="M30 54Q66 50 99 54Q104 55 104 62L103 98Q102 104 97 104Q57 108 32 103Q28 102 28 97L27 62Q27 56 30 54Z"/></clipPath><filter id="keyline" x="-12%" y="-16%" width="124%" height="132%"><feMorphology in="SourceAlpha" operator="dilate" radius="1.15" result="edge"/><feFlood flood-color="#F6E8D0" flood-opacity=".92"/><feComposite in2="edge" operator="in"/><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>'};
};
