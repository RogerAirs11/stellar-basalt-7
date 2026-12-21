import { ArrowLeft, ArrowRight, BadgeCheck, FilePlus2, Flag, Microscope, ShieldCheck, UserCheck } from 'lucide-react';
import { useI18n } from '../i18n';
import { Page } from '../components/Shell';
import { getNav } from '../nav';
import { cn } from '../utils/cn';

const STEP_TONES = {
  registry: {
    card: 'border-emerald-200/90 bg-gradient-to-br from-emerald-50/80 via-surface to-surface dark:border-emerald-500/30 dark:from-emerald-950/35',
    bar: 'border-s-emerald-500',
    tile: 'bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200/70 dark:bg-emerald-500/20 dark:text-emerald-300 dark:ring-emerald-400/25',
    badge: 'bg-emerald-100/90 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200',
    cta: 'text-emerald-700 hover:bg-emerald-100/70 dark:text-emerald-300 dark:hover:bg-emerald-500/15',
  },
  people: {
    card: 'border-indigo-200/90 bg-gradient-to-br from-indigo-50/80 via-surface to-surface dark:border-indigo-500/30 dark:from-indigo-950/35',
    bar: 'border-s-indigo-500',
    tile: 'bg-indigo-100 text-indigo-700 ring-1 ring-indigo-200/70 dark:bg-indigo-500/20 dark:text-indigo-300 dark:ring-indigo-400/25',
    badge: 'bg-indigo-100/90 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200',
    cta: 'text-indigo-700 hover:bg-indigo-100/70 dark:text-indigo-300 dark:hover:bg-indigo-500/15',
  },
  teal: {
    card: 'border-teal-200/90 bg-gradient-to-br from-teal-50/80 via-surface to-surface dark:border-teal-500/30 dark:from-teal-950/35',
    bar: 'border-s-teal-500',
    tile: 'bg-teal-100 text-teal-700 ring-1 ring-teal-200/70 dark:bg-teal-500/20 dark:text-teal-300 dark:ring-teal-400/25',
    badge: 'bg-teal-100/90 text-teal-800 dark:bg-teal-500/20 dark:text-teal-200',
    cta: 'text-teal-700 hover:bg-teal-100/70 dark:text-teal-300 dark:hover:bg-teal-500/15',
  },
  rose: {
    card: 'border-amber-200/90 bg-gradient-to-br from-amber-50/80 via-surface to-surface dark:border-amber-500/30 dark:from-amber-950/35',
    bar: 'border-s-amber-500',
    tile: 'bg-amber-100 text-amber-800 ring-1 ring-amber-200/70 dark:bg-amber-500/20 dark:text-amber-300 dark:ring-amber-400/25',
    badge: 'bg-amber-100/90 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200',
    cta: 'text-amber-800 hover:bg-amber-100/70 dark:text-amber-300 dark:hover:bg-amber-500/15',
  },
  gold: {
    card: 'border-sky-200/90 bg-gradient-to-br from-sky-50/80 via-surface to-surface dark:border-sky-500/30 dark:from-sky-950/35',
    bar: 'border-s-sky-500',
    tile: 'bg-sky-100 text-sky-700 ring-1 ring-sky-200/70 dark:bg-sky-500/20 dark:text-sky-300 dark:ring-sky-400/25',
    badge: 'bg-sky-100/90 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200',
    cta: 'text-sky-700 hover:bg-sky-100/70 dark:text-sky-300 dark:hover:bg-sky-500/15',
  },
} as const;

