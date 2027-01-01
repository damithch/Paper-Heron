/**
 * Makes the OWNER_PASSWORD_HASH value for sign-in, and a fresh AUTH_SECRET if you need one.
 *   npm run auth:hash
 * It asks for the password without showing it. Put both lines in .env.local (and later in
 * Vercel's environment settings). The password itself is never stored.
 */
import { randomBytes } from "node:crypto";
import { hashPassword } from "../src/lib/auth/password";

async function readHidden(prompt: string): Promise<string> {
  if (!process.stdin.isTTY) {
    const chunks: Buffer[] = [];
    for await (const c of process.stdin) chunks.push(c as Buffer);
    return Buffer.concat(chunks).toString("utf8").replace(/\r?\n$/, "");
  }
  process.stdout.write(prompt);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.setEncoding("utf8");
  return new Promise((resolve) => {
    let value = "";
    const onData = (ch: string) => {
      if (ch === "\r" || ch === "\n") {
        process.stdin.setRawMode(false);
        process.stdin.pause();
        process.stdin.off("data", onData);
        process.stdout.write("\n");
        resolve(value);
      } else if (ch === "\u0003") {
        process.exit(1);
      } else if (ch === "\u007f") {
        value = value.slice(0, -1);
      } else {
        value += ch;
      }
    };
    process.stdin.on("data", onData);
  });
}

async function main() {
  const password = await readHidden("Owner password (at least 12 characters): ");
  if (password.length < 12) {
    console.error("Use at least 12 characters.");
    process.exit(1);
  }
  console.log(`OWNER_PASSWORD_HASH=${await hashPassword(password)}`);
  if (!process.argv.includes("--hash-only")) console.log(`AUTH_SECRET=${randomBytes(32).toString("base64url")}`);
}

main();
