import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

// Exercise the actual TSX. Replace only the resource boundary and unrelated panels;
// server rendering here is not browser or live API qualification.
export function auditRetroRecords() {
  const pages = 'src/web/frontends/retro-astra/transplant/pages/';
  const read = file => readFileSync(`${pages}${file}.tsx`, 'utf8');
  assert.match(read('Profile'), /<RecordModules\s+horseId=/);
  assert.match(read('PlatformDesk'), /<CompetitionDesk\b/);
  assert.match(read('ReadDesks'), /COMPETITION_DISCIPLINES\.map/);
  for (const file of ['Profile', 'PlatformDesk', 'ReadDesks', 'RecordModules']) {
    assert.doesNotMatch(read(file), /row\.placing\b/);
  }
  const ok = data => ({ error: null, data });
  const data = {
    competitions: ok({ results: [
      { id: 1, placement: 73, placing: 'incorrect', competition_name: 'Spring Cup' },
      { id: 2, is_withdrawn: 1, placement: 999 },
    ] }),
    genetics: ok({ tests: [{ id: 3, test_type: 'Fixture test', result: 'Fixture result' }] }),
    breedings: ok({ as_sire: [{ id: 4, foal_id: 823, foal_name: 'Fixture foal' }],
      as_dam: [{ id: 5, foal_id: null, foal_name: 'Unlinked foal' }], birth_record: null }),
  };
  const stub = () => null;
  const dependencies = {
    '../../../../../frontend-kit': {
      HorseMediaPanel: stub, AccountSecuritySessionNotice: stub, usePrincipalScope: () => 'anonymous',
      useDomainResource: () => ({ state: { phase: 'ready', data }, retry: stub }),
    },
    '../HorseDbAdapter': { useHorseDbAdapter: () => ({ runtime: { platform: { modules: {
      registryExtras: { certificateUrl: () => '/extract' },
    } } } }) },
    '../preferences/PreferencesProvider': { usePreferences: () => ({ language: 'en', n: String }) },
    '../components/ui': { Button: stub, EmptyState: stub },
    '../components/DeskFeedback': { DeskResourceNotice: stub },
    'react/jsx-runtime': createRequire(import.meta.url)('react/jsx-runtime'),
  };
  const { outputText } = ts.transpileModule(read('RecordModules'), {
    fileName: 'RecordModules.tsx',
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  });
  const compiled = {};
  new Function('exports', 'require', outputText)(compiled, name => {
    assert.ok(Object.hasOwn(dependencies, name), `Unexpected Retro import: ${name}`);
    return dependencies[name];
  });
  const render = () => renderToStaticMarkup(createElement(compiled.RecordModules, { horseId: 17 }));
  const html = render();
  assert.match(html, /Spring Cup<\/td><td>73<\/td>/);
  assert.match(html, /<td>Withdrawn<\/td>/);
  assert.match(html, /Fixture test<\/td><td dir="auto">Fixture result/);
  assert.match(html, /href="#\/horses\/823">Fixture foal<\/a>/);
  assert.doesNotMatch(html, /incorrect|999|Unlinked foal|horses\/null/);
  data.genetics.error = 'Unavailable';
  const partial = render();
  assert.match(partial, /role="alert"/);
  assert.doesNotMatch(partial, /Fixture result/);
  assert.match(partial, /Fixture foal/);
}
