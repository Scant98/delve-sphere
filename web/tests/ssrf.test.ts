import { test } from "node:test";
import assert from "node:assert/strict";
import { isPrivateIp, parseWebhookUrl, assertPublicHost, guardedLookup } from "../src/server/ssrf.ts";

test("isPrivateIp: private/reserved vs public, v4 + v6 + mapped", () => {
  const priv = ["127.0.0.1", "127.255.255.254", "10.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.0.1", "169.254.169.254", "169.254.0.1", "0.0.0.0", "100.64.0.1", "100.127.255.255",
    "192.0.2.1", "198.18.0.1", "224.0.0.1", "239.255.255.255", "240.0.0.1", "255.255.255.255", "::", "::1", "fe80::1", "fc00::1", "fd12:3456::1", "ff02::1", "::ffff:127.0.0.1", "::ffff:10.1.1.1", "::ffff:169.254.169.254",
    "64:ff9b::7f00:1", "2002:7f00:1::1", "2001:db8::1", "not-an-ip"];
  const pub = ["8.8.8.8", "1.1.1.1", "172.15.255.255", "172.32.0.1", "192.169.0.1", "169.253.1.1", "100.63.255.255", "100.128.0.1", "93.184.216.34", "2606:4700:4700::1111", "2a00:1450:4009:81f::200e", "::ffff:8.8.8.8"];
  for (const ip of priv) assert.equal(isPrivateIp(ip), true, `${ip} must be blocked`);
  for (const ip of pub) assert.equal(isPrivateIp(ip), false, `${ip} must be allowed`);
});

test("parseWebhookUrl: https only in production (http only when NODE_ENV!=production or ALLOW_INSECURE_WEBHOOKS=1)", () => {
  const env = { ...process.env };
  const e = process.env as Record<string, string | undefined>;
  try {
    e.NODE_ENV = "production"; delete process.env.ALLOW_INSECURE_WEBHOOKS; delete process.env.ALLOW_PRIVATE_WEBHOOKS;
    assert.throws(() => parseWebhookUrl("http://example.com/x"), /https/);
    assert.equal(parseWebhookUrl("https://example.com/x").hostname, "example.com");
    assert.throws(() => parseWebhookUrl("https://127.0.0.1/x"), /private/);
    assert.throws(() => parseWebhookUrl("https://[::1]/x"), /private/);
    process.env.ALLOW_INSECURE_WEBHOOKS = "1";
    assert.equal(parseWebhookUrl("http://example.com/x").protocol, "http:");
    delete process.env.ALLOW_INSECURE_WEBHOOKS; e.NODE_ENV = "development";
    assert.equal(parseWebhookUrl("http://example.com/x").protocol, "http:");
    assert.throws(() => parseWebhookUrl("http://10.0.0.1/x"), /private/);
    process.env.ALLOW_PRIVATE_WEBHOOKS = "1";
    assert.equal(parseWebhookUrl("http://10.0.0.1/x").hostname, "10.0.0.1");
    assert.equal(parseWebhookUrl("http://127.0.0.1:9/x").port, "9");
  } finally { for (const k of ["NODE_ENV", "ALLOW_INSECURE_WEBHOOKS", "ALLOW_PRIVATE_WEBHOOKS"]) { if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k]; } }
});

test("assertPublicHost resolves DNS names and rejects ones that resolve to loopback", async () => {
  delete process.env.ALLOW_PRIVATE_WEBHOOKS;
  await assert.rejects(assertPublicHost(new URL("http://localhost/x")), /private|resolve/);
  await assert.rejects(assertPublicHost(new URL("http://does-not-exist.invalid/x")), /resolve/);
});

test("guardedLookup (used at delivery time, pins the connect address) refuses names that resolve to private addresses", async () => {
  delete process.env.ALLOW_PRIVATE_WEBHOOKS;
  const lookup = (host: string, opts: object) => new Promise<unknown[]>((res, rej) => guardedLookup(host, opts, (e, ...r) => (e ? rej(e) : res(r))));
  await assert.rejects(lookup("localhost", {}), /blocked/);
  await assert.rejects(lookup("localhost", { all: true }), /blocked/);
  process.env.ALLOW_PRIVATE_WEBHOOKS = "1";
  try { assert.ok((await lookup("localhost", {})).length >= 1); } finally { delete process.env.ALLOW_PRIVATE_WEBHOOKS; }
});
