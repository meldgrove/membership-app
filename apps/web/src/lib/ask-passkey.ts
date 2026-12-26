import {
  startAuthentication,
  WebAuthnError,
  type PublicKeyCredentialRequestOptionsJSON,
} from "@simplewebauthn/browser";
import { api } from "@membership/client/api";
import { AuthFailure } from "./auth-client";

/** The browser asks for one of the person's passkeys, or for a certain one. The server checks the answer. */
export async function askPasskey(passkeyId?: string) {
  const optionsJSON = await api.post<PublicKeyCredentialRequestOptionsJSON>("/passkeys/challenge", {
    passkeyId,
  });
  try {
    return await startAuthentication({ optionsJSON });
  } catch (error) {
    // Cancelled, timed out, or no such passkey here: browsers do not say which.
    throw new AuthFailure({
      status: 400,
      code: error instanceof WebAuthnError ? error.code : "AUTH_CANCELLED",
    });
  }
}
