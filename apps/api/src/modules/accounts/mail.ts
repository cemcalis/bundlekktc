import * as net from "node:net";
import * as tls from "node:tls";

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}
export interface MailTransport {
  readonly kind: "smtp" | "dev" | "memory";
  send(msg: MailMessage): Promise<void>;
}

/** Test transport: keeps every message. */
export function memoryMail(): MailTransport & { outbox: MailMessage[] } {
  const outbox: MailMessage[] = [];
  return {
    kind: "memory",
    outbox,
    async send(m) {
      outbox.push(m);
    },
  };
}

/**
 * Development transport (no owner action needed): prints the message to the server console only, never to the
 * structured log. Not used in production: without SMTP the email provider is reported disabled there.
 */
export function devMail(write: (s: string) => void = (s) => process.stdout.write(s)): MailTransport {
  return {
    kind: "dev",
    async send(m) {
      write(`\n[dev-mail] to=${m.to} subject="${m.subject}"\n${m.text}\n\n`);
    },
  };
}

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  pass?: string;
  from: string;
  /** Plain text without STARTTLS is only allowed for loopback hosts (tests, local relays). */
  allowPlain: boolean;
}

/** `ADA_SMTP_URL=smtps://user:pass@smtp.example.com:465` or `smtp://user:pass@host:587` (STARTTLS). */
export function parseSmtpUrl(url: string, from: string): SmtpConfig {
  const u = new URL(url);
  const secure = u.protocol === "smtps:";
  const loop = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(u.hostname);
  return {
    host: u.hostname.replace(/^\[|\]$/g, ""),
    port: u.port ? Number(u.port) : secure ? 465 : 587,
    secure,
    ...(u.username ? { user: decodeURIComponent(u.username) } : {}),
    ...(u.password ? { pass: decodeURIComponent(u.password) } : {}),
    from,
    allowPlain: loop,
  };
}

const crlf = (s: string) => s.replace(/\r?\n/g, "\r\n");
const header = (s: string) => s.replace(/[\r\n]+/g, " ");
const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");

/** Minimal SMTP client (EHLO, STARTTLS, AUTH PLAIN, one message). No dependency; 30 s overall timeout. */
export function smtpMail(cfg: SmtpConfig): MailTransport {
  return {
    kind: "smtp",
    send: (m) =>
      new Promise<void>((resolve, reject) => {
        let sock: net.Socket = cfg.secure
          ? tls.connect({ host: cfg.host, port: cfg.port, servername: cfg.host })
          : net.connect({ host: cfg.host, port: cfg.port });
        let buf = "";
        let waiter: ((code: number, text: string) => void) | null = null;
        const timer = setTimeout(() => fail(new Error("smtp timeout")), 30_000);
        const done = (err?: Error) => {
          clearTimeout(timer);
          sock.destroy();
          if (err) reject(err);
          else resolve();
        };
        const fail = (e: Error) => done(e);
        const feed = () => {
          // a reply ends with a line "NNN text" (a space after the code); "NNN-" lines continue it
          const lines = buf.split("\r\n");
          const last = lines.length - 2;
          if (last >= 0 && /^\d{3} /.test(lines[last] as string) && waiter) {
            const text = buf;
            buf = "";
            const code = Number(text.slice(0, 3));
            const w = waiter;
            waiter = null;
            w(code, text);
          }
        };
        const attach = (s: net.Socket) => {
          s.on("data", (d) => {
            buf += d.toString("utf8");
            feed();
          });
          s.on("error", fail);
        };
        attach(sock);
        const reply = () =>
          new Promise<{ code: number; text: string }>((r) => {
            waiter = (code, text) => r({ code, text });
            feed();
          });
        const cmd = async (line: string, ok: number[]) => {
          const p = reply();
          sock.write(`${line}\r\n`);
          const r = await p;
          if (!ok.includes(r.code)) throw new Error(`smtp ${r.code}`);
          return r;
        };
        (async () => {
          const greet = await reply();
          if (greet.code !== 220) throw new Error(`smtp ${greet.code}`);
          let ehlo = await cmd("EHLO ada.local", [250]);
          if (!cfg.secure) {
            if (/STARTTLS/i.test(ehlo.text)) {
              await cmd("STARTTLS", [220]);
              sock.removeAllListeners("data");
              sock = tls.connect({ socket: sock, servername: cfg.host });
              attach(sock);
              ehlo = await cmd("EHLO ada.local", [250]);
            } else if (!cfg.allowPlain) {
              throw new Error("smtp server offers no STARTTLS");
            }
          }
          if (cfg.user && cfg.pass) await cmd(`AUTH PLAIN ${b64(`\0${cfg.user}\0${cfg.pass}`)}`, [235]);
          const from = cfg.from.replace(/^.*<|>.*$/g, "");
          await cmd(`MAIL FROM:<${from}>`, [250]);
          await cmd(`RCPT TO:<${header(m.to)}>`, [250, 251]);
          await cmd("DATA", [354]);
          const body = [
            `From: ${header(cfg.from)}`,
            `To: ${header(m.to)}`,
            `Subject: =?UTF-8?B?${b64(header(m.subject))}?=`,
            "MIME-Version: 1.0",
            "Content-Type: text/plain; charset=utf-8",
            "Content-Transfer-Encoding: base64",
            "",
            (b64(m.text).match(/.{1,76}/g) ?? []).join("\r\n"),
          ].join("\r\n");
          await cmd(`${crlf(body)}\r\n.`, [250]);
          await cmd("QUIT", [221]).catch(() => undefined);
          done();
        })().catch(fail);
      }),
  };
}
