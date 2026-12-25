/** Settings of every test process. Integration tests use the database of compose.dev.yaml. */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://membership:membership@localhost:55492/membership_test";

process.env.NODE_ENV = "test";
process.env.DATABASE_URL = TEST_DATABASE_URL;
process.env.APP_URL = "http://localhost:5180";
process.env.ADMIN_URL = "http://admin.localhost:5181";
process.env.AUTH_SECRET = "test-secret-test-secret-test-secret-1234";
process.env.SMTP_URL = "smtp://localhost:1055";
process.env.MAIL_FROM = "Community <community@example.org>";
process.env.TIME_ZONE = "Europe/Berlin";
process.env.LOG_LEVEL = "silent";
