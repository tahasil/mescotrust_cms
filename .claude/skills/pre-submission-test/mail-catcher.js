#!/usr/bin/env node
/**
 * A mail server for the local copy that delivers nothing. Every email the site sends is kept as a file, so
 * codes, receipts and form emails can be read. local-copy.sh starts it.
 *
 *   node mail-catcher.js <folder> [port]
 *
 * From a script: mailsTo(folder, address, since) gives {to, from, subject, text, html, files}, oldest first.
 */
const fs = require("fs");
const net = require("net");
const path = require("path");

function serve(folder, port) {
  fs.mkdirSync(folder, { recursive: true });
  let count = 0;
  net.createServer((socket) => {
    let [buffer, reading, login, to] = ["", false, 0, []];
    const say = (line) => socket.write(`${line}\r\n`);
    const command = (line) => {
      if (login) return (login -= 1) ? say("334 UGFzc3dvcmQ6") : say("235 ok");
      const word = line.slice(0, 4).toUpperCase();
      if (word === "EHLO") return socket.write("250-localhost\r\n250-AUTH PLAIN LOGIN\r\n250 SIZE 52428800\r\n");
      if (word === "AUTH") {
        if (/^AUTH LOGIN\s*$/i.test(line)) { login = 2; return say("334 VXNlcm5hbWU6"); }
        return say("235 ok");
      }
      if (word === "RCPT") to.push(line.replace(/^.*<|>.*$/g, ""));
      if (word === "DATA") { reading = true; return say("354 go on"); }
      if (word === "QUIT") { say("221 bye"); return socket.end(); }
      return say("250 ok");
    };
    socket.on("error", () => {});
    socket.on("data", (data) => {
      buffer += data.toString("latin1");
      for (;;) {
        if (reading) {
          const end = buffer.indexOf("\r\n.\r\n");
          if (end < 0) return;
          const mail = buffer.slice(0, end).replace(/\r\n\.\./g, "\r\n.");
          buffer = buffer.slice(end + 5);
          count += 1;
          fs.writeFileSync(path.join(folder, `${Date.now()}-${String(count).padStart(3, "0")}.eml`), `X-Sent-To: ${to.join(", ")}\r\n${mail}`, "latin1");
          [reading, to] = [false, []];
          say("250 kept");
          continue;
        }
        const end = buffer.indexOf("\r\n");
        if (end < 0) return;
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        command(line);
      }
    });
    say("220 localhost keeps mail, sends none");
  }).listen(port, "127.0.0.1", () => console.log(`Emails are kept in ${folder}`));
}

/* ---- reading them ---- */

const headersOf = (block) => Object.fromEntries(block.replace(/\r\n[ \t]+/g, " ").split("\r\n").map((line) => {
  const at = line.indexOf(":");
  return [line.slice(0, at).toLowerCase(), line.slice(at + 1).trim()];
}));
const decode = (body, how = "") => {
  if (/base64/i.test(how)) return Buffer.from(body, "base64");
  if (!/quoted-printable/i.test(how)) return Buffer.from(body, "latin1");
  return Buffer.from(body.replace(/=\r\n/g, "").replace(/=([0-9A-F]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))), "latin1");
};
const words = (value = "") => value.replace(/\?=\s+=\?/g, "?==?").replace(/=\?[^?]+\?([BQ])\?([^?]*)\?=/gi, (_, kind, text) =>
  decode(kind.toUpperCase() === "B" ? text : text.replace(/_/g, " "), kind.toUpperCase() === "B" ? "base64" : "quoted-printable").toString("utf8"));

function readMail(raw) {
  const mail = { text: "", html: "", files: [] };
  const walk = (part) => {
    const cut = part.indexOf("\r\n\r\n");
    const headers = headersOf(part.slice(0, cut));
    const body = part.slice(cut + 4);
    const type = headers["content-type"] || "text/plain";
    const border = /boundary="?([^";]+)"?/i.exec(type)?.[1];
    if (border) body.split(`--${border}`).slice(1, -1).forEach((piece) => walk(piece.replace(/^\r\n/, "")));
    else {
      const content = decode(body, headers["content-transfer-encoding"]);
      const name = /filename="?([^";]+)"?/i.exec(headers["content-disposition"] || "")?.[1];
      if (name) mail.files.push({ name, type: type.split(";")[0], content });
      else if (/^text\/html/i.test(type)) mail.html += content.toString("utf8");
      else if (/^text\/plain/i.test(type)) mail.text += content.toString("utf8");
    }
    return headers;
  };
  const headers = walk(raw);
  return { ...mail, to: headers["x-sent-to"] || headers.to, from: words(headers.from), subject: words(headers.subject) };
}

const mailsTo = (folder, address = "", since = 0) => fs.readdirSync(folder)
  .filter((file) => file.endsWith(".eml") && Number(file.split("-")[0]) >= since).sort()
  .map((file) => ({ file, ...readMail(fs.readFileSync(path.join(folder, file), "latin1")) }))
  .filter((mail) => mail.to.toLowerCase().includes(address.toLowerCase()));

module.exports = { mailsTo, readMail };
if (require.main === module) serve(path.resolve(process.argv[2] || "."), Number(process.argv[3]) || 3125);
