import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { config } from "../config";

/*
 * For secrets the app must read again, such as the password of the mail
 * server: AES-256-GCM with a key derived from AUTH_SECRET, so a copy of the
 * database alone does not reveal them.
 */
const IV = 12;
const TAG = 16;
const key = () => Buffer.from(hkdfSync("sha256", config().AUTH_SECRET, "", "membership stored secrets", 32));

export function encrypt(text: string): string {
  const iv = randomBytes(IV);
  const cipher = createCipheriv("aes-256-gcm", key(), iv, { authTagLength: TAG });
  const data = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}

/** Null when AUTH_SECRET has changed since, or the value is damaged. */
export function decrypt(value: string): string | null {
  const bytes = Buffer.from(value, "base64");
  try {
    const decipher = createDecipheriv("aes-256-gcm", key(), bytes.subarray(0, IV), { authTagLength: TAG });
    decipher.setAuthTag(bytes.subarray(IV, IV + TAG));
    return Buffer.concat([decipher.update(bytes.subarray(IV + TAG)), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
