import {expect,it} from 'vitest';
import {buildVars, SCHEMES} from '../../src/donor-apps/modern-horse/src/appearance';

function luminance(hex:string){
  const linear=[1,3,5].map(start=>{
    const c=parseInt(hex.slice(start,start+2),16)/255;
    return c<=0.04045 ? c/12.92 : ((c+0.055)/1.055)**2.4;
  });
  return linear[0]*0.2126+linear[1]*0.7152+linear[2]*0.0722;
}

it.each(SCHEMES)('keeps $key actions and dark text legible',scheme=>{
  for (const style of ['modern','classic'] as const) for (const dark of [true,false]){
    const vars=buildVars(scheme,dark,style);
    function check(ink:string,base:string){
      const [a,b]=[luminance(vars[ink]),luminance(vars[base])].sort((x,y)=>x-y);
      expect((b+0.05)/(a+0.05),[scheme.key,style,dark,ink,base].join(' ')).toBeGreaterThanOrEqual(4.5);
    }
    for (const bg of ['--action-fill','--action-hover']) check('--action-ink',bg);
    if (dark) for(const bg of ['canvas','surface','surface-2','field']){
      for(const step of [400,500,600,700,800,900])check('--color-fg-navy-'+step,'--color-'+bg);
      check('--color-fg-gold-700','--color-'+bg);
    }
  }
});
