import { createHash, randomBytes } from 'crypto';

/** Token aleatorio para enlaces de correo. Al usuario va el token; a la base, solo su hash. */
export function newOneTimeToken() {
  const token = randomBytes(32).toString('base64url');
  return { token, tokenHash: hashToken(token) };
}

export function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export const BCRYPT_ROUNDS = 10;
