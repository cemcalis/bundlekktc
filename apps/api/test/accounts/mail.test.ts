import { createServer } from "node:net";
import { describe, expect, it } from "vitest";
import { devMail, parseSmtpUrl, smtpMail } from "../../src/modules/accounts/mail";

describe("mail transports", () => {
  it("dev transport prints to the console writer only", async () => {
    let out = "";
    await devMail((s) => {
      out += s;
    }).send({ to: "a@b.co", subject: "s", text: "code 123456" });
    expect(out).toContain("123456");
  });

  it("parses SMTP urls; plain text is only allowed on loopback", () => {
    expect(parseSmtpUrl("smtps://u%40x:p%3Aw@smtp.example.com", "Ada <a@b.co>")).toMatchObject({
      port: 465,
      secure: true,
      user: "u@x",
      pass: "p:w",
      allowPlain: false,
    });
    expect(parseSmtpUrl("smtp://127.0.0.1:2525", "a@b.co")).toMatchObject({
      port: 2525,
      secure: false,
      allowPlain: true,
    });
  });

  it("speaks SMTP to a local relay and encodes the body (UTF-8, no header injection)", async () => {
    const got: string[] = [];
    const srv = createServer((s) => {
      s.write("220 hi\r\n");
      let data = false;
      s.on("data", (d) => {
        for (const line of d.toString().split("\r\n").filter(Boolean)) {
          got.push(line);
          if (data) {
            if (line === ".") {
              data = false;
              s.write("250 ok\r\n");
            }
            continue;
          }
          if (line.startsWith("EHLO")) s.write("250 localhost\r\n");
          else if (line === "DATA") {
            data = true;
            s.write("354 go\r\n");
          } else if (line === "QUIT") s.end("221 bye\r\n");
          else s.write("250 ok\r\n");
        }
      });
    });
    await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
    const port = (srv.address() as { port: number }).port;
    await smtpMail(parseSmtpUrl(`smtp://127.0.0.1:${port}`, "Ada <no-reply@x.co>")).send({
      to: "ayse@example.com\r\nBcc: evil@x.co",
      subject: "Giriş kodu",
      text: "Kodunuz 123456 ğüşiöç",
    });
    srv.close();
    const all = got.join("\n");
    expect(all).toContain("MAIL FROM:<no-reply@x.co>");
    expect(all).not.toMatch(/^Bcc:/m);
    const body = Buffer.from(
      got
        .slice(got.indexOf("Content-Transfer-Encoding: base64") + 1)
        .filter((l) => /^[A-Za-z0-9+/=]+$/.test(l))
        .join(""),
      "base64",
    ).toString("utf8");
    expect(body).toContain("123456 ğüşiöç");
  });
});
