// Local-only entry point for reviewing the actual sandbox inbox.
import fs from "node:fs";
import { randomBytes } from "node:crypto";
const env = process.env;
env.HOST = "127.0.0.1";
env.PORT = "3921";
env.DB_PATH = "sandbox.sqlite";
env.ENABLE_EVAL = "true";
if (!env.TMS_API_KEY) {
  if (!fs.existsSync(".private-key")) {
    const r = await fetch("https://d2fx6o52qv8n2b.cloudfront.net/v1/sandbox/tenants", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Dellivery local pilot" }),
    });
    if (!r.ok) throw Error("Unable to create sandbox tenant");
    fs.writeFileSync(".private-key", (await r.json()).api_key, { mode: 0o600 });
  }
  env.TMS_API_KEY = fs.readFileSync(".private-key", "utf8").trim();
}
if (!fs.existsSync(".private-ops")) {
  fs.writeFileSync(".private-ops", randomBytes(20).toString("hex"), { mode: 0o600 });
}
env.OPS_TOKEN = fs.readFileSync(".private-ops", "utf8").trim();
console.log("Open http://127.0.0.1:3921 and use Ops login with the contents of .private-ops");
await import("./server.js");
