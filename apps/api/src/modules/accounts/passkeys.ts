import {
  createHash,
  createPublicKey,
  type JsonWebKey,
  type KeyObject,
  randomBytes,
  verify,
} from "node:crypto";
import { decodeCbor, decodeCborAt } from "./cbor";

/** WebAuthn relying party settings. */
export interface RelyingParty {
  id: string;
  name: string;
  origins: string[];
}

const b64u = (b: Buffer | Uint8Array) => Buffer.from(b).toString("base64url");
export const newChallenge = (): string => b64u(randomBytes(32));

export class PasskeyError extends Error {}

function originAllowed(origin: string, rp: RelyingParty): boolean {
  if (rp.origins.includes(origin)) return true;
  // local development: any port on localhost when the rp id is localhost
  return rp.id === "localhost" && /^http:\/\/localhost(:\d+)?$/.test(origin);
}

function checkClientData(json: Buffer, type: string, challenge: string, rp: RelyingParty): void {
  let c: { type?: string; challenge?: string; origin?: string };
  try {
    c = JSON.parse(json.toString("utf8"));
  } catch {
    throw new PasskeyError("clientData");
  }
  if (c.type !== type) throw new PasskeyError("type");
  if (c.challenge !== challenge) throw new PasskeyError("challenge");
  if (!c.origin || !originAllowed(c.origin, rp)) throw new PasskeyError("origin");
}

function checkRpHash(authData: Buffer, rp: RelyingParty): void {
  const want = createHash("sha256").update(rp.id).digest();
  if (authData.length < 37 || !authData.subarray(0, 32).equals(want)) throw new PasskeyError("rpIdHash");
  if (!((authData[32] as number) & 0x01)) throw new PasskeyError("user presence");
}

/** COSE key (EC2 / ES256 or RSA / RS256) -> SPKI DER. */
function coseToSpki(m: Map<unknown, unknown>): { spki: Buffer; alg: number } {
  const kty = m.get(1);
  const alg = Number(m.get(3));
  let jwk: JsonWebKey;
  if (kty === 2 && alg === -7 && m.get(-1) === 1) {
    jwk = { kty: "EC", crv: "P-256", x: b64u(m.get(-2) as Buffer), y: b64u(m.get(-3) as Buffer) };
  } else if (kty === 3 && alg === -257) {
    jwk = { kty: "RSA", n: b64u(m.get(-1) as Buffer), e: b64u(m.get(-2) as Buffer) };
  } else throw new PasskeyError("unsupported key");
  const key = createPublicKey({ key: jwk, format: "jwk" });
  return { spki: key.export({ type: "spki", format: "der" }) as Buffer, alg };
}

export interface RegisteredCredential {
  credentialId: string;
  publicKey: string;
  alg: number;
  signCount: number;
}

/** Verifies a registration response (attestation "none" / self: the key itself is what we keep). */
export function verifyRegistration(
  cred: { id?: unknown; response?: { clientDataJSON?: unknown; attestationObject?: unknown } },
  challenge: string,
  rp: RelyingParty,
): RegisteredCredential {
  const r = cred.response;
  if (
    typeof cred.id !== "string" ||
    typeof r?.clientDataJSON !== "string" ||
    typeof r?.attestationObject !== "string"
  )
    throw new PasskeyError("shape");
  checkClientData(Buffer.from(r.clientDataJSON, "base64url"), "webauthn.create", challenge, rp);
  let att: unknown;
  try {
    att = decodeCbor(Buffer.from(r.attestationObject, "base64url"));
  } catch {
    throw new PasskeyError("attestation");
  }
  const authData = att instanceof Map ? att.get("authData") : null;
  if (!Buffer.isBuffer(authData)) throw new PasskeyError("authData");
  checkRpHash(authData, rp);
  if (!((authData[32] as number) & 0x40)) throw new PasskeyError("no credential data");
  const signCount = authData.readUInt32BE(33);
  const idLen = authData.readUInt16BE(53);
  const credId = authData.subarray(55, 55 + idLen);
  if (b64u(credId) !== cred.id) throw new PasskeyError("credential id");
  let cose: Map<unknown, unknown>;
  try {
    const k = decodeCborAt(authData, 55 + idLen).value;
    if (!(k instanceof Map)) throw new Error("not a map");
    cose = k;
  } catch {
    throw new PasskeyError("cose");
  }
  const { spki, alg } = coseToSpki(cose);
  return { credentialId: cred.id, publicKey: b64u(spki), alg, signCount };
}

/** Verifies an assertion against a stored key; returns the new signature counter. */
export function verifyAssertion(
  cred: { response?: { clientDataJSON?: unknown; authenticatorData?: unknown; signature?: unknown } },
  stored: { publicKey: string; signCount: number },
  challenge: string,
  rp: RelyingParty,
): number {
  const r = cred.response;
  if (
    typeof r?.clientDataJSON !== "string" ||
    typeof r?.authenticatorData !== "string" ||
    typeof r?.signature !== "string"
  )
    throw new PasskeyError("shape");
  const clientData = Buffer.from(r.clientDataJSON, "base64url");
  checkClientData(clientData, "webauthn.get", challenge, rp);
  const authData = Buffer.from(r.authenticatorData, "base64url");
  checkRpHash(authData, rp);
  const key: KeyObject = createPublicKey({
    key: Buffer.from(stored.publicKey, "base64url"),
    format: "der",
    type: "spki",
  });
  const data = Buffer.concat([authData, createHash("sha256").update(clientData).digest()]);
  if (!verify("sha256", data, key, Buffer.from(r.signature, "base64url")))
    throw new PasskeyError("signature");
  const count = authData.readUInt32BE(33);
  // a counter that does not move forward means a cloned authenticator (0 = the authenticator has no counter)
  if ((count !== 0 || stored.signCount !== 0) && count <= stored.signCount) throw new PasskeyError("counter");
  return count;
}
