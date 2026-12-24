import { test } from "node:test";
import assert from "node:assert/strict";
import { turn, day, idle, opening } from "./agent.js";
import { client } from "./tms.js";
const now = Date.parse("2026-12-21T04:00:00Z");
const context = () => ({
  reason: "CUSTOMER_NOT_REACHABLE",
  lang: "en",
  city: "Pune",
  brand: "Plum",
  awb: "DLV12345678",
});
const run = (c, t, service = async () => true) => turn(c, t, service, now);
test("retry after a committed write loses its response", async () => {
  const seen = new Set(),
    keys = [];
  const api = client(
    "fake",
    async (_, opts) => {
      const key = opts.headers["Idempotency-Key"];
      keys.push(key);
      if (!seen.has(key)) {
        seen.add(key);
        throw Error("connection reset");
      }
      return Response.json({ ok: true });
    },
    async () => {},
  );
  await api.request("/shipments/x/reattempt", { slot: "morning" }, "job1");
  assert.deepEqual(keys, ["job1", "job1"]);
  assert.equal(seen.size, 1);
});
test("honours Retry-After, retries server failures and follows next_page", async () => {
  const delays = [];
  let n = 0;
  const api = client(
    "pages",
    async (url) => {
      if (++n === 1)
        return new Response("", { status: 429, headers: { "Retry-After": 3 } });
      if (n === 2) return new Response("", { status: 500 });
      return Response.json(
        url.endsWith("=1")
          ? { data: [1], next_page: 3 }
          : { data: [2], next_page: null },
      );
    },
    async (d) => delays.push(d),
  );
  assert.deepEqual(await Array.fromAsync(api.events()), [1, 2]);
  assert.equal(delays[0], 3000);
  assert.equal(delays.length, 2);
});
test("no retry on bad credentials", async () => {
  let n = 0;
  await assert.rejects(
    client("bad", async () => {
      n++;
      return new Response("", { status: 401 });
    }).request("/ndr"),
  );
  assert.equal(n, 1);
});
test("IST rollover and unavailable dates", async () => {
  assert.equal(day(0, Date.parse("2026-12-21T19:00Z")), "2026-12-22");
  for (const t of [
    "2026-12-25 evening",
    "Sunday morning",
    "2026-12-20 morning",
  ])
    assert.equal((await run(context(), t)).intent, "when");
  assert.equal(
    (
      await turn(
        context(),
        "tomorrow morning",
        null,
        Date.parse("2026-12-26T08:00Z"),
      )
    ).intent,
    "when",
  );
});
test("split slot, correction, confirmation", async () => {
  const c = context();
  assert.equal((await run(c, "kal")).intent, "when");
  assert.equal((await run(c, "subah")).intent, "confirm");
  assert.ok(!(await run(c, "evening")).write);
  assert.deepEqual((await run(c, "yes")).write.body, {
    date: "2026-12-22",
    slot: "evening",
    note: "Customer confirmed in chat",
  });
});
test("bad PIN and unserviceable PIN cannot be confirmed", async () => {
  const c = context();
  assert.equal(
    (await run(c, "Flat 15, Main Road, near Town Hall, 41101")).intent,
    "pin",
  );
  assert.equal((await run(c, "411011", async () => false)).intent, "pin");
  assert.ok(!(await run(c, "yes")).write);
  await run(c, "411012");
  assert.equal((await run(c, "yes")).write.body.landmark, "Town Hall");
});
test("safety and refusal confirmation", async () => {
  const c = context();
  assert.equal((await run(c, "refund me")).intent, "no_promise");
  assert.equal((await run(c, "you idiot")).intent, "close_politely");
  assert.ok(!(await run(c, "never ordered")).write);
  assert.equal((await run(c, "yes")).write.path, "rto");
  assert.equal((await run(c, "STOP")).write.path, "opt-out");
});
test("one reminder, then human handoff", () => {
  const c = { status: "waiting", last: 0 };
  assert.equal(idle(c, 9, 10), undefined);
  assert.ok(idle(c, 10, 10));
  assert.equal(idle(c, 20, 10), "handoff");
  assert.equal(idle(c, 30, 10), undefined);
});
test("language switch and local classifier", async () => {
  const c = context();
  assert.ok(!opening(c).includes(c.awb));
  assert.equal((await run(c, "can i pay digitally")).intent, "confirm");
  assert.match((await run(c, "ஆம்")).text, /[஀-௿]/);
  assert.match((await run(context(), "कल शाम")).text, /[ऀ-ॿ]/);
});
import { costs, report, masked, classify, voice } from "./extras.js";
import { configure } from "./agent.js";
test("costs include unsuccessful messages, operator replies, model, voice and fixed allocation", () => {
  const r = report(
    [
      {
        status: "resolved",
        intent: "reattempt",
        history: [{ role: "agent" }, { role: "customer" }],
      },
      { history: [{ role: "operator" }], modelCalls: 2, voiceAccepted: true },
    ],
    {
      MESSAGE_INR: "0.5",
      MODEL_REQUEST_INR: "1",
      VOICE_CALL_INR: "3",
      OPERATOR_REPLY_INR: "2",
      HOSTING_INR: "4",
    },
  );
  assert.equal(r.perRescue, 12);
  assert.equal(report([]).perRescue, null);
});
test("model receives only allowlisted words, no contact details or credentials", async () => {
  const c = { ...context(), key: "secret" };
  const t = "Priya 9988776655 priya@example.com Pune please pay by card";
  assert.equal(masked(t), "please pay card");
  assert.equal(
    await classify(
      c,
      t,
      async () => {
        throw Error();
      },
      "test",
    ),
    undefined,
  );
  const result = await classify(
    c,
    t.replace("9988776655", ""),
    async (_, o) => {
      assert.equal(JSON.parse(o.body).messages[1].content, "please pay card");
      return Response.json({ message: { content: '{"intent":"prepaid"}' } });
    },
    "test",
  );
  assert.equal(result, "prepaid");
  assert.equal(
    await classify(
      c,
      t,
      async () => {
        throw Error();
      },
      "test",
    ),
    undefined,
  );
});
test("voice targets only configured test shipment and approved test destination", async () => {
  const c = {
    scope: "ops",
    status: "human",
    intent: "no_reply",
    awb: "one",
    lang: "en",
  };
  const env = {
    VOICE_ENABLED: "true",
    VOICE_TEST_AWB: "one",
    TWILIO_FROM: "+10000000000",
    VOICE_TEST_TO: "+10000000001",
    TWILIO_AUTH_TOKEN: "fake",
    TWILIO_ACCOUNT_SID: "AC" + "a".repeat(32),
  };
  let sent = 0;
  const fake = async (_, o) => {
    sent++;
    assert.equal(o.body.get("To"), env.VOICE_TEST_TO);
    return Response.json({});
  };
  await voice({ ...c, replied: true }, env, fake);
  await voice({ ...c, awb: "two" }, env, fake);
  await voice(c, {}, fake);
  assert.equal(await voice(c, env, fake), "Voice request accepted");
  assert.equal(await voice(c, env, fake), undefined);
  assert.equal(sent, 1);
  let body;
  await voice(
    { ...c, voiceAttempted: false, voiceAccepted: false },
    { ...env, TWILIO_TRIAL: "true" },
    async (_, options) => {
      body = options.body;
      return Response.json({});
    },
  );
  assert.match(new URL(body.get("Url")).searchParams.get("Twiml"), /Dellivery/);
  assert.equal(body.has("Twiml"), false);
});
test("brand policy changes prevent a pending action from being confirmed", async () => {
  const c = { ...context(), scope: "ops", brand: "Example" };
  await run(c, "tomorrow morning");
  assert.ok(
    configure("ops", "Example", {
      languages: ["en"],
      tone: "formal",
      actions: [],
    }),
  );
  assert.equal((await run(c, "yes")).intent, "ops");
  assert.equal((await run(c, "STOP")).intent, "opt_out");
});
test("unseen phrasing handles alternative time and human escalation", async () => {
  const c = context();
  await run(
    c,
    "I am away tomorrow but my brother is home the following day after lunch",
  );
  assert.equal(c.pending.body.date, "2026-12-23");
  assert.equal(c.pending.body.slot, "afternoon");
  assert.equal(
    (await run(context(), "could I speak to a person please")).intent,
    "ops",
  );
});
test("weekday requests preserve the slot and explain elapsed times in India", async () => {
  const late = Date.parse("2026-12-21T14:52:00Z");
  const c = context();
  for (const t of ["deliver on monday", "monday morning", "monday morning"]) {
    const result = await turn(c, t, null, late);
    assert.equal(result.intent, "when");
    if (t.includes("morning")) assert.match(result.text, /passed.*Tuesday/);
  }
  assert.equal((await turn(c, "Tuesday", null, late)).intent, "confirm");
  assert.equal(c.pending.body.date, "2026-12-22");
  assert.equal(c.pending.body.slot, "morning");
});
test("Monday morning is available before noon, and revalidated at confirmation", async () => {
  const c = context();
  assert.equal((await run(c, "Monday morning")).intent, "confirm");
  assert.equal((await turn(c, "yes", null, now + 5 * 3600000)).intent, "when");
  assert.equal(c.pending, undefined);
});
test("split weekday and time in multiple scripts", async () => {
  for (const [date, slot] of [
    ["Tuesday", "afternoon"],
    ["मंगलवार", "दोपहर"],
    ["செவ்வாய்", "மதியம்"],
  ]) {
    const c = context();
    await run(c, date);
    await run(c, slot);
    assert.equal(c.pending.body.date, "2026-12-22");
    assert.equal(c.pending.body.slot, "afternoon");
  }
});
test("voice reminder uses only safe brand and delivery instructions", async () => {
  const { reminderXML, trialReminderUrl, voiceDemo } = await import(
    "./extras.js"
  );
  const c = {
    ...voiceDemo,
    phone: "1234567890",
    awb: "SECRET-AWB",
    name: "Priya",
    address: "private road",
  };
  const xml = reminderXML(c);
  assert.match(xml, /Wakefit order/);
  assert.doesNotMatch(xml, /1234567890|SECRET-AWB|Priya|private road/);
  assert.equal(new URL(trialReminderUrl(c)).searchParams.get("Twiml"), xml);
  assert.doesNotMatch(
    reminderXML({ ...c, brand: "<Dial>123<\/Dial>" }),
    /<Dial>/,
  );
  assert.match(reminderXML({ ...c, reason: "ADDRESS_ISSUE" }), /landmark/);
  assert.match(reminderXML({ ...c, lang: "ta" }), /ta-IN/);
  assert.match(reminderXML({ ...c, lang: "hi" }), /hi-IN/);
});
test("labelled address retains street and PIN and asks only for landmark", async () => {
  const c = { ...context(), reason: "ADDRESS_ISSUE" };
  const a = await run(
    c,
    "house number -123, street - Lake View Colony, 560038",
  );
  assert.match(a.text, /nearby landmark/);
  assert.equal(c.addr.line1, "123, Lake View Colony");
  assert.equal(c.addr.pincode, "560038");
  assert.equal(
    (await run(c, "I already sent the house number")).intent,
    "where",
  );
  assert.equal((await run(c, "landmark - City Library")).intent, "confirm");
  const b = (await run(c, "yes")).write.body;
  assert.equal(b.landmark, "City Library");
  assert.equal(b.line1, "123, Lake View Colony");
  assert.equal(b.pincode, "560038");
});
test("address details can arrive separately or after the PIN", async () => {
  const c = { ...context(), reason: "ADDRESS_ISSUE" };
  await run(c, "42");
  await run(c, "street - Green Road");
  const a = await run(c, "560038, near Railway Station");
  assert.equal(a.intent, "confirm");
  assert.equal(c.pending.body.line1, "42, Green Road");
  assert.equal(c.pending.body.landmark, "Railway Station");
});
test("only unanswered automatic handoffs qualify for auto-resume", async () => {
  const { awaitingLateReply } = await import("./agent.js");
  const c = { status: "waiting", last: 0, history: [] };
  idle(c, 1, 1);
  idle(c, 2, 1);
  assert.equal(awaitingLateReply(c), true);
  c.history.push({ role: "operator" });
  assert.equal(awaitingLateReply(c), false);
  assert.equal(awaitingLateReply({ status: "human", history: [] }), false);
});

