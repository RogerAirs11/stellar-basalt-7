'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  let snapshot = null;
  let selected = 'horses';
  const el = (tag, text, cls) => {
    const node = document.createElement(tag);
    if (text !== undefined && text !== null) node.textContent = String(text);
    if (cls) node.className = cls;
    return node;
  };
  const tableLink = (name, label) => {
    if (!snapshot.tables.some((table) => table.name === name)) return el('span', label || name);
    const button = el('button', label || name, 'relation-link');
    button.type = 'button';
    button.addEventListener('click', () => choose(name, true));
    return button;
  };
  const badge = (label, cls) => el('span', label, 'badge ' + (cls || ''));
  function choose(name, focus = false) {
    if (!snapshot.tables.some((table) => table.name === name)) return;
    selected = name;
    // A deep link is structural only; no row IDs or arbitrary SQL are accepted.
    history.replaceState(null, '', '#table/' + encodeURIComponent(name));
    renderList();
    renderDetail();
    if (focus) {
      const detail = $('table-detail');
      detail.tabIndex = -1;
      detail.focus({ preventScroll: true });
      detail.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    }
  }
  function renderList() {
    const query = $('search').value.trim().toLowerCase();
    const domain = $('domain').value;
    const filtered = snapshot.tables.filter((table) => (!domain || table.domain === domain) &&
      (!query || table.name.toLowerCase().includes(query) || table.columns.some((column) => column.name.toLowerCase().includes(query))));
    $('result-count').textContent = filtered.length + ' of ' + snapshot.tables.length + ' tables';
    const list = $('table-list');
    list.replaceChildren();
    if (!filtered.length) list.append(el('p', 'No matching tables. Try another column name or domain.', 'empty'));
    for (const table of filtered) {
      const button = el('button', table.name);
      button.type = 'button';
      button.setAttribute('aria-current', String(table.name === selected));
      button.append(el('small', table.columns.length + ' columns · ' + table.foreignKeys.length + ' FK column links'));
      button.addEventListener('click', () => choose(table.name));
      list.append(button);
    }
  }
  function renderDetail() {
    const table = snapshot.tables.find((candidate) => candidate.name === selected);
    const detail = $('table-detail');
    detail.replaceChildren();
    detail.append(el('span', table.domain.toUpperCase(), 'table-domain'), el('h3', table.name), el('p', table.description));
    const meta = el('div', null, 'table-meta');
    [table.columns.length + ' columns', table.foreignKeys.length + ' FK column links', table.indexes.length + ' indexes', table.virtual ? 'Virtual table' : 'Physical table'].forEach((label) => meta.append(el('span', label)));
    detail.append(meta, el('h4', 'COLUMNS'));
    const scroll = el('div', null, 'data-scroll');
    const grid = el('table', null, 'columns');
    const head = el('thead');
    const headings = el('tr');
    ['Column / key', 'Declared type', 'NOT NULL¹', 'Default²'].forEach((text) => { const th = el('th', text); th.scope = 'col'; headings.append(th); });
    head.append(headings); grid.append(head);
    const body = el('tbody');
    for (const column of table.columns) {
      const row = el('tr');
      const name = el('td'); name.append(el('code', column.name));
      if (column.primaryKeyOrder) name.append(badge('PK ' + column.primaryKeyOrder, 'pk'));
      if (table.foreignKeys.some((fk) => fk.from === column.name)) name.append(badge('FK'));
      row.append(name, el('td', column.type || '(untyped)'), el('td', column.notNull ? 'Yes' : 'No'), el('td', column.default === null ? '—' : column.default));
      body.append(row);
    }
    grid.append(body); scroll.append(grid); detail.append(scroll);
    detail.append(el('p', '¹ Declared NOT NULL flag, not an inferred statement about primary-key nullability. SQLite INTEGER PRIMARY KEY / rowid and composite keys have different semantics. ² — means no explicit default. Non-structural literals/expressions are omitted.', 'caption'));
    detail.append(el('h4', 'OUTGOING RELATIONSHIPS'));
    if (!table.foreignKeys.length) detail.append(el('p', 'No declared foreign keys. Non-FK application-level links may still exist.'));
    for (const fk of table.foreignKeys) {
      const row = el('div', null, 'relationship');
      row.append(el('span', fk.from + ' → '), tableLink(fk.table, fk.table + '.' + (fk.to || '[primary key]')));
      row.append(el('small', 'ON DELETE ' + fk.onDelete + ' · ON UPDATE ' + fk.onUpdate + ' · constraint ' + fk.id + ', column sequence ' + fk.sequence));
      detail.append(row);
    }
    detail.append(el('h4', 'INCOMING RELATIONSHIPS'));
    const incoming = snapshot.tables.flatMap((source) => source.foreignKeys.filter((fk) => fk.table === table.name).map((fk) => ({ source, fk })));
    if (!incoming.length) detail.append(el('p', 'No declared incoming foreign keys in the included scope.'));
    for (const { source, fk } of incoming) {
      const row = el('div', null, 'relationship');
      row.append(tableLink(source.name, source.name + '.' + fk.from), el('span', ' → ' + table.name + '.' + (fk.to || '[primary key]')));
      detail.append(row);
    }
    detail.append(el('h4', 'DECLARED INDEXES'));
    if (!table.indexes.length) detail.append(el('p', 'No separate indexes reported. INTEGER PRIMARY KEY may use the rowid B-tree; virtual-table indexing is engine-specific.'));
    for (const index of table.indexes) {
      const row = el('div', index.name, 'index-row');
      row.append(el('small', index.columns.join(', ') + ' · ' + (index.unique ? 'unique' : 'non-unique') + (index.partial ? ' · partial (predicate omitted)' : '') + ' · origin ' + index.origin));
      detail.append(row);
    }
  }
  $('print').addEventListener('click', () => window.print());
  $('search').addEventListener('input', () => snapshot && renderList());
  $('domain').addEventListener('change', () => snapshot && renderList());
  document.querySelectorAll('[data-table]').forEach((node) => {
    const activate = () => snapshot && choose(node.getAttribute('data-table'), true);
    node.addEventListener('click', activate);
    node.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); activate(); } });
  });
  window.addEventListener('hashchange', () => {
    if (!snapshot || !location.hash.startsWith('#table/')) return;
    try { choose(decodeURIComponent(location.hash.slice(7)), true); } catch { /* malformed anchors never become selectors or HTML */ }
  });
  $('csv').addEventListener('click', () => {
    if (!snapshot) return;
    const quote = (value) => '"' + String(value ?? '').replace(/^[=+@-]/, "'$&").replaceAll('"', '""') + '"';
    const rows = [['table', 'domain', 'column', 'declared_type', 'declared_not_null', 'primary_key_order', 'default', 'foreign_key_targets']];
    for (const table of snapshot.tables) for (const column of table.columns) rows.push([table.name, table.domain, column.name, column.type, column.notNull, column.primaryKeyOrder, column.default, table.foreignKeys.filter((fk) => fk.from === column.name).map((fk) => fk.table + '.' + (fk.to || '[PK]')).join('; ')]);
    const url = URL.createObjectURL(new Blob(['\ufeff' + rows.map((row) => row.map(quote).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    const link = el('a'); link.href = url; link.download = 'equine-registry-data-dictionary.csv'; document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  fetch('/research/database-atlas/schema.json', { credentials: 'omit', cache: 'no-cache' }).then((response) => {
    if (!response.ok) throw new Error('Schema snapshot unavailable');
    return response.json();
  }).then((data) => {
    if (data.formatVersion !== 1 || !Array.isArray(data.tables) || !data.tables.length) throw new Error('Unsupported schema snapshot');
    snapshot = data;
    const stats = [data.tables.length, data.tables.reduce((sum, table) => sum + table.columns.length, 0), data.tables.reduce((sum, table) => sum + table.foreignKeys.length, 0), data.domains.length];
    $('stats').querySelectorAll('strong').forEach((node, index) => { node.textContent = stats[index].toLocaleString('en-US'); });
    for (const domain of data.domains) { const option = el('option', domain); option.value = domain; $('domain').append(option); }
    $('captured').textContent = new Date(data.capturedAt).toISOString().replace('T', ' ').replace('.000Z', ' UTC');
    $('fingerprint').textContent = data.sha256;
    $('load-state').textContent = 'Versioned metadata loaded · ' + data.tables.length + ' tables · no live registry records queried.';
    $('excluded-count').textContent = '(' + data.excludedObjects.length + ')';
    $('excluded-list').textContent = data.excludedObjects.join(', ');
    $('csv').disabled = false;
    if (location.hash.startsWith('#table/')) {
      try { const target = decodeURIComponent(location.hash.slice(7)); if (data.tables.some((table) => table.name === target)) selected = target; } catch { /* keep safe default */ }
    }
    renderList(); renderDetail();
    if (location.hash.startsWith('#table/')) $('dictionary').scrollIntoView();
  }).catch(() => {
    $('load-state').textContent = 'The schema snapshot could not be loaded. Use the JSON download, or retry this page.';
    $('result-count').textContent = 'Snapshot unavailable';
    $('table-detail').replaceChildren(el('h3', 'The snapshot is unavailable.'), el('p', 'This page does not fall back to querying the live database. Please retry or use the JSON download.'));
  });
})();
