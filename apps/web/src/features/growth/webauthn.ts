"use client";

/** Browser side of WebAuthn: JSON options (base64url) -> navigator.credentials -> JSON the API verifies. */
const dec = (s: string): ArrayBuffer => {
  const b = atob(
    s
      .replace(/-/g, "+")
      .replace(/_/g, "/")
      .padEnd(Math.ceil(s.length / 4) * 4, "="),
  );
  return Uint8Array.from(b, (c) => c.charCodeAt(0)).buffer;
};
const enc = (buf: ArrayBuffer | null): string | undefined => {
  if (!buf) return undefined;
  let s = "";
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

export const passkeysSupported = (): boolean =>
  typeof window !== "undefined" && !!window.PublicKeyCredential && !!navigator.credentials;

type Opts = Record<string, unknown>;
const ids = (list: unknown) =>
  Array.isArray(list) ? list.map((c: { id: string }) => ({ ...c, id: dec(c.id) })) : [];

export async function createPasskey(options: Opts): Promise<Record<string, unknown>> {
  const o = options as { challenge: string; user: { id: string } & Opts; excludeCredentials?: unknown };
  const cred = (await navigator.credentials.create({
    publicKey: {
      ...o,
      challenge: dec(o.challenge),
      user: { ...o.user, id: dec(o.user.id) },
      excludeCredentials: ids(o.excludeCredentials),
    } as unknown as PublicKeyCredentialCreationOptions,
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error("cancelled");
  const r = cred.response as AuthenticatorAttestationResponse;
  return {
    id: cred.id,
    rawId: enc(cred.rawId),
    type: cred.type,
    response: { clientDataJSON: enc(r.clientDataJSON), attestationObject: enc(r.attestationObject) },
  };
}

export async function getPasskey(options: Opts): Promise<Record<string, unknown>> {
  const o = options as { challenge: string; allowCredentials?: unknown };
  const cred = (await navigator.credentials.get({
    publicKey: {
      ...o,
      challenge: dec(o.challenge),
      allowCredentials: ids(o.allowCredentials),
    } as unknown as PublicKeyCredentialRequestOptions,
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error("cancelled");
  const r = cred.response as AuthenticatorAssertionResponse;
  return {
    id: cred.id,
    rawId: enc(cred.rawId),
    type: cred.type,
    response: {
      clientDataJSON: enc(r.clientDataJSON),
      authenticatorData: enc(r.authenticatorData),
      signature: enc(r.signature),
    },
  };
}
