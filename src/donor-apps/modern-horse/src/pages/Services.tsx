import {useI18n} from '../i18n';
import {Page} from '../components/Shell';
import {getNav} from '../nav';

export function Services(_: {tab:'process'}) {
 const {tx}=useI18n();
 const steps=[
  [tx('Submit a record','ثبت پرونده'),tx('Save a draft or submit it for review. A draft is not a published registry entry.','پیش‌نویس را ذخیره یا برای بررسی ارسال کنید. پیش‌نویس به معنی انتشار در سامانه نیست.'),'#/horses/register'],
  [tx('Check a claim','پیگیری درخواست'),tx('Record access applies to a specific horse and can be withdrawn. It does not establish legal title.','مجوز دسترسی مختص یک اسب و قابل لغو است. این مجوز مالکیت قانونی را اثبات نمی‌کند.'),'#/dashboard/requests'],
  [tx('Read evidence','بررسی شواهد'),tx('Open the horse’s history to check the issuer and scope. A recorded genotype is not a clinical diagnosis. Hidden data is not proof of absence.','صادرکننده و دامنه گواهی را در تاریخچه اسب بررسی کنید. ژنوتیپ ثبت‌شده تشخیص بالینی نیست. نمایش ندادن اطلاعات به معنی نبود آن نیست.'),'#/horses/advanced'],
  [tx('Report an incorrect result','گزارش نتیجه نادرست'),tx('Sign in, open the event and cite a source next to the result. A report does not change the published placing.','وارد حساب شوید، رویداد را باز کنید و کنار نتیجه منبع را ذکر کنید. گزارش، رتبه منتشرشده را تغییر نمی‌دهد.'),'#/sport/events'],
  [tx('Contact a professional','ارتباط با متخصص'),tx('Use a published profile to request service. A listing alone is not proof of accreditation.','از طریق پروفایل منتشرشده درخواست خدمات کنید. درج در فهرست به‌تنهایی تأیید صلاحیت نیست.'),'#/services']
 ];
 return <Page phase="services" title={tx('Trust and review','اعتبار و بررسی')} tabs={getNav(tx).find(g=>g.key==='services')!.leaves}>
  <div className="grid gap-4 md:grid-cols-2">{steps.map(([title,body,href])=><article className="panel p-5" key={href}><h2 className="mb-2 text-lg font-semibold"><a className="underline" href={href}>{title}</a></h2><p>{body}</p></article>)}</div>
 </Page>;
}
