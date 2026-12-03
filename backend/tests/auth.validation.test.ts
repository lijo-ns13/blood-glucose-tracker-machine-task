import { describe, expect, it } from 'vitest';
import { loginSchema, registerSchema } from '../src/modules/auth/dto/auth.validation';

describe('authentication validation', () => {
  it('normalizes and accepts valid registration input', () => {
    const result = registerSchema.safeParse({
      body: {
        name: '  Demo   User  ',
        email: '  Demo@Example.COM ',
        password: 'StrongPassword123',
      },
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.body.name).toBe('Demo User');
      expect(result.data.body.email).toBe('demo@example.com');
    }
  });

  it('rejects invalid registration email and short password', () => {
    const result = registerSchema.safeParse({
      body: {
        name: 'Demo',
        email: 'not-an-email',
        password: 'short',
      },
    });

    expect(result.success).toBe(false);
  });

  it('normalizes login email', () => {
    const result = loginSchema.safeParse({
      body: {
        email: ' Demo@Example.COM ',
        password: 'StrongPassword123',
      },
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.body.email).toBe('demo@example.com');
    }
  });
});
