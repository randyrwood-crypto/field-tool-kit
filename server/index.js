'use strict';
const { Pool } = require('pg');
const { createApp, migrate } = require('./app');

(async () => {
  if (!process.env.DATABASE_URL) { console.error('DATABASE_URL is not set.'); process.exit(1); }
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : undefined, max: 10 });
  await migrate(pool);
  const app = createApp(pool);
  const port = Number(process.env.PORT) || 3000;
  app.listen(port, () => console.log(`Field Tool Kit listening on ${port}`));
})().catch(e => { console.error(e); process.exit(1); });
