import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// DATABASE_URL is only needed for migrate/seed/studio. `prisma generate` (run on npm install)
// works without it, so installing before creating server/.env doesn't fail.
const url = process.env.DATABASE_URL;

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  ...(url && { datasource: { url } }),
});
