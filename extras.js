const vocabulary = new Set(
  "today tomorrow following next day after before later again deliver delivery morning afternoon evening lunch dinner breakfast tonight cannot not unavailable away available home instead come back please reschedule postpone change address payment online digitally pay link prepaid card cash speak call person support help operator human need could can someone try return refuse reject want order cancel keep only kal parso aaj subah shaam dopahar nahi chahiye bhejo ghar wapas सुबह शाम दोपहर कल परसों आज चाहिए नहीं நாளை இன்று காலை மாலை மதியம்".split(
    " ",
  ),
);
export function masked(text) {
  // Only intent vocabulary survives. Never serialize the case, name or history.
  return (
    text
      .toLowerCase()
      .replace(/\S+@\S+|https?:\/\/\S+/g, " ")
      .match(/[\p{L}\p{M}]+/gu) || []
  )
    .filter((word) => vocabulary.has(word))
    .slice(0, 50)
    .join(" ");
}
const labels = ["when", "where", "prepaid", "ops", "redirect"];
export async function classify(
  c,
  text,
  send = fetch,
  model = process.env.OLLAMA_MODEL,
) {
  const words = masked(text);
  if (
    !model ||
    !words ||
    c.addr ||
    c.reason === "ADDRESS_ISSUE" ||
    /address|street|road|landmark|flat|\d/.test(text)
  )
    return;
  try {
    const r = await send("http://127.0.0.1:11434/api/chat", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(12000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        stream: false,
        options: { temperature: 0, num_predict: 32, num_ctx: 2048 },
        format: {
          type: "object",
          properties: { intent: { type: "string", enum: labels } },
          required: ["intent"],
        },
        messages: [
          {
            role: "system",
            content:
              "Classify delivery support keywords. when = change delivery time or try again. where = change address. prepaid = request digital payment. ops = request a human. redirect = unclear or other. Examples: speak person -> ops. someone call support -> ops. come back home again -> when. pay card -> prepaid. Prioritize requests to speak with a person as ops.",
          },
          { role: "user", content: words },
        ],
      }),
    });
    if (!r.ok) return;
    const data = await r.json();
    c.modelCalls = (c.modelCalls || 0) + 1;
    const { intent } = JSON.parse(data.message.content);
    if (labels.includes(intent)) return intent;
  } catch {
    /* Offline fallback */
  }
}
export function costs(usage, rescued, env = process.env) {
  const rows = [
    ["Messaging", usage.messages, "messages", "MESSAGE_INR", 0.5],
    ["Model inference", usage.models, "local requests", "MODEL_REQUEST_INR", 0],
    [
      "Operator time",
      usage.replies,
      "operator replies",
      "OPERATOR_REPLY_INR",
      0,
    ],
    ["Voice", usage.calls, "accepted requests", "VOICE_CALL_INR", 0],
    ["Hosting", 1, "inbox allocation", "HOSTING_INR", 0],
  ].map(([label, count, unit, key, fallback]) => {
    const rate = Number(env[key] || fallback);
    const valid = Number.isFinite(rate) && rate >= 0;
    return {
      label,
      count,
      unit,
      rate: valid ? rate : fallback,
      configured: valid && !!env[key]?.trim(),
      amount: count * (valid ? rate : fallback),
    };
  });
  const total = rows.reduce((s, x) => s + x.amount, 0);
  return { rows, total, rescued, perRescue: rescued ? total / rescued : null };
}
export function report(cases, env = process.env) {
  let rescued = 0;
  const usage = { messages: 0, replies: 0, calls: 0, models: 0 };
  for (const c of cases) {
    if (
      c.status === "resolved" &&
      ["prepaid", "address_update", "reattempt"].includes(c.intent)
    )
      rescued++;
    usage.models += c.modelCalls || 0;
    usage.calls += Number(!!c.voiceAccepted);
    for (const h of c.history) {
      if (h.role === "operator") usage.replies++;
      if (["agent", "operator"].includes(h.role)) usage.messages++;
    }
  }
  return costs(usage, rescued, env);
}
export const voiceDemo = {brand:"Wakefit",lang:"en",reason:"CUSTOMER_NOT_REACHABLE"};
export function reminderXML(c) {
  const brand = /^[\p{L}\p{M} &.-]{1,40}$/u.test(c.brand || "") ? c.brand.replaceAll("&","&amp;") : "";
  const address = c.reason === "ADDRESS_ISSUE";
  const text = {
    en: ["", "Hello, this is a test reminder from Dellivery. We missed you when we tried to deliver your "+(brand?brand+" ":"")+"order. Please reply in your delivery chat "+(address?"to confirm your address and landmark.":"with a day and time that work for you.")+" Thank you."],
    hi: [' voice="Google.hi-IN-Standard-A" language="hi-IN"', "नमस्ते। यह डेलिवरी का टेस्ट रिमाइंडर है। आपका "+brand+" ऑर्डर डिलीवर नहीं हो पाया। कृपया चैट में "+(address?"अपना पता और लैंडमार्क बताएं।":"डिलीवरी का दिन और समय बताएं।")+" धन्यवाद।"],
    hinglish: [' voice="Google.hi-IN-Standard-A" language="hi-IN"', "नमस्ते। डेलिवरी से टेस्ट रिमाइंडर है। आपका "+brand+" ऑर्डर डिलीवर नहीं हुआ। प्लीज़ चैट में "+(address?"एड्रेस और लैंडमार्क कन्फर्म करें।":"दिन और टाइम बताएं।")+" थैंक यू।"],
    ta: [' voice="Google.ta-IN-Wavenet-C" language="ta-IN"', "வணக்கம். இது டெல்லிவரியின் சோதனை நினைவூட்டல். உங்கள் "+brand+" ஆர்டரை வழங்க முடியவில்லை. தயவுசெய்து உரையாடலில் "+(address?"முகவரியையும் அருகிலுள்ள அடையாளத்தையும் தெரிவிக்கவும்.":"வசதியான நாளையும் நேரத்தையும் தெரிவிக்கவும்.")+" நன்றி."]
  };
  const [attributes,script]=Object.hasOwn(text,c.lang)?text[c.lang]:text.en;
  return "<Response><Say"+attributes+">"+script+"</Say></Response>";
}
export function trialReminderUrl(c) {
  return "https://twimlets.com/echo?Twiml="+encodeURIComponent(reminderXML(c));
}
export async function approvedRecipient(to, env = process.env, send = fetch) {
  if (typeof to !== "string" || !/^\+[1-9]\d{7,14}$/.test(to)) return false;
  // Trial recipients can be distinct from Twilio's verified caller IDs.
  const approved = [env.VOICE_TEST_TO, ...(env.VOICE_VERIFIED_TO || "").split(",")];
  if (approved.some(n => n?.trim() === to)) return true;
  const sid = env.TWILIO_ACCOUNT_SID;
  if (!/^AC[a-f0-9]{32}$/i.test(sid) || !env.TWILIO_AUTH_TOKEN) return false;
  const url = new URL("https://api.twilio.com/2010-04-01/Accounts/"+sid+"/OutgoingCallerIds.json");
  url.searchParams.set("PhoneNumber", to);
  const r = await send(url, {
    headers: { Authorization: "Basic " + Buffer.from(sid+":"+env.TWILIO_AUTH_TOKEN).toString("base64") },
    redirect: "error", signal: AbortSignal.timeout(8000)
  });
  if (!r.ok) throw Error("Verification unavailable");
  return (await r.json()).outgoing_caller_ids.some(entry => entry.phone_number === to);
}
export async function voice(c, env = process.env, send = fetch) {
  if (
    c.voiceAttempted ||
    c.voiceAccepted ||
    c.scope !== "ops" ||
    c.intent !== "no_reply" ||
    c.replied ||
    c.status !== "human"
  )
    return;
  const options = {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  };
  let url;
  if (env.VOICE_ENABLED === "true" && env.VOICE_TEST_AWB === c.awb) {
    const {
      TWILIO_ACCOUNT_SID: sid,
      TWILIO_AUTH_TOKEN: token,
      TWILIO_FROM: from,
    } = env;
    const to = c.voiceTest ? c.voiceRecipient : env.VOICE_TEST_TO;
    if (
      !/^AC[a-f0-9]{32}$/i.test(sid) ||
      !token ||
      ![from, to].every((n) => /^\+[1-9]\d{7,14}$/.test(n))
    )
      return "Voice configuration incomplete";
    url = "https://api.twilio.com/2010-04-01/Accounts/" + sid + "/Calls.json";
    options.headers = {
      Authorization:
        "Basic " + Buffer.from(sid + ":" + token).toString("base64"),
    };
    options.body = new URLSearchParams(env.TWILIO_TRIAL === "true" ? {
      From: from,
      To: to,
      Url: trialReminderUrl(c),
    } : {
      From: from,
      To: to,
      Timeout: "20",
      TimeLimit: "30",
      Twiml: reminderXML(c),
    });
  } else if (env.VOICE_WEBHOOK?.startsWith("https://") && env.VOICE_TOKEN) {
    url = env.VOICE_WEBHOOK;
    options.headers = {
      Authorization: "Bearer " + env.VOICE_TOKEN,
      "Content-Type": "application/json",
    };
    options.body = JSON.stringify({ awb: c.awb, language: c.lang });
  } else return;
  c.voiceAttempted = true;
  try {
    const r = await send(url, options);
    const payload = await r.json().catch(() => ({}));
    if (/^CA[a-f0-9]{32}$/i.test(payload?.sid)) c.callSid = payload.sid;
    if (!r.ok && Number.isInteger(payload?.code)) c.voiceError = payload.code;
    c.voiceAccepted = r.ok;
    return r.ok ? "Voice request accepted" : "Voice request rejected";
  } catch {
    return "Voice request unconfirmed";
  }
}
