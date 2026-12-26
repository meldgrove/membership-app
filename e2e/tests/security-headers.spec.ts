import { ADMIN_URL, APP_URL } from "../support/env";
import { expect, test } from "../support/test";

test("both built apps restrict scripts, embedding, referrers and device permissions", async ({ request }) => {
  for (const url of [APP_URL, ADMIN_URL]) {
    const response = await request.get(url, { headers: { accept: "text/html" } });
    expect(response.status()).toBe(200);
    const headers = response.headers();
    const policy = headers["content-security-policy"]?.split(/;\s*/);
    expect(policy).toEqual(
      expect.arrayContaining([
        "script-src 'self'",
        "frame-ancestors 'none'",
        "frame-src 'none'",
        "base-uri 'none'",
        "object-src 'none'",
      ]),
    );
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["referrer-policy"]).toBe("strict-origin");
    expect(headers["permissions-policy"]?.split(/,\s*/)).toEqual(
      expect.arrayContaining(["camera=()", "microphone=()", "geolocation=()"]),
    );
  }
});
