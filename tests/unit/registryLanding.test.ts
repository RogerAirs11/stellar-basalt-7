import { expect, it } from 'vitest';
import { registryLanding } from '../../src/web/registryLanding';
import { serializeRegistryUrlState, emptyRegistryUrlState } from '../../src/frontend-kit/registryUrlState';

it('preserves complete public searches that cannot survive quick search handover', () => {
  const state = emptyRegistryUrlState();
  for (const key of Object.keys(state.advanced)) {
    const url = serializeRegistryUrlState({advanced:{...state.advanced, [key]:key.startsWith('year')?'2001':'123'}});
    expect(registryLanding('modern-horse','/browse',url.slice(7))).toBe('heritage');
  }
  for (const search of ['?offset=25','?sort=year','?dir=asc','?q=اسب&mode=registry','?breed=Arabian','?isSport=1','?lifecycle=active','?hasSportCard=1']) {
    expect(registryLanding('modern-horse','/browse',search)).toBe('heritage');
    expect(registryLanding('fei-classic','/browse',search)).toBe('fei-classic');
  }
});

it('keeps Modern for quick search, profiles and home but preserves stats and person links', () => {
  for (const path of ['/','/horse/5876','/browse']) {
    expect(registryLanding('modern-horse',path,'?q=اسب&mode=smart&ignored=x')).toBe('modern-horse');
  }
  for (const path of ['/stats','/person/12']) expect(registryLanding('modern-horse',path,'')).toBe('heritage');
});