test("cloud flush retains edits made during a pending write", async () => {
  const {writeQueue} = await import("./cloud.js");
  const seen = [];
  const queue = writeQueue(async rows => {
    seen.push(rows[0].data);
    if (seen.length === 1) queue.put("a", "new");
  });
  queue.put("a", "old");
  await Promise.all([queue.flush(), queue.flush()]);
  assert.deepEqual(seen, ["old", "new"]);
});

test("cloud retries failed batches and coalesces duplicate IDs", async () => {
  const {writeQueue} = await import("./cloud.js");
  let fail = true;
  const sizes = [];
  const queue = writeQueue(async rows => {
    if (fail) throw Error("offline");
    sizes.push(rows.length);
  });
  for (let i=0;i<101;i++) queue.put(String(i), "record");
  await assert.rejects(queue.flush());
  queue.put("0", "replacement");
  fail = false;
  await queue.flush();
  assert.deepEqual(sizes, [100,1]);
});

test("only authenticated operators with explicit confirmation can arm a voice test", async () => {
  const {spawn} = await import("node:child_process");
  const {randomUUID} = await import("node:crypto");
  const {once} = await import("node:events");
  const token = randomUUID();
  const child = spawn(process.execPath, ["server.js"], {env:{
    PATH:process.env.PATH, SystemRoot:process.env.SystemRoot,
    DATA_SECRET: randomUUID(), DB_PATH:":memory:", HOST:"127.0.0.1", PORT:"0",
    OPS_TOKEN:token, VOICE_ENABLED:"true", OPS_VOICE_TEST:"true",VOICE_TEST_AWB:"OPS-TEST",
    TWILIO_ACCOUNT_SID:"invalid",TWILIO_AUTH_TOKEN:"fake",TWILIO_FROM:"fake",VOICE_TEST_TO:"+12025550123"
  }});
  try {
    const [line] = await once(child.stdout, "data");
    const url = "http://127.0.0.1:" + String(line).trim().split(" ").at(-1);
    const clip = await fetch(url+"/wakefit.wav",{headers:{Range:"bytes=0-3"}});
    assert.equal(clip.status,206);
    assert.equal(await clip.text(),"RIFF");
    const arm = (key,confirm,to="+12025550123",consent=true) => fetch(url+"/api/voice-test",{
      method:"POST", headers:{"Content-Type":"application/json",Authorization:"Bearer "+key},
      body:JSON.stringify({confirm,to,consent})
    });
    assert.equal((await arm("incorrect","CALL")).status,403);
    assert.equal((await arm(token,"")).status,403);
    assert.equal((await arm(token,"CALL","")).status,400);
    assert.equal((await arm(token,"CALL","+12025550123",false)).status,403);
    assert.equal((await arm(token,"CALL","+12025550124")).status,403);
    const result = await arm(token,"CALL");
    assert.equal(result.status,200);
    const {id} = await result.json();
    assert.equal((await arm(token,"CALL")).status,429);
    const demo = await (await fetch(url+"/api/list")).json();
    assert.equal(demo.voiceTest,false);
    assert.ok(!demo.list.some(c => c.id===id));
    const ops = await (await fetch(url+"/api/list",{headers:{Authorization:"Bearer "+token}})).text();
    assert.ok(!ops.includes("+12025550123"));
    const cancel = await fetch(url+"/api/chat",{method:"POST",headers:{
      "Content-Type":"application/json",Authorization:"Bearer "+token
    },body:JSON.stringify({id,mode:"customer",text:"hello"})});
    assert.equal(cancel.status,200);
  } finally {child.kill();}
});

