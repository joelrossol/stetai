// Creates .env.local with a sign-in password hash and secret. Your password is never stored or printed.
import { randomBytes, scryptSync } from "node:crypto";
import { saveEnv, savedEnv, typed } from "./env-file.mjs";

const a = await typed("Choose a password (at least 12 characters, it won't show): ");
if (a.length < 12) {
  console.error("That's too short. Use at least 12 characters.");
  process.exit(1);
}
if ((await typed("Type it again: ")) !== a) {
  console.error("Those didn't match.");
  process.exit(1);
}
const salt = randomBytes(16);
const hash = [
  "scrypt",
  16384,
  8,
  1,
  salt.toString("base64url"),
  scryptSync(a, salt, 64, { N: 16384, r: 8, p: 1 }).toString("base64url"),
].join(":");
saveEnv({
  AUTH_PASSWORD_HASH: hash,
  ...(savedEnv("AUTH_SECRET").length < 32 ? { AUTH_SECRET: randomBytes(32).toString("base64url") } : {}),
});
console.log(
  "\nSaved to .env.local. For Vercel, copy AUTH_PASSWORD_HASH and AUTH_SECRET from that file into your project's environment variables.",
);
