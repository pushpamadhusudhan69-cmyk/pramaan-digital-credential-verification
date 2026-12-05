import 'dotenv/config'
import { createPostgresDatabase } from '../server/database.mjs'

const connectionString = process.env.PRAMAAN_DATABASE_URL
if (!connectionString) {
  throw new Error('Set PRAMAAN_DATABASE_URL in your local .env file before verifying PostgreSQL.')
}

const database = await createPostgresDatabase(connectionString)
try {
  const health = await database.health()
  console.log(`[pramaan-db] ${health.database} connection and runtime RLS role verified.`)
} finally {
  await database.close()
}
