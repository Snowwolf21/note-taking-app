import { existsSync } from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'prisma/config';

// Load Next.js .env.local file for the Prisma CLI, with Node's own loader: dotenv is not a dependency.
const envFile = path.join(process.cwd(), '.env.local');
if (existsSync(envFile)) process.loadEnvFile(envFile);

export default defineConfig({
  schema: path.join('prisma', 'schema.prisma'),
  migrations: {
    path: path.join('prisma', 'migrations'),
  },
  datasource: {
    url: process.env.DATABASE_URL || `file:${path.join(process.cwd(), 'prisma', 'dev.db')}`,
  },
});
