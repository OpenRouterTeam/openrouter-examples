import { DurableObject } from "cloudflare:workers";
import { handle } from "./router.mjs";

export class StudioSession extends DurableObject {
  async save(key) {
    const expires = Date.now() + 3600000;
    await this.ctx.storage.setAlarm(expires);
    await this.ctx.storage.put("grant", { key, expires });
  }
  async read() {
    const grant = await this.ctx.storage.get("grant");
    return grant && grant.expires > Date.now() ? grant.key : null;
  }
  async clear() {
    await this.ctx.storage.deleteAll();
  }
  async alarm() {
    await this.clear();
  }
}

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env, fetch);
    } catch {
      return new Response("Studio connection failed. Try again.", {
        status: 502,
        headers: { "Cache-Control": "no-store" },
      });
    }
  },
};
