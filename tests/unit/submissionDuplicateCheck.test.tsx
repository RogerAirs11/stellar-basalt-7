// @vitest-environment happy-dom
import React, {act} from 'react';
import {createRoot} from 'react-dom/client';
import {it,expect,vi} from 'vitest';
import type {PlatformClient} from '../../src/contracts/platform';
import {I18nProvider} from '../../src/web/i18n';
import {SubmissionDuplicateCheck} from '../../src/web/heritage/SubmissionDuplicateCheck';

it('keeps long names intact, sends only an exact public number, and drops a late result on draft edits',async()=>{
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);
  const host=document.createElement('div');const root=createRoot(host);
  let finish!:(value:unknown)=>void;
  const duplicateCheck=vi.fn((_params:unknown,_options:{signal:AbortSignal})=>new Promise(resolve=>{finish=resolve}));
  const platform={modules:{registryExtras:{duplicateCheck}}} as unknown as PlatformClient;
  const render=async(registration:string)=>{await act(async()=>{root.render(<I18nProvider locale="en">
    <SubmissionDuplicateCheck key={registration} platform={platform} native={'ا'.repeat(25)} latin="" registration={registration}/>
  </I18nProvider>);});};
  try {
    await render('۰۰۹');expect(host.textContent).toContain('Keep its full spelling');
    expect(duplicateCheck).not.toHaveBeenCalled();expect(host.querySelectorAll('button')).toHaveLength(1);
    await act(async()=>{host.querySelector('button')!.click()});
    expect(duplicateCheck.mock.calls[0][0]).toEqual({registerNo:'009'});
    await render('۰۰۸');expect(duplicateCheck.mock.calls[0][1].signal.aborted).toBe(true);
    await act(async()=>{finish({query:{registerNo:'009'},blocked:true,candidates:[]});});
    expect(host.textContent).not.toContain('needs review');
    await act(async()=>{host.querySelector('button')!.click()});
    await act(async()=>{finish({query:{registerNo:'008'},blocked:true,candidates:[{horse:{id:17,name_latin:'Example',register_no:'008'}}]});});
    expect(host.textContent).toContain('needs review');expect(host.querySelector('a')?.getAttribute('href')).toBe('/horse/17');
  }finally{await act(async()=>root.unmount());vi.unstubAllGlobals();}
});
