import { createAuthClient } from "better-auth/react";
import { emailOTPClient } from "better-auth/client/plugins";
import { passkeyClient } from "@better-auth/passkey/client";

/** Sign-in with a code or a passkey, sign-out and the person's passkeys (server: /api/auth). */
export const authClient = createAuthClient({
  basePath: "/api/auth",
  plugins: [emailOTPClient(), passkeyClient()],
});

export type AuthError = { status: number; code?: string; message?: string };

/** A failed call of the auth client, or of the browser when it was asked for a passkey. */
export class AuthFailure extends Error {
  constructor(override readonly cause: AuthError) {
    super(cause.message);
  }
}

export const passkeysSupported = () => "PublicKeyCredential" in window;

/** The browser reported it, not the server: the person closed the dialog, or it timed out. */
export function isCancelled(error: AuthError): boolean {
  return error.code === "AUTH_CANCELLED" || Boolean(error.code?.startsWith("ERROR_"));
}

/** A name for a new passkey that the person will recognize later. */
export function deviceName(userAgent = navigator.userAgent): string {
  const names = ["iPhone", "iPad", "Android", "Windows", "Mac", "Linux"];
  return names.find((name) => userAgent.includes(name)) ?? "";
}
