// DEP-04: without a required variable the server exits with a clear message.
const REQUIRED = ["API_URL"];

const missing = REQUIRED.filter((name) => !process.env[name]);
if (missing.length > 0) {
  console.error(`Configuration error: ${missing.join(", ")} is not set (see .env.example)`);
  process.exit(1);
}

export {};
