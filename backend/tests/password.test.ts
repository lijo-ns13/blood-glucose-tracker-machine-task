import { describe, expect, it } from 'vitest';
import { comparePassword, hashPassword } from '../src/modules/auth/utils/password';

describe('password utilities', () => {
  it('hashes passwords without storing plaintext', async () => {
    const password = 'StrongPassword123';
    const hash = await hashPassword(password);

    expect(hash).not.toBe(password);
    expect(hash).toMatch(/^\$2[aby]\$/);
  });

  it('compares matching and mismatching passwords', async () => {
    const password = 'StrongPassword123';
    const hash = await hashPassword(password);

    await expect(comparePassword(password, hash)).resolves.toBe(true);
    await expect(comparePassword('WrongPassword123', hash)).resolves.toBe(false);
  });
});