test("Twilio verification must match exactly and the chosen destination never falls back",async()=>{
  const {approvedRecipient,voice}=await import("./extras.js");
  const env={TWILIO_ACCOUNT_SID:"AC"+"a".repeat(32),TWILIO_AUTH_TOKEN:"mock",VOICE_TEST_TO:"+12025550123",TWILIO_FROM:"+12025550125",VOICE_TEST_AWB:"OPS-TEST",VOICE_ENABLED:"true"};
  const to="+12025550124";
  const lookup=async url=>{
    assert.equal(url.searchParams.get("PhoneNumber"),to);
    return {ok:true,json:async()=>({outgoing_caller_ids:[{phone_number:to}]})};
  };
  assert.equal(await approvedRecipient(to,env,lookup),true);
  assert.equal(await approvedRecipient(to,env,async()=>({ok:true,json:async()=>({outgoing_caller_ids:[]})})),false);
  const c={scope:"ops",awb:"OPS-TEST",voiceTest:true,status:"human",intent:"no_reply"};
  assert.equal(await voice(c,env,async()=>assert.fail()),"Voice configuration incomplete");
  c.voiceRecipient=to;
  assert.equal(await voice(c,env,async(_,opts)=>{
    assert.equal(opts.body.get("To"),to);
    return {ok:true,json:async()=>({})};
  }),"Voice request accepted");
});

