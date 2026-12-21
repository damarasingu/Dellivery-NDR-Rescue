import { setTimeout as sleep } from "node:timers/promises";
import { createHash } from "node:crypto";
export const hash = (s) => createHash("sha256").update(s).digest("hex");
const queues = new Map();
async function reserve(key) {
  const k = hash(key);
  if (!queues.has(k)) queues.set(k, []);
  const q = queues.get(k);
  while (true) {
    while (q.length && q[0] <= Date.now() - 60100) q.shift();
    if (q.length < 30) {
      q.push(Date.now());
      return;
    }
    await sleep(Math.max(10, q[0] + 60100 - Date.now()));
  }
}
export function client(key, send = fetch, pause = sleep) {
  async function request(path, body, id, onRetry = () => {}) {
    for (let i = 0; i < 6; i++) {
      await reserve(key);
      let r;
      try {
        r = await send("https://d2fx6o52qv8n2b.cloudfront.net/v1" + path, {
          method: body ? "POST" : "GET",
          signal: AbortSignal.timeout(12000),
          redirect: "error",
          headers: {
            Authorization: "Bearer " + key,
            "Content-Type": "application/json",
            ...(id ? { "Idempotency-Key": id } : {}),
          },
          body: body ? JSON.stringify(body) : undefined,
        });
        if (r.ok) return r.status === 204 ? {} : await r.json();
      } catch {}
      if (r && !r.ok && r.status < 500 && ![429, 408].includes(r.status))
        throw Error("TMS " + r.status);
      if (i === 5) throw Error("TMS unavailable");
      onRetry(r?.status || "timeout");
      await pause(
        Math.max(
          Number(r?.headers.get("retry-after")) * 1000 || 0,
          350 * 2 ** i + Math.random() * 250,
        ),
      );
    }
  }
  async function* events() {
    let page = 1;
    while (page) {
      const r = await request("/ndr?status=open&per_page=50&page=" + page);
      yield* r.data;
      page = r.next_page;
    }
  }
  return { request, events };
}
