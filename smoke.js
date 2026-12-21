import { client } from "./tms.js";
import { day } from "./agent.js";
import assert from "node:assert/strict";
const key =
  process.env.FRESH_TENANT === "true"
    ? (
        await (
          await fetch(
            "https://d2fx6o52qv8n2b.cloudfront.net/v1/sandbox/tenants",
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ name: "Dellivery integration tests" }),
            },
          )
        ).json()
      ).api_key
    : process.env.TMS_API_KEY;
if (!key) throw Error("Set a dedicated test tenant key");
const api = client(key);
async function post(path, b) {
  const r = await fetch(
    "http://127.0.0.1:" + process.env.PORT + "/api/eval/conversations" + path,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(b),
    },
  );
  assert.equal(r.status, 200);
  return r.json();
}
const events = (await api.request("/ndr?status=open&per_page=50")).data;
for (const [reason, input, status] of [
  [
    "CUSTOMER_NOT_REACHABLE",
    day(new Date(day(1)).getUTCDay() === 0 ? 2 : 1) + " morning",
    "reattempt",
  ],
  [
    "ADDRESS_ISSUE",
    "Flat 12, Test Road, near Test Park, pincode 560038",
    "address",
  ],
]) {
  const e = events.find((x) => x.reason_code === reason);
  const { conversation_id, messages } = await post("", {
    awb: e.awb,
    tms_api_key: key,
  });
  assert.ok(messages[0].text);
  const send = (text) => post("/" + conversation_id + "/messages", { text });
  const ask = await send(input);
  assert.ok(ask.messages[0].text.includes(input.split(" ")[0]));
  assert.ok((await send("yes")).messages.length);
  assert.equal((await send("yes")).messages.length, 0);
  const shipment = await api.request("/shipments/" + e.awb);
  console.log(
    status,
    Object.keys(shipment),
    shipment.status,
    shipment.timeline?.map((x) => x.type || x.action || x.event),
  );
  assert.ok(
    JSON.stringify(shipment).includes(
      status === "address" ? "Test Road" : input.split(" ")[0],
    ),
  );
}
for (const [reason, text, check] of [
  ["COD_NOT_READY", "Pay online", (s) => s.payment_mode === "PREPAID_PENDING"],
  ["CUSTOMER_REFUSED", "Cancel it", (s) => s.status.includes("RTO")],
  ["FUTURE_DELIVERY_REQUESTED", "STOP", (s) => s.opted_out],
]) {
  const e = events.find(
    (x) => x.reason_code === reason && x.payment_mode === "COD",
  );
  const { conversation_id } = await post("", { awb: e.awb, tms_api_key: key });
  const send = (text) => post("/" + conversation_id + "/messages", { text });
  await send(text);
  if (text !== "STOP") await send("yes");
  assert.equal((await send("hello")).messages.length, 0);
  const shipment = await api.request("/shipments/" + e.awb);
  console.log(
    reason,
    shipment.status,
    shipment.payment_mode,
    shipment.opted_out,
  );
  assert.ok(check(shipment));
}
