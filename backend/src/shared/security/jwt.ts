import jwt, { SignOptions } from 'jsonwebtoken';
import { env } from '../../config/env';

export interface AccessTokenPayload {
  sub: string;
  type: 'access';
}

export function signAccessToken(userId: string): string {
  const options: SignOptions = {
    expiresIn: env.ACCESS_TOKEN_TTL as SignOptions['expiresIn'],
  };
  return jwt.sign({ sub: userId, type: 'access' } satisfies AccessTokenPayload, env.JWT_ACCESS_SECRET, options);
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as Partial<AccessTokenPayload>;
  if (!decoded || decoded.type !== 'access' || typeof decoded.sub !== 'string') {
    throw new Error('Invalid access token payload');
  }
  return { sub: decoded.sub, type: 'access' };
}
