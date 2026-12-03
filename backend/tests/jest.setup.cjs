process.env.NODE_ENV = 'test';
process.env.PORT = '3000';
process.env.DATABASE_URL = 'postgresql://postgres:postgres@localhost:5432/sweety';
process.env.JWT_SECRET = 'jest-only-secret-that-is-at-least-32-characters';
process.env.JWT_EXPIRES_IN = '1h';
process.env.BCRYPT_SALT_ROUNDS = '4';
process.env.CLIENT_URL = 'http://localhost:5173';
