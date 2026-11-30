'use strict';
/* Local try-out with an in-memory database (nothing is kept when it stops): npm run dev */
const { newDb } = require('pg-mem');
const { createApp, migrate } = require('./app');
(async () => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'dev-only-secret-change-me-0123456789abcdef';
  process.env.ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'Admin';
  process.env.ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin1!';
  const { Pool } = newDb().adapters.createPg(); const pool = new Pool();
  await migrate(pool);
  const port = Number(process.env.PORT) || 3000;
  createApp(pool).listen(port, () => console.log(`Dev server on http://localhost:${port}  (sign in as ${process.env.ADMIN_USERNAME} / ${process.env.ADMIN_PASSWORD})`));
})().catch(e => { console.error(e); process.exit(1); });
