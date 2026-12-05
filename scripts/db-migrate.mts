import { migrateDatabase, run } from './db-config.mts';

await run(migrateDatabase);
