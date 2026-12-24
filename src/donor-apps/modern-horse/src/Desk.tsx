import { useSessionRecheck } from '../../../frontend-kit/useSessionRecheck';
import { WorkbenchHref } from '../../../web/shared/WorkbenchLink';
import { lazy, useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from './i18n';
import { go } from './lib';
import { I18nProvider } from '../../../web/i18n';
import { createPlatformClient, createFetchPlatformTransport, createFetchAiStreamTransport } from '../../../frontend-kit/platformClient';
import { hasStudioAccess } from '../../../frontend-kit/staffAccess';
import type { PlatformAuthState, PlatformMetaResponse } from '../../../contracts/platform';
import { HeritageAuthPage, type HeritageAuthNotice } from '../../../web/heritage/AuthPage';
import { HeritageProfileWorkbench } from '../../../web/heritage/ProfileWorkbench';
import { HeritageServiceRequestsPage } from '../../../web/heritage/ServiceRequestsPage';
import { HeritageDirectoryPage, HeritageDirectoryPersonPage } from '../../../web/heritage/DirectoryPage';
import { setSubmissionDraftPrincipal } from '../../../web/heritage/submissionDraftMemory';
import './desk.css';

const HeritageWorkspacesPage = lazy(() => import('../../../web/heritage/WorkspacesPage').then(m => ({ default: m.HeritageWorkspacesPage })));
const RegistryDeskPage = lazy(() => import('../../../web/heritage/RegistryDeskPage').then(m => ({ default: m.RegistryDeskPage })));
const HorseSubmissionPage = lazy(() => import('../../../web/heritage/HorseSubmissionPage').then(m => ({ default: m.HorseSubmissionPage })));
const AdminStudioPage = lazy(() => import('../../../web/heritage/AdminStudioPage').then(m => ({ default: m.AdminStudioPage })));
const HeritageEditorialStudioPage = lazy(() => import('../../../web/heritage/EditorialStudioPage').then(m => ({ default: m.HeritageEditorialStudioPage })));
const Competitions = lazy(() => import('../../../web/heritage/CompetitionsPage').then(m => ({ default: m.HeritageCompetitionsPage })));
const Market = lazy(() => import('../../../web/heritage/MarketplacePage').then(m => ({ default: m.HeritageMarketplacePage })));
const Coverage = lazy(() => import('../../../web/heritage/AggregateReport'));
const Archive = lazy(() => import('./RaceArchive'));
const HorseDesk = lazy(() => import('./HorseDesk'));

function local(path: string) {
  if (path === '/') return '/';
  if (path.startsWith('/horse/')) return path.replace('/horse/', '/horses/');
  if (path === '/browse') return '/horses';
  if (path === '/horses' || path.startsWith('/horses/') || path.startsWith('/horses?')) return path;
  if (path === '/people' || path.startsWith('/people/') || path.startsWith('/people?')) return path;
  if (path.startsWith('/person/')) {
    const id = path.slice('/person/'.length).split(/[?#]/)[0];
    return id ? '/people?r=' + encodeURIComponent(id) : '/people';
  }
  if (path === '/competitions' || path.startsWith('/competitions?')) {
    const id = new URLSearchParams(path.split('?')[1] || '').get('id');
    return id ? '/sport/events/' + encodeURIComponent(id) : '/sport/events';
  }
  if (path === '/login') return '/dashboard';
  if (path === '/newsroom/studio') return '/admin/editor';
  if (path.startsWith('/newsroom/')) {
    const slug = path.slice('/newsroom/'.length).split(/[?#]/)[0];
    return slug ? '/news?n=' + encodeURIComponent(slug) : '/news';
  }
  if (path.startsWith('/newsroom')) return '/news';
  if (path === '/news' || path.startsWith('/news?')) return path;
  if (path === '/admin' || path.startsWith('/admin/') || path === '/dashboard' || path.startsWith('/dashboard/') || path === '/sport' || path.startsWith('/sport/')) return path;
  if (path === '/workspaces' || path.startsWith('/workspaces/')) return '/dashboard' + path;
  return '/dashboard' + path.replace('/f/heritage/desk', '/requests');
}

const href = (path: string) => '#' + local(path);
const navigate = (path: string) => go(local(path));

export default function Desk({ path, horseId }: { path: string; horseId?: number }) {
  const { lang, tx } = useI18n();
  const [session, setSession] = useState<PlatformAuthState | null>(null);
  const [metaFailed, setMetaFailed] = useState(false);
  const [metaRetry, setMetaRetry] = useState(0);
  const [meta, setMeta] = useState<PlatformMetaResponse | null>(null);
  const [notice, setNotice] = useState<HeritageAuthNotice>(null);
  const csrf = useRef<string | null>(null);

  const platform = useMemo(
    () =>
      createPlatformClient({
        transport: createFetchPlatformTransport(),
        aiStreamTransport: createFetchAiStreamTransport(),
        csrfToken: () => csrf.current,
        onSessionChange: s => {
          csrf.current = s.csrfToken;
          setSubmissionDraftPrincipal(s.user?.id ?? null);
          setSession({ user: s.user, permissions: s.permissions });
        },
      }),
    [],
  );

  const recheck = useSessionRecheck(platform, true);
  const masked = recheck !== 'ready';

  useEffect(() => {
    let alive = true;
    let settled = false;
    setMetaFailed(false);
    const timer = window.setTimeout(() => {
      if (alive && !settled) setMetaFailed(true);
    }, 12_000);
    platform
      .meta()
      .then(m => {
        if (!m?.capabilities) throw new Error('Missing platform capabilities');
        settled = true;
        if (alive) {
          setMeta(m);
          setMetaFailed(false);
        }
      })
      .catch(() => {
        settled = true;
        if (alive) setMetaFailed(true);
      })
      .finally(() => {
        window.clearTimeout(timer);
      });
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [platform, metaRetry]);

  if (!session || recheck === 'failed') {
    return recheck === 'failed' ? (
      <button className="panel m-4 p-4" onClick={() => location.reload()}>
        {tx('Session unavailable. Retry', 'نشست در دسترس نیست. تلاش مجدد')}
      </button>
    ) : (
      <p role="status" className="p-4">
        {tx('Checking session…', 'بررسی نشست…')}
      </p>
    );
  }

  const { user, permissions } = session;
  const shared = { user, permissions, platform, navigate, platformMeta: meta };
  const route = path.replace(/^\/dashboard/, '').replace(/^\/management/, '/workspaces');
  const tab = route.split('/')[2] || 'overview';
  const zone = ({ quality: 'queue', users: 'access', audit: 'tools', reports: 'overview' } as Record<string, string>)[tab] || tab;
  const staff = hasStudioAccess(permissions);
  const person = route.match(/^\/directory\/(\d+)$/);
  const horseRoute = route.match(/^\/(claim|pairing|documents|genetics|care|evidence)\/([1-9]\d{0,14})$/);
  const sport = route.startsWith('/sport');
  const eventId = route.match(/^\/sport\/events\/([1-9]\d*)$/)?.[1];
  const showAccountGate = !user && route !== '/coverage' && route !== '/market' && !sport && !person && route !== '/directory';

  const content =
    route === '/coverage' ? (
      <Coverage platform={platform} />
    ) : route === '/market' ? (
      <Market {...shared} />
    ) : route.startsWith('/sport/sources') ? (
      <Archive platform={platform} raceId={route.split('/')[3]} key={route} />
    ) : sport ? (
      <>
        {route === '/sport/rankings' && (
          <p className="mh-desk-callout" role="note">
            {tx(
              'Choose an event for recorded placings. No cross-discipline or official season ranking is inferred.',
              'برای مشاهده مقام‌های ثبت‌شده رویداد را انتخاب کنید. رتبه رسمی فصل یا بین رشته‌ها محاسبه نشده است.',
            )}
          </p>
        )}
        <Competitions
          {...shared}
          initialId={eventId ? Number(eventId) : undefined}
          onSelect={id => go(id ? `/sport/events/${id}` : '/sport/events')}
        />
      </>
    ) : person ? (
      <HeritageDirectoryPersonPage {...shared} key={person[1]} personId={Number(person[1])} />
    ) : route === '/directory' ? (
      <HeritageDirectoryPage {...shared} />
    ) : !user ? (
      <HeritageAuthPage modern {...shared} authNotice={notice} setAuthNotice={setNotice} />
    ) : !meta && (horseRoute || route === '/requests' || route === '/requests/submit' || route === '/admin/catalogue') ? (
      metaFailed ? (
        <button onClick={() => setMetaRetry(r => r + 1)}>
          {tx('Could not check registry availability. Retry', 'وضعیت سامانه ثبت در دسترس نیست. تلاش دوباره')}
        </button>
      ) : (
        <p role="status">{tx('Checking registry availability…', 'بررسی وضعیت سامانه ثبت…')}</p>
      )
    ) : horseRoute ? (
      <HorseDesk {...shared} id={Number(horseRoute[2])} section={horseRoute[1]} key={route} />
    ) : route === '/workspaces' ? (
      <HeritageWorkspacesPage {...shared} />
    ) : route === '/directory/claims' ? (
      <HeritageProfileWorkbench personId={null} platform={platform} />
    ) : route.startsWith('/services') ? (
      <HeritageServiceRequestsPage {...shared} route={route} />
    ) : route === '/requests/submit' ? (
      <HorseSubmissionPage {...shared} />
    ) : route === '/requests' || (staff && route === '/admin/catalogue') ? (
      <RegistryDeskPage {...shared} initialHorseId={horseId} />
    ) : route === '/admin/editor' && permissions.includes('content.manage') ? (
      <HeritageEditorialStudioPage {...shared} />
    ) : route.startsWith('/admin') ? (
      staff ? (
        <AdminStudioPage
          {...shared}
          user={user}
          initialZone={zone}
          initialHorseId={horseId}
          onZoneChange={z => go('/admin/' + z)}
        />
      ) : (
        <p role="alert" className="p-4">
          {tx('Staff permission required.', 'مجوز مدیریت لازم است.')}
        </p>
      )
    ) : (
      <HeritageAuthPage modern {...shared} authNotice={notice} setAuthNotice={setNotice} />
    );

  const deskSection = route.startsWith('/sport/sources')
    ? 'archive'
    : sport
      ? 'sport'
      : route === '/market'
        ? 'market'
        : route.startsWith('/directory')
          ? 'directory'
          : route.startsWith('/admin')
            ? 'admin'
            : 'account';
  const showServicesNav = !showAccountGate && (route === '/market' || route.startsWith('/directory') || route === '/workspaces');
  const showToolbar = !showAccountGate && (Boolean(user) || sport || showServicesNav);

  return (
    <I18nProvider locale={lang}>
      <WorkbenchHref.Provider value={href}>
        {masked && (
          <p role="status" className="p-4">
            {tx('Checking session…', 'بررسی نشست…')}
          </p>
        )}
        <div
          hidden={masked}
          inert={masked}
          className="mh-desk thin-scroll h-full overflow-auto"
          data-desk-section={deskSection}
          key={JSON.stringify([user?.id, permissions])}
        >
          {showToolbar && (
            <div className="mh-desk-toolbar">
              {sport && (
                <nav className="mh-desk-subnav mh-desk-subnav--sport" aria-label={tx('Competitions', 'مسابقات')}>
                  <a href="#/sport/events" aria-current={!route.startsWith('/sport/sources') && route !== '/sport/rankings' ? 'page' : undefined}>
                    {tx('Events and results', 'رویدادها و نتایج')}
                  </a>
                  <a href="#/sport/rankings" aria-current={route === '/sport/rankings' ? 'page' : undefined}>
                    {tx('Event rankings', 'رتبه‌های رویداد')}
                  </a>
                  <a href="#/sport/sources" aria-current={route.startsWith('/sport/sources') ? 'page' : undefined}>
                    {tx('Racing archive', 'آرشیو اسب‌دوانی')}
                  </a>
                </nav>
              )}
              {showServicesNav && (
                <nav className="mh-desk-subnav mh-desk-subnav--services" aria-label={tx('Services & market', 'خدمات و بازار')}>
                  <a href="#/services" aria-current={route.startsWith('/directory') ? 'page' : undefined}>
                    {tx('Directory', 'فهرست خدمات')}
                  </a>
                  <a href="#/services/market" aria-current={route === '/market' ? 'page' : undefined}>
                    {tx('Marketplace', 'بازار')}
                  </a>
                  <a href="#/services/farm" aria-current={route === '/workspaces' ? 'page' : undefined}>
                    {tx('Farm', 'مزرعه')}
                  </a>
                  <a href="#/services/process">{tx('Trust and process', 'اعتماد و روند')}</a>
                </nav>
              )}
              <nav className={`mh-account-nav${!user ? ' is-guest' : ''}`} aria-label={tx('Account', 'حساب کاربری')}>
                <a className="mh-account-primary" href="#/dashboard" aria-current={route === '' || route === '/' ? 'page' : undefined}>
                  {user?.display_name || tx('Sign in', 'ورود')}
                </a>
                {user && (
                  <>
                    <a href="#/dashboard/workspaces" aria-current={route === '/workspaces' ? 'page' : undefined}>
                      {tx('Workspaces', 'فضاهای کاری')}
                    </a>
                    <a href="#/dashboard/requests" aria-current={route === '/requests' ? 'page' : undefined}>
                      {tx('Registry requests', 'درخواست‌های ثبت')}
                    </a>
                    {permissions.includes('change.create') && (
                      <a href="#/horses/register" aria-current={route === '/requests/submit' ? 'page' : undefined}>
                        {tx('Register a horse', 'ثبت اسب')}
                      </a>
                    )}
                    <a href="#/dashboard/services" aria-current={route.startsWith('/services') ? 'page' : undefined}>
                      {tx('Services', 'خدمات')}
                    </a>
                    <a href="#/dashboard/directory/claims" aria-current={route === '/directory/claims' ? 'page' : undefined}>
                      {tx('Claims', 'ادعاها')}
                    </a>
                    {staff && (
                      <a href="#/admin" aria-current={route.startsWith('/admin') ? 'page' : undefined}>
                        {tx('Administration', 'مدیریت')}
                      </a>
                    )}
                  </>
                )}
              </nav>
            </div>
          )}
          {content}
        </div>
      </WorkbenchHref.Provider>
    </I18nProvider>
  );
}
