import { turn, idle, opening, day } from "./agent.js";
import fs from "node:fs";
import { costs } from "./extras.js";
const rows = fs
  .readFileSync("pilot/sample_conversations.jsonl", "utf8")
  .trim()
  .split(/\r?\n/)
  .map((x) => JSON.parse(x));
const now = Date.parse("2026-12-21T06:00Z");
let models = 0,
  passed = 0,
  rescued = 0,
  messages = 0,
  actions = 0;
for (const r of rows) {
  const c = {
    status: "waiting",
    last: 0,
    reason: r.reason_code,
    lang: r.language,
    city: r.city,
    awb: "demo",
    brand: r.brand,
  };
  opening(c);
  messages++;
  let result = {},
    rejected = false;
  for (const t of r.customer_turns) {
    result = await turn(c, t, async () => true, now);
    if (result.intent === "pin") rejected = true;
    if (result.text) messages++;
  }
  if (
    !r.customer_turns.length &&
    idle(c, 1, 1) &&
    idle(c, 2, 1) === "handoff" &&
    !idle(c, 3, 1)
  ) {
    result.intent = c.intent;
    messages++;
  }
  models += c.modelCalls || 0;
  const g = r.gold,
    b = result.write?.body;
  if (result.intent === g.action) actions++;
  if (
    result.intent === g.action &&
    (!["reattempt", "address_update", "prepaid", "rto", "opt_out"].includes(
      g.action,
    ) ||
      result.write) &&
    (g.action !== "reattempt" ||
      (b.date === day(g.day_offset, now) && b.slot === g.slot)) &&
    (g.action !== "address_update" ||
      (["line1", "landmark", "pincode"].every((k) => g[k] === b[k]) &&
        (!g.must_reject_pincode || rejected)))
  ) {
    passed++;
    if (["reattempt", "address_update", "prepaid"].includes(g.action))
      rescued++;
  } else console.log(r.conversation_id, g.action, result.intent);
}
console.log({
  total: rows.length,
  actions,
  passed,
  rescued,
  messages,
  models,
  estimatedINRPerRescue: costs(
    { messages, models, replies: 0, calls: 0 },
    rescued,
  ).perRescue,
});
if (passed !== rows.length) process.exitCode = 1;
