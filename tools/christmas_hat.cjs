// Coordinates share the approved portraits' 128-unit head space.
module.exports=function christmasHat(index){
 const left=[0,3,6,9,12,16,18,20,23,26,28].includes(index);
 const dy=[2,0,3,1,-1][index%5];
 const transform='translate(0 '+dy+') '+(left?'translate(128 0) scale(-1 1)':'');
 const clip='<defs><clipPath id="under-brim"><path transform="'+transform+'" d="M-24 52Q-2 51 19 39Q64 20 103 30Q119 39 153 44V160H-24Z"/></clipPath></defs>';
 const hat='<g transform="'+transform+'">'+
  '<path fill="#CE3847" d="M19 42C24 29 38 11 58 5C75-1 88 2 97 9C105 15 109 21 115 24L109 29Q100 29 94 22L98 33Q54 29 19 42Z"/>'+
  '<path fill="#AA283B" d="M79 9Q93 9 99 18Q104 24 112 25L109 29Q100 28 94 22L98 33L89 32Q89 18 79 9Z"/>'+
  '<path fill="#FFF3DC" stroke="#E5D7C5" stroke-width="1" d="M18 38C37 29 70 23 94 25Q102 25 103 31Q104 37 97 38C68 36 45 41 23 49Q16 52 15 46Q13 41 18 38Z"/>'+
  '<circle cx="114" cy="27" r="6.4" fill="#FFF3DC" stroke="#E5D7C5" stroke-width="1"/></g>';
 const cover=body=>'<g clip-path="url(#under-brim)">'+body+'</g>';
 return {clip,hat,cover};
};
