import { useI18n } from '../i18n';
import { useRole } from '../role';
import { getNav } from '../nav';
import { Page } from '../components/Shell';

type Tab = 'overview' | 'queue' | 'quality' | 'rules' | 'users' | 'catalogue' | 'import' | 'audit' | 'reports';


export function Admin({ tab }: { tab: Tab }) {
  const { tx } = useI18n();
  const { can } = useRole();
  const leaves = getNav(tx).find((g) => g.key === 'admin')!.leaves;
  const allowed = leaves.filter((l) => !l.need || can(l.need));
  const tabs = allowed;
  return (
    <Page phase="admin" fill={tab === 'queue' || tab === 'quality'} title={tx('Administration', 'پنل مدیریت')} subtitle={tx('Preview navigation only; official actions require the authorized registry interface.', 'فقط پیش‌نمایش ناوبری؛ اقدامات رسمی نیازمند بخش مجاز سامانه است.')} tabs={tabs}>
        <section className="panel space-y-3 p-4" role="status">
          <h2 className="font-display text-xl font-semibold">{tx('Administration is not connected in this skin', 'مدیریت در این نمای سامانه متصل نیست')}</h2>
          <p>{tx('The role menu is a visual preview, not authentication. No official review, scan, approval or administrative change can be submitted here. Use the authorized registry administration interface.', 'منوی نقش فقط پیش‌نمایش است و احراز هویت نیست. در این بخش هیچ بررسی، اسکن، تأیید یا تغییر مدیریتی رسمی ثبت نمی‌شود. از بخش مدیریت مجاز سامانه استفاده کنید.')}</p>
        </section>
    </Page>
  );
}
