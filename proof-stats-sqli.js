const knex = require('knex')({ client: 'pg' });

const field = "error.Error') UNION SELECT null,null --";
const normalizedKey = field === 'error.Error.keyword' ? 'error.Error' : field;
const [root, ...nested] = normalizedKey.split('.');

const q = knex('granules')
  .select(knex.raw(`${root} ->> '${nested.join('.')}' as aggregatedfield`))
  .count('* as count')
  .groupBy('aggregatedfield');

console.log(q.toSQL().sql);
