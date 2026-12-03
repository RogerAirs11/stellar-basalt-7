import { atlasHtml as html, atlasCss as css, atlasClient as client } from './atlas-assets';
import schema from './schema-snapshot.json';

export const DATABASE_ATLAS_PATH = '/research/database-atlas';
// Immutable serialization is shared across requests; no per-resource re-stringify.
const schemaJson = JSON.stringify(schema);

/** Row-free static reference. Deliberately runs before database resolution.
 * An unlisted URL is NOT authentication. Only reviewed structural metadata is
 * bundled here: no records, runtime introspection or arbitrary SQL endpoint.
 */
export function databaseAtlasResponse(request: Request): Response | null {
  const path = new URL(request.url).pathname;
  if (path !== DATABASE_ATLAS_PATH && !path.startsWith(DATABASE_ATLAS_PATH + '/')) return null;
  const resources: Record<string, [string, string]> = {
    '': [html, 'text/html; charset=utf-8'],
    '/': [html, 'text/html; charset=utf-8'],
    '/atlas.css': [css, 'text/css; charset=utf-8'],
    '/atlas.js': [client, 'text/javascript; charset=utf-8'],
    '/schema.json': [schemaJson, 'application/json; charset=utf-8'],
  };
  const key = path.slice(DATABASE_ATLAS_PATH.length);
  const resource = Object.hasOwn(resources, key) ? resources[key] : undefined;
  const headers = new Headers({
    'cache-control': 'private, no-cache',
    'x-robots-tag': 'noindex, nofollow, noarchive',
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
  });
  const head = request.method === 'HEAD';
  if (!['GET', 'HEAD'].includes(request.method)) {
    headers.set('allow', 'GET, HEAD');
    return new Response('Read-only schema reference', { status: 405, headers });
  }
  if (!resource) return new Response(head ? null : 'Schema reference resource not found', { status: 404, headers });
  headers.set('content-type', resource[1]);
  return new Response(head ? null : resource[0], { headers });
}
