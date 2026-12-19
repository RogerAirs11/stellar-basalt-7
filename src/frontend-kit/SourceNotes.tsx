import React from 'react';
import { useHorseSection, type HorseSection } from './useHorseSection';
import { fetchPublicProfileJson } from './publicHorseReads';
type Note={field:string;value:string;identityBasis?:string|null;sourceUrl:string;observed:string;rechecked:string|null};
const labels:Record<string,[string,string]>={colour:['Coat','رنگ'],strain_as_published:['Strain','تیره'],birth_year_as_published:['Birth year as published','سال تولد در منبع'],use_as_published:['Use at time of publication','کاربری در زمان انتشار'],country_as_published:['Country listed by source','کشور درج‌شده در منبع'],province_as_published:['Province listed by source','استان درج‌شده در منبع']};
const identity:Record<string,[string,string]>={source_reference:['Direct registry reference to this source profile','ارجاع مستقیم ثبت به پروفایل منبع'],chip_and_name:['Unique equine chip and matching name','تطابق میکروچیپ یکتای اسب و نام'],corroborated_name:['Unique equine chip, spelling-equivalent name and corroborating records','میکروچیپ یکتای اسب، نام با املای هم‌ارز و سوابق تأییدکننده'],chip_and_uel:['Unique equine chip and UEL number, with corroborating records','میکروچیپ و شماره یول یکتا، همراه با سوابق تأییدکننده'],chip_and_registration:['Unique equine chip and registration number, with corroborating records','میکروچیپ و شماره ثبت یکتا، همراه با سوابق تأییدکننده'],identifier_name_offspring:['Unique registration or UEL number, matching name, and at least two linked offspring','شماره ثبت یا یول یکتا، نام مطابق و دست‌کم دو فرزند پیوندخورده'],identifier_name_parent:['Unique identifier, matching name and linked parent','شناسه یکتا، نام مطابق و والد پیوندخورده']};
async function readNotes(id: number, signal: AbortSignal): Promise<Note[]> {
 const data = await fetchPublicProfileJson<{details?: Note[]}>(`/api/horses/${id}/source-details`, signal);
 if (!Array.isArray(data.details)) throw new Error('Invalid public source details');
 return data.details.filter(r => r && typeof r.field === 'string' && typeof r.value === 'string' && typeof r.observed === 'string'
  && (r.rechecked === null || typeof r.rechecked === 'string') && Object.prototype.hasOwnProperty.call(labels, r.field)
  && /^https:\/\/www\.sheyhe\.com\/horses\/pedigree\/[a-z0-9-]+$/.test(r.sourceUrl));
}
export function useSourceNotes(id: number | null) { return useHorseSection(id, readNotes); }

export function SourceNotes({read,fa}:{read:HorseSection<Note[]>;fa:boolean}){
 const rows = read.data;
 const failed = read.phase === 'error';
 if (!failed && !rows?.length) return null;
 const local=(en:string,p:string)=>fa?p:en;
 const basis=rows?.[0]?.identityBasis;
 return <section data-source-notes="sheyhe" aria-label={local('Source notes','یادداشت‌های منبع')} style={{padding:'12px 14px',border:'1px solid #9caeb355',borderRadius:10,marginBlock:8,minWidth:0,overflowWrap:'anywhere'}}><strong>{local('Reported by Sheyhe','به گزارش شیهه')}</strong>{failed?<p role="status">{local('Source details unavailable.','اطلاعات منبع در دسترس نیست.')} <button type="button" onClick={read.retry}>{local('Retry','تلاش دوباره')}</button></p>:<><p style={{fontSize:12,marginBlock:'4px 8px'}}>{local('Community-source observations, not official registration or a current location.','اطلاعات منبع مشارکتی است؛ نه ثبت رسمی یا محل نگهداری فعلی.')}</p>{basis&&Object.prototype.hasOwnProperty.call(identity,basis)&&<details data-link-evidence style={{fontSize:12,marginBlock:6}}><summary style={{cursor:'pointer'}}>{local('Why these records are linked','چرا این دو رکورد به هم پیوند خورده‌اند؟')}</summary><span>{identity[basis][fa?1:0]}</span></details>}<dl style={{margin:0}}>{rows?.map(x=><React.Fragment key={x.field}><dt style={{fontSize:12,marginTop:5}}>{labels[x.field][fa?1:0]}</dt><dd style={{margin:0}}><b dir="auto">{x.value}</b> <small> · {x.rechecked?local('Page rechecked','بازبینی صفحه'):local('Archived','بایگانی')} <time dir="ltr">{x.rechecked||x.observed}</time></small></dd></React.Fragment>)}</dl><a href={rows![0].sourceUrl} target="_blank" rel="noopener noreferrer" style={{display:'inline-block',paddingBlock:8,textDecoration:'underline'}}>{local('View source profile','مشاهده پروفایل در منبع')} ↗</a></>}</section>
}
