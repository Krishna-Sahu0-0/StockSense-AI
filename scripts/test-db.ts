import { connectToDatabase } from "../database/mongoose";

async function main() {
  try {
    await connectToDatabase();
    // If connectToDatabase resolves without throwing, connection is OK
    console.log("OK: Database connection succeeded");
    process.exit(0);
  } catch {
    // connectToDatabase already logged a safe diagnostic.
    process.exit(1);
  }
}

main();
