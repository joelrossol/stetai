import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isPrivateAddress, kindOf } from "@/lib/server/fetch-page";
import { redirectAllowed, redirectMatches } from "@/lib/server/oauth";
import { ftsQuery, keyTerms } from "@/lib/server/search";
import { decodeSession, encodeSession, hashPassword, newSession, verifyPassword } from "@/lib/server/session";
import { cleanUrl, deepLink, safeUrl } from "@/lib/url";

describe("addresses", () => {
  it("accepts only web addresses", () => {
    expect(safeUrl("https://example.com/a")).toBe("https://example.com/a");
    for (const u of ["javascript:alert(1)", "data:text/html,x", "file:///etc/passwd", "not a url", ""])
      expect(safeUrl(u)).toBeNull();
  });
  it("drops tracking and fragments, and keeps the rest", () =>
    expect(cleanUrl("https://example.com/a?id=7&utm_source=x&fbclid=y#part")).toBe("https://example.com/a?id=7"));
  it("links to a passage", () => {
    expect(deepLink("https://example.com/a", "well-made plays")).toBe("https://example.com/a#:~:text=well%2Dmade%20plays");
    expect(deepLink("javascript:alert(1)", "x")).toBe("");
  });
  it("knows a video or a post from an article", () => {
    expect(kindOf("https://www.youtube.com/watch?v=x")).toBe("Video");
    expect(kindOf("https://x.com/someone/status/1")).toBe("Post");
    expect(kindOf("https://example.com/essay")).toBe("Article");
  });
  it("recognizes addresses that aren't on the public internet", () => {
    for (const ip of [
      "127.0.0.1",
      "10.2.3.4",
      "172.16.0.1",
      "192.168.1.1",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
      "::1",
      "fd00::1",
      "fe80::1",
      "::ffff:127.0.0.1",
    ])
      expect(isPrivateAddress(ip), ip).toBe(true);
    for (const ip of ["93.184.216.34", "8.8.8.8", "172.32.0.1", "2606:2800:220:1::1"])
      expect(isPrivateAddress(ip), ip).toBe(false);
  });
});

describe("search", () => {
  it("can't be broken by what's typed", () => {
    for (const q of ['" OR 1=1 --', "NEAR(", "a* b^", "title:x", "''"]) expect(ftsQuery(q)).not.toMatch(/[()^:]/);
  });
  it("picks the words that matter", () => {
    expect(keyTerms("The harbor is cheap without the harbor and the bill")).toEqual(["harbor", "cheap", "bill"]);
    expect(keyTerms("it is what it is")).toEqual([]);
  });
});

describe("connecting Claude", () => {
  it("sends people back only to Claude or this computer", () => {
    for (const u of [
      "https://claude.ai/api/mcp/auth_callback",
      "https://claude.com/api/mcp/auth_callback",
      "http://localhost:3118/callback",
      "http://127.0.0.1:9/cb",
    ])
      expect(redirectAllowed(u), u).toBe(true);
    for (const u of [
      "https://evil.example/cb",
      "https://claude.ai.evil.example/cb",
      "http://claude.ai/cb",
      "https://notclaude.ai/cb",
      "javascript:alert(1)",
    ])
      expect(redirectAllowed(u), u).toBe(false);
  });
  it("needs the address that was registered, apart from the port on this computer", () => {
    expect(redirectMatches(["https://claude.ai/a"], "https://claude.ai/a")).toBe(true);
    expect(redirectMatches(["https://claude.ai/a"], "https://claude.ai/b")).toBe(false);
    expect(redirectMatches(["http://localhost:1/cb"], "http://localhost:2/cb")).toBe(true);
    expect(redirectMatches(["http://localhost:1/cb"], "http://localhost:2/other")).toBe(false);
  });
});

describe("signing in", () => {
  beforeEach(() => {
    vi.stubEnv("AUTH_SECRET", "s".repeat(40));
    vi.stubEnv("AUTH_PASSWORD_HASH", hashPassword("a long enough password"));
  });
  afterEach(() => vi.unstubAllEnvs());
  const DAY = 864e5;

  it("checks passwords", () => {
    const h = process.env.AUTH_PASSWORD_HASH!;
    expect(verifyPassword("a long enough password", h)).toBe(true);
    expect(verifyPassword("a long enough passwor", h)).toBe(false);
    expect(verifyPassword("x", "nonsense")).toBe(false);
  });
  it("accepts its own sessions and nobody else's", () => {
    const t = encodeSession(newSession());
    expect(decodeSession(t)).not.toBeNull();
    expect(decodeSession(`${t}x`)).toBeNull();
    expect(decodeSession(undefined)).toBeNull();
    const [body] = t.split(".");
    expect(decodeSession(`${body}.`)).toBeNull();
    vi.stubEnv("AUTH_SECRET", "t".repeat(40));
    expect(decodeSession(t)).toBeNull();
  });
  it("ends sessions after a week unused, or a month at most", () => {
    const now = Date.now();
    expect(decodeSession(encodeSession({ ...newSession(now), seen: now - 8 * DAY }))).toBeNull();
    expect(decodeSession(encodeSession({ ...newSession(now), iat: now - 31 * DAY }))).toBeNull();
    expect(decodeSession(encodeSession({ ...newSession(now), iat: now - 29 * DAY }))).not.toBeNull();
  });
  it("signs everyone out when the password changes", () => {
    const t = encodeSession(newSession());
    vi.stubEnv("AUTH_PASSWORD_HASH", hashPassword("another password entirely"));
    expect(decodeSession(t)).toBeNull();
  });
});
