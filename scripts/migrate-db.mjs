import { config } from 'dotenv'
import { migratePostgres } from '../server/database.mjs'

config()
config({ path: '.env.migrate' })

const migrationConnectionString = process.env.PRAMAAN_MIGRATION_DATABASE_URL
if (!migrationConnectionString) {
  throw new Error('Set PRAMAAN_MIGRATION_DATABASE_URL in .env.migrate before running database migrations.')
}

await migratePostgres(migrationConnectionString)
console.log('[pramaan-db] Supabase schema migrations completed. Configure the runtime role before starting the API.')
