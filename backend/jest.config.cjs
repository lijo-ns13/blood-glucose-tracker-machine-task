module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/tests/**/*.jest.ts'],
  setupFiles: ['<rootDir>/tests/jest.setup.cjs'],
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.jest.json' }],
  },
};
