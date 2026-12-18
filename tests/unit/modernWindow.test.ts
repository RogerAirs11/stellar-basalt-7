import {describe,expect,it} from 'vitest';
import {normalizePublicQuery,registryWindow,validWindow,WINDOW_SIZE} from '../../src/donor-apps/modern-horse/src/registryWindow';

describe('Modern explorer paging',()=>{
  it.each([12,24,48,96])('covers every offset once for %i per page',size=>{
    const total=91883;
    for(let page=0;page<Math.ceil(total/size);page++){
      const window=registryWindow('completeness',1,'fa',page,size)!;
      const index=page*size-window.offset;
      if(index<0||index+size>WINDOW_SIZE||window.offset%WINDOW_SIZE!==0)throw Error('page straddles windows');
    }
    expect(registryWindow('completeness',1,'fa',96/size,size)?.url).toBe('/api/horses?sort=completeness&dir=desc&limit=96&offset=96');
  });
  it('keeps newest, native alphabet and register ordering distinct',()=>{
    expect(registryWindow('recent',1,'en',0,24)?.url).toContain('sort=id&dir=desc');
    expect(registryWindow('name',1,'fa',0,24)?.url).toContain('&lang=fa');
    expect(registryWindow('name',-1,'en',0,24)?.url).toContain('sort=name&dir=desc');
    expect(registryWindow('height',1,'en',0,24)).toBeNull();
  });
  it('rejects incomplete, repeated and misaligned rows but accepts a short last page',()=>{
    const data={rows:[{id:1},{id:2}],total:98,offset:96};
    expect(validWindow(data,96)).toBe(true);
    expect(validWindow(data,0)).toBe(false);
    expect(validWindow({...data,total:99},96)).toBe(false);
    expect(validWindow({...data,rows:[{id:1},{id:'1'}]},96)).toBe(false);
  });
  it('normalizes Persian and Arabic registry numbers without discarding text',()=>{
    expect(normalizePublicQuery(' #۵۸۷۶ ')).toBe('5876');
    expect(normalizePublicQuery('IR٥٨٧٦')).toBe('IR5876');
    expect(normalizePublicQuery('یافته')).toBe('یافته');
  });
});
