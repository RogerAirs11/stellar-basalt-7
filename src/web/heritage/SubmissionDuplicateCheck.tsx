import React, { useEffect, useRef, useState } from 'react';
import type { DuplicateCheckResponse, PlatformClient } from '../../contracts/platform';
import { isPlatformClientError } from '../../frontend-kit/errors';
import { duplicateNameFits } from '../../registry/duplicateName';
import { toAsciiDigits } from '../../shared/numerals';
import { uiText } from '../../shared/uiLocale';
import { useI18n } from '../i18n';

type Props = { platform:PlatformClient; native:string; latin:string; registration:string };
type Lookup = {name:string} | {registerNo:string};

/** Only an explicit click can send a public field. Never send the full draft,
 * microchip, passport, evidence or parent assertions to this preview. */
export function SubmissionDuplicateCheck(props:Props) {
  const {locale}=useI18n();
  const L=(en:string,fa:string)=>uiText(locale,en,fa);
  const [result,setResult]=useState<DuplicateCheckResponse|null>(null);
  const [problem,setProblem]=useState('');
  const [loading,setLoading]=useState(false);
  const request=useRef<AbortController|null>(null);
  const names=[...new Set([props.native.trim(),props.latin.trim()].filter(Boolean))];
  const registration=toAsciiDigits(props.registration.trim());
  useEffect(()=>()=>{request.current?.abort();request.current=null;},[]);
  if(!registration && !names.length)return null;
  async function check(lookup:Lookup) {
    if(request.current)return;
    const current=request.current=new AbortController();
    const timer=setTimeout(()=>current.abort(),15000);
    setResult(null);setProblem('');setLoading(true);
    try {
      const response=await props.platform.modules.registryExtras.duplicateCheck(lookup,{signal:current.signal});
      if(request.current!==current)return;
      if(current.signal.aborted || typeof response?.blocked!=='boolean'||!Array.isArray(response.candidates)||response.candidates.length>10||
         response.candidates.some(c=>!Number.isSafeInteger(c?.horse?.id)||c.horse.id<1)||
         ('registerNo' in lookup ? response.query?.registerNo!==lookup.registerNo : response.query?.name!==lookup.name))throw Error('Invalid duplicate response');
      setResult(response);
    }catch(error){
      if(request.current!==current)return;
      const code=isPlatformClientError(error)?error.status:0;
      setProblem(code===429?L('Please wait before checking again.','لطفاً پیش از بررسی مجدد کمی صبر کنید.'):
        code===400?L('Check the search value or use the exact registry number.','مقدار را بررسی کنید یا شماره ثبت دقیق را به کار ببرید.'):
        L('The check could not be completed. Your draft is unchanged.','بررسی انجام نشد. پیش‌نویس شما تغییر نکرده است.'));
    }finally{
      clearTimeout(timer);
      if(request.current===current){request.current=null;setLoading(false);}
    }
  }
  return <section className="submission-person-lookup" aria-busy={loading}>
    <h3>{L('Check for existing horses','بررسی اسب‌های ثبت‌شده')}</h3>
    <p className="submission-step-hint">{L('Optional public lookup. A similar name is not proof of identity. No records are merged or changed.', 'جستجوی اختیاری در سوابق عمومی. نام مشابه اثبات هویت نیست. هیچ پرونده‌ای ادغام یا تغییر نمی‌کند.')}</p>
    {registration && <button type="button" disabled={loading} onClick={()=>void check({registerNo:registration})}>
      {L('Check exact registry number','بررسی شماره ثبت دقیق')} · <bdi>{registration}</bdi>
    </button>}
    {names.map(name=>duplicateNameFits(name)?<button type="button" key={name} disabled={loading} onClick={()=>void check({name})}>
      {L('Check name','بررسی نام')} · <bdi>{name}</bdi>
    </button>:<p key={name} className="submission-step-hint">{L('This name exceeds the similarity search limit. Keep its full spelling in the draft and use the registry number above for an exact check.', 'طول این نام از حد جستجوی مشابهت بیشتر است. نام کامل را در پیش‌نویس نگه دارید و برای بررسی دقیق از شماره ثبت بالا استفاده کنید.')}</p>)}
    <div role="status">{loading?L('Checking…','در حال بررسی…'):problem|| (result && (result.blocked?
      L('An exact registration match needs review. Check the record before submitting.', 'شماره ثبت یکسان نیاز به بررسی دارد. پیش از ارسال، پرونده را بررسی کنید.'):
      result.candidates.length?L('Possible matches for review','موارد مشابه برای بررسی'):
      L('No public match returned. This does not establish uniqueness.', 'مورد عمومی یافت نشد. این نتیجه یکتایی را اثبات نمی‌کند.')))}</div>
    {result && result.candidates.length>0 && <ul className="submission-lookup-results">
      {result.candidates.map(({horse})=><li key={horse.id}><a href={`/horse/${horse.id}`} target="_blank" rel="noopener noreferrer">
        <bdi>#{horse.id}</bdi> · <bdi>{horse.name_native || horse.name_latin || '—'}</bdi> · <bdi>{horse.register_no || '—'}</bdi> ↗
      </a></li>)}
    </ul>}
  </section>;
}
