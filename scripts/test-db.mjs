import { randomUUID } from 'node:crypto';
import 'dotenv/config';
import mongoose from 'mongoose';

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error({ operation: 'database.test', code: 'CONFIG_MISSING', correlationId: randomUUID() });
    process.exit(1);
  }

  try {
    await mongoose.connect(uri, { bufferCommands: false });
    await mongoose.connection.close();
    console.log('OK: Database connection succeeded');
  } catch {
    console.error({ operation: 'database.test', code: 'CONNECTION_FAILED', correlationId: randomUUID() });
    try { await mongoose.connection.close(); } catch {}
    process.exit(1);
  }
}

main();
