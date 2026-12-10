import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from 'node:crypto';
import { promisify } from 'node:util';

const scheme = 'scrypt';
const keyLength = 64;
const saltLength = 16;

const scrypt = promisify(scryptCallback) as unknown as (
  password: string,
  salt: Buffer,
  length: number,
) => Promise<Buffer>;

export async function hashPassword(plain: string): Promise<string> {
  const salt = randomBytes(saltLength);
  const key = await scrypt(plain, salt, keyLength);

  return `${scheme}$${salt.toString('base64url')}$${key.toString('base64url')}`;
}

export async function verifyPassword(
  plain: string,
  stored: string,
): Promise<boolean> {
  const [storedScheme, saltPart, keyPart] = stored.split('$');
  if (storedScheme !== scheme || !saltPart || !keyPart) return false;

  const expected = Buffer.from(keyPart, 'base64url');
  if (expected.length === 0) return false;

  const key = await scrypt(
    plain,
    Buffer.from(saltPart, 'base64url'),
    expected.length,
  );

  return key.length === expected.length && timingSafeEqual(key, expected);
}