export function Services(_: { tab: 'process' }) {
  const { tx, n, lang } = useI18n();
  const Arrow = lang === 'fa' ? ArrowLeft : ArrowRight;

  const steps = [
    {
      num: '01',
      tone: STEP_TONES.registry,
      Icon: FilePlus2,
      kicker: tx('Registry entry', 'ثبت و ورود داده'),
      title: tx('Submit a record', 'ثبت پرونده'),
      body: tx(
        'Save a draft or submit it for review. A draft is not a published registry entry.',
        'پیش‌نویس را ذخیره یا برای بررسی ارسال کنید. پیش‌نویس به معنی انتشار در سامانه نیست.'
      ),
      cta: tx('Open registration', 'شروع ثبت پرونده'),
      href: '#/horses/register',
    },
    {
      num: '02',
      tone: STEP_TONES.people,
      Icon: BadgeCheck,
      kicker: tx('Access & requests', 'دسترسی و پیگیری'),
      title: tx('Check a claim', 'پیگیری درخواست'),
      body: tx(
        'Record access applies to a specific horse and can be withdrawn. It does not establish legal title.',
        'مجوز دسترسی مختص یک اسب و قابل لغو است. این مجوز مالکیت قانونی را اثبات نمی‌کند.'
      ),
      cta: tx('View my requests', 'مشاهده درخواست‌ها'),
      href: '#/dashboard/requests',
    },
    {
      num: '03',
      tone: STEP_TONES.teal,
      Icon: Microscope,
      kicker: tx('Provenance & lab', 'اصالت و شواهد'),
      title: tx('Read evidence', 'بررسی شواهد'),
      body: tx(
        'Open the horse’s history to check the issuer and scope. A recorded genotype is not a clinical diagnosis. Hidden data is not proof of absence.',
        'صادرکننده و دامنه گواهی را در تاریخچه اسب بررسی کنید. ژنوتیپ ثبت‌شده تشخیص بالینی نیست. نمایش ندادن اطلاعات به معنی نبود آن نیست.'
      ),
      cta: tx('Explore records', 'جست‌وجوی پرونده‌ها'),
      href: '#/horses/advanced',
    },
    {
      num: '04',
      tone: STEP_TONES.rose,
      Icon: Flag,
      kicker: tx('Event accuracy', 'صحت نتایج'),
      title: tx('Report an incorrect result', 'گزارش نتیجه نادرست'),
      body: tx(
        'Sign in, open the event and cite a source next to the result. A report does not change the published placing.',
        'وارد حساب شوید، رویداد را باز کنید و کنار نتیجه منبع را ذکر کنید. گزارش، رتبه منتشرشده را تغییر نمی‌دهد.'
      ),
      cta: tx('Browse events', 'مشاهده رویدادها'),
      href: '#/sport/events',
    },
    {
      num: '05',
      tone: STEP_TONES.gold,
      Icon: UserCheck,
      kicker: tx('Verified directory', 'شبکه متخصصان'),
      title: tx('Contact a professional', 'ارتباط با متخصص'),
      body: tx(
        'Use a published profile to request service. A listing alone is not proof of accreditation.',
        'از طریق پروفایل منتشرشده درخواست خدمات کنید. درج در فهرست به‌تنهایی تأیید صلاحیت نیست.'
      ),
      cta: tx('Open directory', 'ورود به فهرست خدمات'),
      href: '#/services',
    },
  ];

  return (
    <Page
      phase="services"
      title={tx('Trust and review', 'اعتبار و بررسی')}
      tabs={getNav(tx).find((g) => g.key === 'services')!.leaves}
    >
      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-gradient-to-l from-teal-50/75 via-surface to-indigo-50/50 p-4 dark:from-teal-950/30 dark:via-surface dark:to-indigo-950/25">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-teal-600 text-white shadow-sm dark:bg-teal-500">
          <ShieldCheck className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold tracking-wide text-teal-700 dark:text-teal-300">
            {tx('TRANSPARENCY GUIDE', 'راهنمای شفافیت و اصالت‌سنجی')}
          </div>
          <p className="mt-0.5 text-sm leading-relaxed text-fg-navy-700">
            {tx(
              'Every step clearly separates drafts, claims, recorded evidence, and published registry entries.',
              'هر مرحله مرز میان پیش‌نویس، ادعای دسترسی، شواهد ثبت‌شده و اطلاعات منتشرشده در سامانه را شفاف مشخص می‌کند.'
            )}
          </p>
        </div>
      </div>

      <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-3">
        {steps.map(({ num, tone, Icon, kicker, title, body, cta, href }) => (
          <article
            key={href}
            className={cn(
              'group flex flex-col justify-between rounded-2xl border border-s-4 p-4 sm:p-5 shadow-xs transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md',
              tone.card,
              tone.bar
            )}
          >
            <div>
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-xl', tone.tile)}>
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className={cn('rounded-full px-2.5 py-0.5 text-[11px] font-bold', tone.badge)}>
                    {kicker}
                  </span>
                </div>
                <span className="font-display text-lg font-extrabold tabular-nums text-fg-navy-400/80">
                  {n(num)}
                </span>
              </div>
              <h2 className="mb-1.5 text-base font-extrabold text-fg-navy-900">
                <a className="transition-opacity hover:opacity-80" href={href}>
                  {title}
                </a>
              </h2>
              <p className="text-[13.5px] leading-7 text-fg-navy-600">{body}</p>
            </div>
            <div className="mt-4 border-t border-line/70 pt-3">
              <a
                href={href}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors',
                  tone.cta
                )}
              >
                <span>{cta}</span>
                <Arrow className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-0.5 ltr:group-hover:translate-x-0.5" />
              </a>
            </div>
          </article>
        ))}
      </div>
    </Page>
  );
}
