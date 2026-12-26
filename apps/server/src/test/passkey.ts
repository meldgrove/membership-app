import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { isoCBOR } from "@simplewebauthn/server/helpers";
import { getDb } from "../db/client";
import { passkeys } from "../db/schema";

const sha256 = (value: string | Buffer) => createHash("sha256").update(value).digest();

/** A passkey device in software: answers the server's questions like a browser would. */
export function createDevice() {
  const id = randomBytes(16);
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const { x, y } = publicKey.export({ format: "jwk" });
  // COSE: an ES256 key on the curve P-256.
  const cose = Buffer.from(
    isoCBOR.encode(
      new Map<number, number | Uint8Array>([
        [1, 2],
        [3, -7],
        [-1, 1],
        [-2, new Uint8Array(Buffer.from(x!, "base64url"))],
        [-3, new Uint8Array(Buffer.from(y!, "base64url"))],
      ]),
    ),
  );
  const credentialID = id.toString("base64url");
  const answer = (type: string, challenge: string, origin: string, response: object) => ({
    id: credentialID,
    rawId: credentialID,
    type: "public-key",
    clientExtensionResults: {},
    response: {
      clientDataJSON: Buffer.from(JSON.stringify({ type, challenge, origin })).toString("base64url"),
      ...response,
    },
  });
  const rpIdHash = sha256(new URL(process.env.APP_URL!).hostname);
  return {
    credentialID,
    /** The answer to a question for this passkey. */
    get(challenge: string, origin = process.env.APP_URL!) {
      // Flags: the person is present and verified; the counter stays 0.
      const authenticatorData = Buffer.concat([rpIdHash, Buffer.from([0x05, 0, 0, 0, 0])]);
      const { response, ...rest } = answer("webauthn.get", challenge, origin, {});
      const client = (response as { clientDataJSON: string }).clientDataJSON;
      const signed = Buffer.concat([authenticatorData, sha256(Buffer.from(client, "base64url"))]);
      return {
        ...rest,
        response: {
          clientDataJSON: client,
          authenticatorData: authenticatorData.toString("base64url"),
          signature: sign("sha256", signed, privateKey).toString("base64url"),
        },
      };
    },
    /** The answer to the question to create this passkey. */
    create(challenge: string) {
      const length = Buffer.alloc(2);
      length.writeUInt16BE(id.length);
      const authData = Buffer.concat([
        rpIdHash,
        Buffer.from([0x45, 0, 0, 0, 0]),
        Buffer.alloc(16),
        length,
        id,
        cose,
      ]);
      const attestation = new Map<string, unknown>([
        ["fmt", "none"],
        ["attStmt", new Map()],
        ["authData", new Uint8Array(authData)],
      ]);
      const attestationObject = Buffer.from(isoCBOR.encode(attestation as never)).toString("base64url");
      return answer("webauthn.create", challenge, process.env.APP_URL!, { attestationObject });
    },
    /** Puts the passkey into the database, as if it had been created before. */
    async save(userId: string, name = "Laptop") {
      const [row] = await getDb()
        .insert(passkeys)
        .values({
          userId,
          name,
          credentialID,
          publicKey: cose.toString("base64"),
          counter: 0,
          deviceType: "singleDevice",
          backedUp: false,
        })
        .returning();
      return row!;
    },
  };
}
