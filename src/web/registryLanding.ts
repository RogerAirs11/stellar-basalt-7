import { parseHorseDbRoute } from '../frontend-kit/routes';
import { parseRegistryUrlState, serializeRegistryUrlState } from '../frontend-kit/registryUrlState';

/** Modern quick search can only reproduce q. Keep structured links in the
 * host that owns their complete query contract. Never copy arbitrary query
 * parameters into the standalone app or change the saved UI for a deep link. */
export function registryLanding(preference: string, path: string, search: string): string {
  if (preference !== 'modern-horse') return preference;
  const route = parseHorseDbRoute(path);
  if (route.kind === 'stats' || route.kind === 'person') return 'heritage';
  if (route.kind !== 'browse' || !search) return preference;
  const state = parseRegistryUrlState(search);
  if (state.mode === 'registry') return 'heritage';
  const structured = serializeRegistryUrlState({ ...state, q: '', mode: null });
  return structured === '/browse' ? preference : 'heritage';
}
