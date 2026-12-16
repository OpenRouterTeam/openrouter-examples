const OR = "https://openrouter.ai";
const models = new Set([
  "google/lyria-4",
  "google/gemini-nano-banana-3",
  "google/gemini-4-neon",
]);
const privateHeaders = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
};
const fail = (status) =>
  new Response(null, { status, headers: privateHeaders });
const encode = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
const random = () => encode(crypto.getRandomValues(new Uint8Array(32)));

export async function handle(request, env, upstream) {
  const url = new URL(request.url);
  const { pathname, searchParams } = url;
  const origin = env.CODESPACE_ORIGIN || url.origin;
  const secure = origin.startsWith("https://");
  if (!secure && !["localhost", "127.0.0.1"].includes(url.hostname))
    return fail(403);
  const prefix = secure ? "__Host-" : "";
  const cookies = new Map(
    (request.headers.get("cookie") || "")
      .split(";")
      .map((item) => item.trim().split("=")),
  );
  const cookie = (name, value, ttl) =>
    prefix +
    name +
    "=" +
    value +
    "; HttpOnly; Path=/; SameSite=Lax; Max-Age=" +
    ttl +
    (secure ? "; Secure" : "");
  const redirect = (location, ...values) => {
    const headers = new Headers(privateHeaders);
    headers.set("Location", location);
    for (const value of values) headers.append("Set-Cookie", value);
    return new Response(null, { status: 303, headers });
  };
  const id = cookies.get(prefix + "session");
  const session =
    id && /^[\w-]{43}$/.test(id) ? env.SESSIONS.getByName(id) : null;
  if (pathname === "/login" && request.method === "GET") {
    const verifier = random();
    const state = random();
    const challenge = encode(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
    );
    const query = new URLSearchParams({
      callback_url: origin + "/callback",
      code_challenge: challenge,
      code_challenge_method: "S256",
      state,
      key_label: "Music Producer",
      expiration: "1-hour",
      limit: "5",
    });
    return redirect(
      OR + "/auth?" + query,
      cookie("login", state + "." + verifier, 600),
    );
  }
  if (pathname === "/callback" && request.method === "GET") {
    const [state, verifier] = (cookies.get(prefix + "login") || "").split(".");
    const code = searchParams.get("code");
    const clear = cookie("login", "", 0);
    if (!code || !verifier || !state || state !== searchParams.get("state"))
      return redirect("/?login=failed", clear);
    const result = await upstream(OR + "/api/v1/auth/keys", {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code,
        code_verifier: verifier,
        code_challenge_method: "S256",
      }),
    });
    if (!result.ok) {
      await result.body?.cancel();
      return redirect("/?login=failed", clear);
    }
    const { key } = await result.json();
    if (typeof key !== "string" || !key)
      return redirect("/?login=failed", clear);
    const next = random();
    await env.SESSIONS.getByName(next).save(key);
    await session?.clear();
    return redirect("/", clear, cookie("session", next, 3600));
  }
  if (!pathname.startsWith("/api/")) {
    const asset = await env.ASSETS.fetch(request);
    const page = new Response(asset.body, asset);
    page.headers.set(
      "Content-Security-Policy",
      "default-src 'self'; connect-src 'self' " +
        origin.replace(/^http/, "ws") +
        "; media-src 'self' blob:; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
    );
    page.headers.set("Referrer-Policy", "no-referrer");
    return page;
  }
  if (pathname === "/api/session" && request.method === "GET")
    return Response.json(
      { connected: Boolean(await session?.read()) },
      { headers: privateHeaders },
    );
  if (request.headers.get("Origin") !== origin) return fail(403);
  if (pathname === "/api/logout" && request.method === "POST") {
    await session?.clear();
    return redirect("/", cookie("session", "", 0));
  }
  const key = await session?.read();
  if (!key) return fail(401);
  const headers = {
    Authorization: "Bearer " + key,
    "HTTP-Referer": origin,
    "X-OpenRouter-Title": "Music Producer",
  };
  if (
    pathname === "/api/live" &&
    request.method === "GET" &&
    request.headers.get("Upgrade")?.toLowerCase() === "websocket"
  ) {
    const live = await upstream(
      OR + "/api/alpha/realtime?model=google/gemini-3.8-live",
      { headers: { ...headers, Upgrade: "websocket" }, redirect: "error" },
    );
    if (live.status === 101) return live;
    await live.body?.cancel();
    return fail(live.status >= 400 ? live.status : 502);
  }
  if (pathname !== "/api/generate" || request.method !== "POST")
    return fail(404);
  if (!request.headers.get("Content-Type")?.startsWith("application/json"))
    return fail(415);
  const body = await request.json().catch(() => null);
  if (!models.has(body?.model) || !Array.isArray(body.messages))
    return fail(400);
  const {
    model,
    messages,
    stream,
    modalities,
    audio,
    image_config,
    response_format,
  } = body;
  const response = await upstream(OR + "/api/v1/chat/completions", {
    method: "POST",
    redirect: "error",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      messages,
      stream,
      modalities,
      audio,
      image_config,
      response_format,
    }),
    signal: request.signal,
  });
  if (!response.ok) {
    await response.body?.cancel();
    return fail(response.status);
  }
  return new Response(response.body, {
    headers: {
      ...privateHeaders,
      "Content-Type": stream ? "text/event-stream" : "application/json",
    },
  });
}
