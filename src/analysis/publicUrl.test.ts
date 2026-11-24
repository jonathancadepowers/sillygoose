import { test } from "node:test";
import assert from "node:assert/strict";
import { isFetchable, isPublicIp } from "./publicUrl.js";

test("private, local and internal addresses are not public", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1"]) {
    assert.equal(isPublicIp(ip), false, ip);
  }
  for (const ip of ["8.8.8.8", "142.250.72.14", "2606:4700:4700::1111", "::ffff:8.8.8.8"]) assert.equal(isPublicIp(ip), true, ip);
});

test("only ordinary public web addresses may be fetched", async () => {
  for (const url of ["http://127.0.0.1/", "http://169.254.169.254/latest/meta-data/", "http://localhost:3000/", "http://[::1]/", "file:///etc/passwd", "ftp://example.com/", "https://example.com:8443/", "https://user:pw@example.com/", "http://intranet/", "http://printer.local/", "http://10.0.0.5/admin"]) {
    assert.equal(await isFetchable(url), false, url);
  }
  assert.equal(await isFetchable("https://93.184.215.14/"), true);
});