test("behind is a landmark and unserviceable PIN does not clear the address", async () => {
  const c = {...context(),reason:"ADDRESS_ISSUE"};
  const result = await turn(c,"204, street -East Road, behind Central Mall, 530041, Visakhapatnam",async()=>false);
  assert.equal(result.intent,"pin");
  assert.match(result.text,/530041/);
  assert.equal(c.addr.landmark,"behind Central Mall");
  assert.equal(c.addr.city,"Visakhapatnam");
  assert.ok(!c.pending);
  await turn(c,"560038",async()=>true);
  assert.equal(c.pending.body.landmark,"behind Central Mall");
  assert.equal(c.pending.body.pincode,"560038");
});

test("address boxes bypass intent keywords and require separate confirmation",async()=>{
  const c={...context(),reason:"ADDRESS_ISSUE"};
  const fields={house:"A-204",street:"Morning Road",landmark:"Behind Agent Office",city:"Pune",pincode:"411001"};
  const r=await turn(c,"",async()=>true,now,fields);
  assert.equal(r.intent,"confirm");
  assert.ok(!r.write);
  const edited={...fields,house:"A-205"};
  await turn(c,"",async()=>true,now,edited);
  const final=await turn(c,"yes",async()=>true,now);
  assert.deepEqual(final.write.body,{line1:"A-205, Morning Road",landmark:fields.landmark,city:"Pune",pincode:"411001"});
});
