"use client";

/** Lazy loaders for Google Identity Services and Sign in with Apple JS. Only called when the owner enabled the provider. */
function script(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("script"));
    document.head.appendChild(s);
  });
}

interface GoogleId {
  initialize(o: {
    client_id: string;
    nonce: string;
    callback: (r: { credential: string }) => void;
    use_fedcm_for_prompt?: boolean;
  }): void;
  renderButton(el: HTMLElement, o: Record<string, unknown>): void;
}
interface AppleAuth {
  init(o: Record<string, unknown>): void;
  signIn(): Promise<{ authorization: { id_token: string } }>;
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
    AppleID?: { auth: AppleAuth };
  }
}

const randomNonce = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

export async function renderGoogleButton(
  el: HTMLElement,
  clientId: string,
  locale: string,
  onToken: (idToken: string, nonce: string) => void,
) {
  await script("https://accounts.google.com/gsi/client");
  const g = window.google?.accounts.id;
  if (!g) throw new Error("google");
  const nonce = randomNonce();
  g.initialize({ client_id: clientId, nonce, callback: (r) => onToken(r.credential, nonce) });
  g.renderButton(el, {
    type: "standard",
    theme: "outline",
    size: "large",
    text: "continue_with",
    shape: "pill",
    locale,
    width: Math.min(el.clientWidth || 320, 400),
  });
}

export async function appleSignIn(clientId: string): Promise<{ idToken: string; nonce: string }> {
  await script("https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js");
  const a = window.AppleID?.auth;
  if (!a) throw new Error("apple");
  const nonce = randomNonce();
  a.init({ clientId, scope: "email", redirectURI: location.origin, usePopup: true, nonce });
  const r = await a.signIn();
  return { idToken: r.authorization.id_token, nonce };
}
