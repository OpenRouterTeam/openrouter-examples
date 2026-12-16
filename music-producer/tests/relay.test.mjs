import { it, expect } from "vitest";
import { handle } from "../worker/router.mjs";
const origin = "https://studio.example";
const request = (path, headers = {}, method = "GET") =>
  new Request(origin + path, { method, headers: { origin, ...headers } });
it("exchanges a bound code and authenticates a server-side upgrade only for the signed-in origin", async () => {
  const sessions = new Map();
  const env = {
    SESSIONS: {
      getByName: (id) => ({
        save: (key) => sessions.set(id, key),
        read: () => sessions.get(id),
        clear: () => sessions.delete(id),
      }),
    },
  };
  const start = await handle(request("/login"), env);
  const login = start.headers.get("set-cookie").split(";")[0];
  const query = new URL(start.headers.get("location")).searchParams;
  expect(query.get("code_challenge_method")).toBe("S256");
  const bad = await handle(
    request("/callback?state=bad&code=x", { cookie: login }),
    env,
  );
  expect(bad.headers.get("location")).toBe("/?login=failed");
  const cb = await handle(
    request("/callback?code=x&state=" + query.get("state"), { cookie: login }),
    env,
    async (url, init) => {
      expect(url).toBe("https://openrouter.ai/api/v1/auth/keys");
      const challenge = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(JSON.parse(init.body).code_verifier),
      );
      expect(Buffer.from(challenge).toString("base64url")).toBe(
        query.get("code_challenge"),
      );
      return Response.json({ key: "test-grant" });
    },
  );
  const cookie = cb.headers
    .getSetCookie()
    .find((c) => c.startsWith("__Host-session="))
    .split(";")[0];
  expect(cookie).not.toContain("test-grant");
  const upgrade = { cookie, Upgrade: "websocket" };
  expect(
    (
      await handle(
        request("/api/live", {
          ...upgrade,
          origin: "https://unrelated.example",
        }),
        env,
      )
    ).status,
  ).toBe(403);
  const result = await handle(
    request("/api/live", upgrade),
    env,
    async (url, init) => {
      expect(url).toBe(
        "https://openrouter.ai/api/alpha/realtime?model=google/gemini-3.8-live",
      );
      expect(init.headers.Authorization).toBe("Bearer test-grant");
      return { status: 101 };
    },
  );
  expect(result.status).toBe(101);
  await handle(request("/api/logout", { cookie }, "POST"), env);
  expect((await handle(request("/api/live", upgrade), env)).status).toBe(401);
});
