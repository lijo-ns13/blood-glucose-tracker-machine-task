import jwt, { type JwtPayload, type SignOptions } from 'jsonwebtoken';
import { env } from '../../../config/env';

export function signAccessToken(userId: string): string {
  const options: SignOptions = {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
  };
  return jwt.sign({ sub: userId }, env.JWT_SECRET, options);
}

export function verifyAccessToken(token: string): string {
  const payload = jwt.verify(token, env.JWT_SECRET) as JwtPayload;
  if (typeof payload.sub !== 'string') {
    throw new Error('Invalid token subject');
  }
  return payload.sub;
}
