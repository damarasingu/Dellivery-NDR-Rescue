import http from "node:http";
import { connectCloud } from "./cloud.js";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import {
  randomUUID,
  randomBytes,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
import {
  turn,
  opening,
  idle,
  stop,
  prohibited,
  awaitingLateReply,
  addressPrompt,
} from "./agent.js";
import { say } from "./copy.js";
import { client, hash } from "./tms.js";
import { report, voice, voiceDemo, approvedRecipient } from "./extras.js";
import { policy, configure } from "./agent.js";
const env = process.env,
  db = new DatabaseSync(env.NEON_DATABASE_URL ? ":memory:" : env.DB_PATH || "rescue.sqlite");
db.exec("PRAGMA busy_timeout = 5000");
db.exec(
  "CREATE TABLE IF NOT EXISTS policies(brand TEXT PRIMARY KEY, settings TEXT)",
);
for (const row of db.prepare("SELECT * FROM policies").all())
  configure("ops", row.brand, JSON.parse(row.settings));
db.exec(
  "CREATE TABLE IF NOT EXISTS cases(id TEXT PRIMARY KEY, data TEXT); CREATE TABLE IF NOT EXISTS blocked(id TEXT PRIMARY KEY)",
);
if (!env.DATA_SECRET && !fs.existsSync(".private-secret"))
  fs.writeFileSync(".private-secret", randomBytes(32));
const secret = env.DATA_SECRET
  ? Buffer.from(hash(env.DATA_SECRET), "hex")
  : fs.readFileSync(".private-secret");
function seal(c) {
  const iv = randomBytes(12),
    enc = createCipheriv("aes-256-gcm", secret, iv);
  const data = Buffer.concat([enc.update(JSON.stringify(c)), enc.final()]);
  return Buffer.concat([iv, enc.getAuthTag(), data]).toString("base64");
}
function open(row) {
  const b = Buffer.from(row.data, "base64"),
    dec = createDecipheriv("aes-256-gcm", secret, b.subarray(0, 12));
  dec.setAuthTag(b.subarray(12, 28));
  return JSON.parse(
    Buffer.concat([dec.update(b.subarray(28)), dec.final()]).toString(),
  );
}
if (env.NEON_DATABASE_URL && !env.DATA_SECRET) throw Error("Cloud storage requires DATA_SECRET");
const cloud = env.NEON_DATABASE_URL
  ? await connectCloud(env.NEON_DATABASE_URL, (id, data) => {
      const record = open({data});
      if (id.startsWith("case:") && id === "case:" + record.id)
        db.prepare("INSERT INTO cases VALUES(?,?)").run(record.id, data);
      else if (id.startsWith("block:"))
        db.prepare("INSERT INTO blocked VALUES(?)").run(record.contact);
      else if (id.startsWith("policy:")) configure("ops", record.brand, record.settings);
      else throw Error("Unexpected cloud record");
    }).catch(() => {throw Error("Cloud restore failed. Verify Neon and DATA_SECRET.");})
  : null;
if (cloud) setInterval(() => cloud.flush().catch(() => console.warn("Storage retry pending")), 2000).unref();
const cases = new Map(
  db
    .prepare("SELECT * FROM cases")
    .all()
    .map((row) => [row.id, open(row)]),
);
function save(c) {
  const data = seal(c);
  db.prepare("INSERT OR REPLACE INTO cases VALUES(?,?)").run(c.id, data);
  cloud?.put("case:" + c.id, data);
  cases.set(c.id, c);
}
const blocked = (c) =>
  !!db.prepare("SELECT id FROM blocked WHERE id=?").get(c.contact);
function log(c, text, role = "event") {
  if (text) c.history.push({ text, role, time: Date.now() });
}
function create(e, key, scope) {
  const tenant = hash(key || scope),
    id = hash(tenant + e.ndr_id);
  if (cases.has(id)) return cases.get(id);
  const c = {
    id,
    key,
    scope,
    awb: e.awb,
    brand: e.brand,
    city: e.address.city,
    lang: e.customer.preferred_language || "en",
    reason: e.reason_code,
    contact: hash(tenant + (e.customer.phone || e.awb)),
    ndr: e.ndr_id,
    status: "waiting",
    history: [],
    start: Date.now(),
    last: Date.now(),
  };
  log(
    c,
    "NDR received · " +
      c.reason +
      (e.attempted_at ? " · " + e.attempted_at : ""),
  );
  if (blocked(c)) c.status = "blocked";
  else log(c, opening(c), "agent");
  save(c);
  return c;
}
const reasons = [
  "CUSTOMER_NOT_REACHABLE",
  "ADDRESS_ISSUE",
  "COD_NOT_READY",
  "CUSTOMER_REFUSED",
  "FUTURE_DELIVERY_REQUESTED",
];
function demo(reason, lang) {
  const i = reasons.indexOf(reason),
    awb = "DLV" + (10000000 + Math.floor(Math.random() * 89999999));
  return create(
    {
      awb,
      ndr_id: randomUUID(),
      brand: ["Wakefit", "Plum", "boAt", "Bewakoof", "Mamaearth"][i],
      reason_code: reason,
      address: { city: "Bengaluru" },
      customer: { preferred_language: lang },
    },
    "",
    "demo",
  );
}
const locks = new Map();
function serial(id, fn) {
  const prev = locks.get(id) || Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(fn)
    .finally(() => {
      if (locks.get(id) === next) locks.delete(id);
    });
  locks.set(id, next);
  return next;
}
async function commit(c) {
  const { write, intent, text } = c.job;
  const token = hash(c.id + write.path + JSON.stringify(write.body));
  c.status = "review";
  log(c, "Submitting " + write.path);
  save(c);
  await cloud?.flush();
  try {
    if (c.key)
      await client(c.key).request(
        "/shipments/" + encodeURIComponent(c.awb) + "/" + write.path,
        write.body,
        token,
        (s) => {
          log(c, "Retry · " + s);
          save(c);
        },
      );
  } catch (err) {
    c.status = "review";
    log(c, "Write unconfirmed · " + err.message);
    save(c);
    throw Error("write");
  }
  log(
    c,
    (c.key ? "TMS" : "Simulation") +
      " accepted · " +
      (intent === "prepaid"
        ? "payment link requested · payment pending"
        : write.path),
  );
  c.status = intent === "opt_out" ? "blocked" : "resolved";
  c.end = Date.now();
  c.intent = intent;
  if (!blocked(c))
    log(c, intent === "prepaid" ? say(c, "paymentPending") : text, "agent");
  else if (intent === "opt_out") log(c, "Opt-out confirmed");
  delete c.job;
  delete c.pending;
  save(c);
}
function addressView(c) {
  if (!(["active","waiting"].includes(c.status) || awaitingLateReply(c)) ||
      (c.pending && c.pending.action !== "address_update") ||
      (!c.addr && c.reason !== "ADDRESS_ISSUE")) return null;
  const a = c.addr || {};
  const line = (a.line1 || "").replace(/,\s*behind\s+[^,]+(?:,.*)?$/i,"");
  const parts = line.match(/^((?:(?:flat|house|plot|door|unit|apt)\s*)?[A-Za-z]?\d[\w/-]*)(?:[,\s]+(.*))?$/i);
  return {house:parts?.[1] || "", street:parts ? parts[2] || "" : line,
    landmark:a.landmark || a.line1?.match(/,\s*(behind\s+[^,]+)/i)?.[1] || "",city:a.city || c.city || "",pincode:a.pincode || "",
    confirming:!!c.pending, rejected:!!a.pincode && a.pincode===c.rejectedPin};
}
async function message(c, t, mode, replay = false, fields) {
  const start = c.history.length;
  if (mode === "sync" && c.scope === "ops") {
    const shipment = await client(c.key).request(
      "/shipments/" + encodeURIComponent(c.awb),
    );
    c.delivery = shipment.status;
    log(c, "TMS status · " + c.delivery);
  } else if (mode === "retry" && c.job) await commit(c);
  else if (
    mode === "take" &&
    (["waiting", "active"].includes(c.status) || awaitingLateReply(c)) &&
    !blocked(c)
  ) {
    c.status = "human";
    delete c.intent;
    log(c, "Operator took over");
  } else if (
    mode === "reply" &&
    c.status === "human" &&
    !blocked(c) &&
    !prohibited.test(t)
  ) {
    delete c.intent;
    log(c, t, "operator");
  } else if (mode === "resume" && c.status === "human" && !blocked(c)) {
    const last = c.history.findLast((h) => h.role !== "event");
    c.status = "active";
    delete c.intent;
    delete c.pending;
    log(c, "Automation resumed");
    if (last?.role === "customer") {
      delete c.date;
      delete c.slot;
      return message(c, last.text, "customer", true);
    }
    log(c, say(c, "redirect"), "agent");
  } else if (mode !== "customer") throw Error("invalid");
  else if (stop(t) && c.status !== "blocked" && c.job?.intent !== "opt_out") {
    db.prepare("INSERT OR IGNORE INTO blocked VALUES(?)").run(c.contact);
    cloud?.put("block:" + c.contact, seal({contact:c.contact}));
    log(c, "Opt-out received");
    c.job = await turn(c, t);
    await commit(c);
  } else if (c.job) await commit(c);
  else if (!blocked(c) && ["waiting", "active", "human"].includes(c.status)) {
    if (awaitingLateReply(c)) {
      c.status = "active";
      delete c.intent;
      log(c, "Customer replied after reminder · agent resumed");
    }
    if (!replay) log(c, t, "customer");
    c.replied = true;
    if (c.status !== "human") {
      c.status = "active";
      let result;
      try {
        const serviceable = async pin => c.key
          ? (await client(c.key).request("/pincodes/" + pin)).serviceable
          : !/^(\d)\1{5}$/.test(pin);
        result = await turn(c, t, serviceable, Date.now(), fields);
      } catch {
        result = { intent: "ops", text: say(c, "ops") };
      }
      log(c, "Agent · " + result.intent);
      if (result.write) {
        c.job = result;
        await commit(c);
      } else {
        log(c, result.text, "agent");
        if (result.intent === "close_politely") c.status = "closed";
        if (result.intent === "ops") c.status = "human";
      }
    }
  }
  save(c);
  return {
    messages: c.history
      .slice(start)
      .filter((x) => x.role === "agent")
      .map(({ text }) => ({ text })),
  };
}
export const voiceCase =
  env.LOCAL_VOICE_SESSION === "true" &&
  env.DB_PATH === ":memory:" &&
  env.HOST === "127.0.0.1" &&
  env.VOICE_TEST_AWB === "LOCAL-TEST"
    ? create(
        {
          awb: "LOCAL-TEST",
          ndr_id: randomUUID(),
          brand: voiceDemo.brand,
          reason_code: voiceDemo.reason,
          address: { city: "Bengaluru" },
          customer: { preferred_language: voiceDemo.lang },
        },
        "",
        "ops",
      )
    : null;
if (!voiceCase && ![...cases.values()].some((c) => c.scope === "demo")) {
  for (const [i, r] of reasons.entries())
    demo(r, ["en", "hinglish", "hi", "ta", "en"][i]);
}
await cloud?.flush();
const opsVoice = env.OPS_VOICE_TEST === "true" && env.VOICE_ENABLED === "true" &&
  env.VOICE_TEST_AWB === "OPS-TEST" && !!(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_FROM);
let verificationTimes = [];
async function poll() {
  try {
    let count = 0;
    for await (const e of client(env.TMS_API_KEY).events()) {
      create(e, env.TMS_API_KEY, "ops");
      if (++count % 50 === 0) await cloud?.flush();
    }
    await cloud?.flush();
  } catch {
    console.warn("Feed unavailable, will retry");
  }
  setTimeout(poll, 300000);
}
if (env.TMS_API_KEY && env.OPS_TOKEN) poll();
const reminderTimer = setInterval(() => {
  for (const c of cases.values()) {
    if (c.status !== "waiting" || blocked(c) || locks.has(c.id)) continue;
    const event = idle(
      c,
      Date.now(),
      c.voiceTest ? 30000 : Number(env.REMINDER_MINUTES || 30) * 60000,
    );
    if (!event) continue;
    log(c, event, event === "handoff" ? "event" : "agent");
    save(c);
    if (event === "handoff" && !blocked(c) &&
        (env.OPS_VOICE_TEST !== "true" || (c.voiceTest && Date.now() < c.voiceDeadline))) {
      Promise.resolve(cloud?.flush()).then(() => blocked(c) ||
        (c.voiceTest && Date.now() >= c.voiceDeadline) ? undefined : voice(c))
        .then((result) => {
          if (result) {
            c.voiceFinished = result;
            log(c, result);
            save(c);
          }
        })
        .catch(() => {
          c.voiceFinished = "Voice event unavailable";
        });
    }
  }
}, 5000);
const files = {
  "/": "index.html",
  "/app.js": "app.js",
  "/style.css": "style.css",
  "/wakefit.wav": "wakefit.wav",
};
const listener = http
  .createServer(async (req, res) => {
    function json(data, status = 200) {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(data));
    }
    try {
      const path = req.url.split("?")[0];
      if (path === "/wakefit.wav") {
        const bytes = fs.readFileSync("wakefit.wav");
        const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || "");
        const start = range ? Number(range[1]) : 0;
        const end = Math.min(range?.[2] ? Number(range[2]) : bytes.length-1, bytes.length-1);
        if (start > end) {
          res.writeHead(416, {"Content-Range":"bytes */"+bytes.length});
          return res.end();
        }
        res.writeHead(range ? 206 : 200, {
          "Content-Type":"audio/wav", "Accept-Ranges":"bytes", "Content-Length":end-start+1,
          "Cache-Control":"public, max-age=86400",
          ...(range ? {"Content-Range": "bytes "+start+"-"+end+"/"+bytes.length} : {})
        });
        return res.end(bytes.subarray(start,end+1));
      }
      if (Object.hasOwn(files, path)) {
        res.setHeader(
          "Content-Type",
          {
            "/": "text/html",
            "/app.js": "text/javascript",
            "/style.css": "text/css",
          }[path] + "; charset=utf-8",
        );
        return res.end(fs.readFileSync(files[path]));
      }
      const scope =
        env.OPS_TOKEN && req.headers.authorization === "Bearer " + env.OPS_TOKEN
          ? "ops"
          : "demo";
      if (path === "/api/customer") {
        const c = cases.get(req.headers["x-chat"]);
        if (!c || c.scope === "eval") return json({}, 404);
        return json({
          list: [
            {
              id: c.id,
              brand: c.brand,
              status: c.status,
              history: c.history.filter((x) => x.role !== "event"),
              address: addressView(c),
              lang: c.lang,
              queued: awaitingLateReply(c),
              hint: c.status === "active" && !c.pending ? addressPrompt(c) : "",
            },
          ],
          scope: "chat",
        });
      }
      if (path === "/api/list") {
        if (
          req.headers.authorization?.trim() !== "Bearer" &&
          req.headers.authorization &&
          scope === "demo"
        )
          return json({ error: "Invalid ops token" }, 401);
        const list = [...cases.values()]
          .filter((c) => c.scope === scope)
          .map((item) => {
            const {
              id,
              awb,
              brand,
              status,
              reason,
              lang,
              start,
              end,
              intent,
              history,
              job,
              delivery,
            } = item;
            return {
              queued: awaitingLateReply(item),
              address: addressView(item),
              hint:
                status === "active" && !item.pending ? addressPrompt(item) : "",
              id,
              awb,
              brand,
              status,
              reason,
              lang,
              start,
              end,
              intent,
              history,
              retry: !!job,
              delivery,
            };
          });
        const visible = [...cases.values()].filter((c) => c.scope === scope);
        const policies =
          scope === "ops"
            ? Object.fromEntries(
                [...new Set(list.map((c) => c.brand))].map((brand) => [
                  brand,
                  policy({ brand, scope }),
                ]),
              )
            : {};
        return json({
          list,
          scope,
          costs: report(visible),
          voiceTest: scope === "ops" && opsVoice,
          storage: scope === "ops" ? (cloud ? "Neon" : "SQLite") : undefined,
          policies,
          model: env.OLLAMA_MODEL || null,
        });
      }
      if (
        req.method !== "POST" ||
        !req.headers["content-type"]?.startsWith("application/json")
      )
        return json({}, 404);
      let raw = "";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 8192) return json({}, 413);
      }
      const b = JSON.parse(raw),
        isEval = path.startsWith("/api/eval/");
      if (path === "/api/voice-test") {
        if (scope !== "ops" || !opsVoice || b.confirm !== "CALL" || b.consent !== true) return json({},403);
        if (typeof b.to !== "string" || !/^\+[1-9]\d{7,14}$/.test(b.to))
          return json({error:"Enter a phone number with its country code."},400);
        verificationTimes = verificationTimes.filter(t=>Date.now()-t<60000);
        if (verificationTimes.length >= 5) return json({error:"Please wait a minute before trying again."},429);
        verificationTimes.push(Date.now());
        if (!await approvedRecipient(b.to))
          return json({error:"This number is not approved for this Twilio account. No call scheduled. Try Voice preview."},403);
        if ([...cases.values()].some(c => c.voiceTest && Date.now()-c.start < 300000))
          return json({error:"Wait five minutes between voice tests."},429);
        const c = create({awb:"OPS-TEST", ndr_id:randomUUID(), brand:voiceDemo.brand,
          reason_code:voiceDemo.reason, address:{city:"Bengaluru"},
          customer:{preferred_language:"en",phone:b.to}}, "", "ops");
        if (blocked(c)) return json({error:"This recipient opted out. No call scheduled."},403);
        c.voiceTest = true;
        c.voiceRecipient = b.to;
        c.voiceDeadline = Date.now()+120000;
        log(c, "Voice test armed. Reply within 60 seconds to cancel.");
        save(c);
        await cloud?.flush();
        return json({id:c.id});
      }
      if (path === "/api/policy") {
        if (scope !== "ops") return json({}, 403);
        if (
          ![...cases.values()].some(
            (c) => c.scope === "ops" && c.brand === b.brand,
          ) ||
          !configure(scope, b.brand, b.settings)
        )
          return json(
            { error: "Choose at least one supported language." },
            400,
          );
        db.prepare("INSERT OR REPLACE INTO policies VALUES(?,?)").run(
          b.brand,
          JSON.stringify(policy({ scope, brand: b.brand })),
        );
        cloud?.put("policy:" + hash(b.brand), seal({brand:b.brand,settings:policy({scope,brand:b.brand})}));
        await cloud?.flush();
        return json({ ok: true });
      }
      if (isEval && env.ENABLE_EVAL !== "true") return json({}, 404);
      if (path === "/api/eval/conversations") {
        if (!/^[\w-]{1,80}$/.test(b.awb) || !b.tms_api_key)
          return json({}, 400);
        const key = b.tms_api_key;
        const e = (
          await client(key).request("/ndr?awb=" + encodeURIComponent(b.awb))
        ).data.find((x) => x.awb === b.awb);
        if (!e) return json({}, 404);
        const c = create(
          e,
          key,
          key === env.TMS_API_KEY && env.OPS_TOKEN ? "ops" : "eval",
        );
        c.evalEnabled = true;
        save(c);
        await cloud?.flush();
        return json({
          conversation_id: c.id,
          messages: blocked(c)
            ? []
            : c.history
                .filter((x) => x.role === "agent")
                .slice(0, 1)
                .map(({ text }) => ({ text })),
        });
      }
      if (
        path === "/api/demo" &&
        scope === "demo" &&
        reasons.includes(b.reason) &&
        ["en", "hi", "ta", "hinglish"].includes(b.lang)
      )
      {
        const id = demo(b.reason, b.lang).id;
        await cloud?.flush();
        return json({id});
      }
      const match = path.match(/^\/api\/eval\/conversations\/(\w+)\/messages$/);
      if (!match && path !== "/api/chat") return json({}, 404);
      const c = cases.get(match?.[1] || b.id);
      if (
        !c ||
        !(match
          ? c.evalEnabled
          : c.scope === scope ||
            (c.scope === "ops" &&
              b.mode === "customer" &&
              req.headers["x-chat"] === c.id))
      )
        return json({}, 404);
      const mode = match ? "customer" : b.mode;
      let fields;
      if (path === "/api/chat" && mode === "customer" && b.address) {
        fields = {};
        for (const name of ["house","street","landmark","city","pincode"]) {
          const value = b.address[name];
          if (typeof value !== "string" || !value.trim() || value.length > 120 || /[\r\n]/.test(value))
            return json({error:"Check the "+name+" field."},400);
          fields[name] = value.trim();
        }
        if (!/\d/.test(fields.house) || !/[\p{L}]{1}/u.test(fields.street) ||
            !/^[1-9]\d{5}$/.test(fields.pincode))
          return json({error:"Check the house number, street and six-digit PIN."},400);
        b.text = [fields.house,fields.street,fields.landmark,fields.city,fields.pincode].join(", ");
      }
      if (
        ["reply", "customer"].includes(mode) &&
        (!b.text?.trim() || b.text.length > 1500)
      )
        return json({}, 400);
      return json(await serial(c.id, async () => {
        if (fields && !addressView(c)) throw Error("case changed");
        const result = await message(c, b.text, mode, false, fields);
        await cloud?.flush();
        return result;
      }));
    } catch (e) {
      json(
        {
          error:
            e.message === "write" ? "Write awaiting review" : "Request failed",
        },
        503,
      );
    }
  })
  .listen(Number(env.PORT || 3920), env.HOST || "127.0.0.1", () =>
    console.log("Dellivery server ready on port " + listener.address().port),
  );
export function closeVoiceSession() {
  if (!voiceCase) return;
  clearInterval(reminderTimer);
  listener.close();
  listener.closeAllConnections();
}
