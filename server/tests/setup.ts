// Runs before every test file: point the app at the test database.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/blogsphere_test';
process.env.JWT_ACCESS_SECRET = 'test-secret-test-secret-test-secret-1234';
process.env.ENABLE_SCHEDULER = 'false';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.API_URL = 'http://localhost:4000';
delete process.env.CLOUDINARY_CLOUD_NAME;
delete process.env.SMTP_HOST;
delete process.env.GOOGLE_CLIENT_ID;
