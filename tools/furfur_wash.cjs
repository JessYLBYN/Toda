// Shared by the portrait builder and the player. Keep this function standalone
// so furfur_motion_data.cjs can include the same brush in the offline bundle.
function makeWash(size,colors){
  const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
  const [warm,veil,cool]=colors.map(rgb);
  const smooth=t=>t*t*(3-2*t);
  const lerp=(a,b,t)=>a+(b-a)*t;
  const lattice=(x,y)=>{
    let h=Math.imul(x,374761393)+Math.imul(y,668265263);
    h=Math.imul(h^(h>>>13),1274126177);
    return ((h^(h>>>16))>>>0)/2147483648-1;
  };
  function noise(x,y){
    const a=Math.floor(x),b=Math.floor(y),u=smooth(x-a),v=smooth(y-b);
    return lerp(lerp(lattice(a,b),lattice(a+1,b),u),
                lerp(lattice(a,b+1),lattice(a+1,b+1),u),v);
  }
  // The water and pigment deposits stay fixed to the paper. Only the
  // centre of the warm wash travels, with a constant soft falloff.
  const field=new Float32Array(size*size*4);
  for(let j=0,k=0;j<size;j++)for(let i=0;i<size;i++,k+=4){
    const x=(i+.5)*124/size,y=(j+.5)*124/size;
    const cloud=noise(x/17,y/16),pool=noise(x/8+31,y/9),grain=noise(x/4,y/4+71);
    field[k]=x+6*cloud+2.6*pool+1.1*grain+.18*(y-60);
    field[k+1]=y+6*noise(x/21+41,y/18)+2.8*noise(x/9,y/10+15);
    field[k+2]=.11+.098*cloud+.071*pool+.035*grain+.04*noise(x/3+4,y/6);
    field[k+3]=1+.085*noise(x/15+62,y/11)+.04*pool;
  }
  return (phase,pixels)=>{
    const cx=19+86*phase,cy=73-46*Math.sin(Math.PI*phase)+6*phase;
    for(let k=0;k<field.length;k+=4){
      const u=(field[k]-cx)/51,v=(field[k+1]-cy)/55;
      const d=(u*u+v*v)*field[k+3],w=1/(1+d*(.63+d));
      const bleed=4*w*(1-w),water=field[k+2]+.09*bleed;
      for(let c=0;c<3;c++){
        const pigment=lerp(cool[c],warm[c],w)+bleed*(veil[c]-(warm[c]+cool[c])/2);
        pixels[k+c]=lerp(pigment,255,water);
      }
      pixels[k+3]=255;
    }
  };
}
module.exports={makeWash};
