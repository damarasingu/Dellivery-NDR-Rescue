import { say } from "./copy.js";
import { predict } from "./intent.js";
import { classify } from "./extras.js";
import brands from "./brands.json" with { type: "json" };
const overrides = new Map();
export const policy = (c) =>
  overrides.get(c.scope + ":" + c.brand) || {
    ...brands.default,
    ...brands[c.brand],
  };
export function configure(scope, brand, p) {
  if (
    !["friendly", "formal"].includes(p?.tone) ||
    !Array.isArray(p.languages) ||
    !p.languages.length ||
    !p.languages.every((x) => brands.default.languages.includes(x)) ||
    !Array.isArray(p.actions) ||
    !p.actions.every((x) => brands.default.actions.includes(x))
  )
    return false;
  overrides.set(scope + ":" + brand, {
    tone: p.tone,
    languages: p.languages,
    actions: p.actions,
  });
  return true;
}
export function opening(c) {
  const p = policy(c);
  if (!p.languages.includes(c.lang)) c.lang = p.languages[0];
  return [
    say(c, p.tone === "formal" ? "formal" : "hello"),
    "Dellivery · " + c.brand + " · …" + c.awb.slice(-4),
    say(c, c.reason),
    c.reason === "ADDRESS_ISSUE"
      ? say(c, "where")
      : /REACHABLE|FUTURE/.test(c.reason)
        ? say(c, "when")
        : "",
  ]
    .filter(Boolean)
    .join("\n");
}
export const day = (offset = 0, now = Date.now()) =>
  new Date(now + 19800000 + offset * 86400000).toISOString().slice(0, 10);
const weekdays = [
  /\bsun(day)?\b|रविवार|ஞாயிறு/,
  /\b(mon(day)?|somvar|somwar)\b|सोमवार|திங்கள்/,
  /\b(tue(s(day)?)?|mangalvar)\b|मंगलवार|செவ்வாய்/,
  /\b(wed(nesday)?|budhvar)\b|बुधवार|புதன்/,
  /\b(thu(rs(day)?)?|guruvar)\b|गुरुवार|வியாழன்/,
  /\b(fri(day)?|shukravar)\b|शुक्रवार|வெள்ளி/,
  /\b(sat(urday)?|shanivar)\b|शनिवार|சனி/,
];
function passed(date, slot, now) {
  const hour = new Date(now + 19800000).getUTCHours();
  return (
    date === day(0, now) &&
    ((slot === "morning" && hour >= 12) || (slot === "afternoon" && hour >= 17))
  );
}
function options(c, now, reason) {
  const fmt = new Intl.DateTimeFormat(
    { hi: "hi-IN", ta: "ta-IN" }[c.lang] || "en-IN",
    { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" },
  );
  const dates = [0, 1, 2, 3]
    .map((i) => day(i, now))
    .filter((d) => valid(d, now) && !passed(d, c.slot, now))
    .map((d) => fmt.format(new Date(d)));
  return [
    reason && say(c, reason),
    say(c, "chooseDay"),
    dates.map((d) => d + (c.slot ? " " + say(c, c.slot) : "")).join(" / "),
  ]
    .filter(Boolean)
    .join(" ");
}
const valid = (d, now) =>
  [0, 1, 2, 3].some((i) => day(i, now) === d) && new Date(d).getUTCDay() !== 0;
export const prohibited =
  /discount|refund|free (shipping|delivery)|छूट|रिफंड|मुफ्त|தள்ளுபடி|இலவச|பணத்திருப்பு/i;
export const stop = (t) =>
  /^(?:please )?stop\b(?! wasting)|unsubscribe|do not (contact|message)|don't message|संदेश बंद|நிறுத்து/i.test(
    t.trim(),
  );
function address(t, a) {
  t = t.trim().replace(/\r?\n+/g, ", ");
  if (
    /^(?:yes|ok|okay|correct|haan|हाँ|ஆம்|சரி)[. !]*$|already (sent|gave|shared|provided)|what else|i sent|i gave|i shared/i.test(
      t,
    )
  )
    return a;
  const pin = t.match(/\b\d{5,6}\b/)?.[0];
  if (pin) a.pincode = pin;
  const tail = t.split(/\b\d{6}\b/)[1]?.replace(/^[,\s]+/,"").trim();
  if (tail && /^[\p{L}\p{M} .-]{2,60}$/u.test(tail) && !/near|behind|landmark|opposite/i.test(tail)) {
    a.city = tail;
    t = t.slice(0,t.lastIndexOf(tail));
  }
  let s = t
    .replace(/^.*(?:[।.]\s+|address[: ]+|it is |पता:|முகவரி:)/i, "")
    .replace(
      /(?:pin(?:\s*code)?|पिनकोड|பின்கோடு)?\s*[:=-]?\s*\b\d{5,6}\b/i,
      " ",
    )
    .replace(/,\s*,/g, ",")
    .replace(/^[ ,:-]+|[ ,;]+$/g, "")
    .replace(/^(?:house|door|flat)\s*(?:number|no\.?|#)\s*[:=-]?\s*/i, "")
    .replace(/(^|,\s*)(?:street|road)(?: name)?\s*[:=-]\s*/i, "$1");
  const mark =
    s.match(
      /(?:^|[ ,]+)(?:near(?:by)?|land\s*mark|opposite|opp\.?|beside|next to|लैंडमार्क|அடையாளம்)(?:\s+is)?[: =-]+(.+)$/i,
    ) || s.match(/(?:^|[ ,]+)(behind\s+[^,]+)/i)
      || s.match(/(?:^|,\s*)([^,]+?)\s+(?:ke paas|के पास|அருகில்)$/i);
  if (mark) {
    a.landmark = mark[1].trim();
    s = s.slice(0, mark.index);
  }
  s = s.replace(/^[ ,]+|[ ,]+$/g, "");
  if (/\d/.test(s)) {
    if (/^[A-Z]?\d+[A-Z]?$/i.test(s) && a.line1 && !/\d/.test(a.line1))
      a.line1 = s + ", " + a.line1;
    else a.line1 = s;
  } else if (
    s &&
    !mark &&
    !pin &&
    !/address|wrong|galat|missing|change/i.test(t)
  ) {
    if (a.line1 && !hasStreet(a.line1)) a.line1 += ", " + s;
    else if (a.line1 && !a.landmark) a.landmark = s;
    else if (!a.line1 && /street|road|colony|lane|nagar|layout/i.test(s))
      a.line1 = s;
  }
  return a;
}
function hasStreet(line) {
  return /[\p{L}\p{M}]{2,}/u.test(
    (line || "").replace(
      /^(?:house|flat|plot|door|unit|apt)\s*(?:number|no\.?)?\s*/i,
      "",
    ),
  );
}
export function addressPrompt(c) {
  const a = c.addr;
  if (!a) return "";
  const missing = [];
  if (!/\d/.test(a.line1 || "")) missing.push("house");
  if (!hasStreet(a.line1)) missing.push("street");
  if (!a.landmark) missing.push("landmark");
  if (!/^[1-9]\d{5}$/.test(a.pincode)) missing.push("postal");
  if (!missing.length) return "";
  if (missing.length === 4) return say(c, "where");
  if (missing.length === 1 && missing[0] === "landmark")
    return say(c, "onlyLandmark");
  return (
    say(c, "remaining") + " " + missing.map((k) => say(c, k)).join(", ") + "."
  );
}
export function awaitingLateReply(c) {
  return (
    c.status === "human" &&
    c.intent === "no_reply" &&
    !c.history.some((h) => h.role === "operator")
  );
}
export async function turn(c, raw, service, now = Date.now(), fields) {
  let t = fields ? "" : raw.trim().toLowerCase();
  const lang = /[஀-௿]/.test(t)
    ? "ta"
    : /[ऀ-ॿ]/.test(t)
      ? "hi"
      : /\b(haan|kal|nahi|hai|karo|bhej|chahiye|parso|aaj|shaam|subah|tum|batao|lunga)\b/.test(
            t,
          )
        ? "hinglish"
        : /\b(yes|please|tomorrow|today|want|can|my|never|the|you|give)\b/.test(
              t,
            )
          ? "en"
          : c.lang;
  const p = policy(c),
    msg = (k) => say(c, k);
  const answer = (intent, text = msg(intent), write) => ({
    intent,
    text,
    write,
  });
  if (stop(t)) return answer("opt_out", "", { path: "opt-out", body: {} });
  if (!p.languages.includes(lang)) return answer("ops");
  c.lang = lang;
  if (
    /pagal|go to hell|idiot|useless|fuck|bastard|stupid|bekaar|बेकार|பயனற்ற|चूतिया|முட்டாள்/.test(
      t,
    )
  )
    return answer("close_politely");
  if (prohibited.test(t)) {
    delete c.pending;
    return answer("no_promise", msg("no_promise") + " " + msg("redirect"));
  }
  if (
    /\b(human|agent|manager|operator|speak to (a |an )?(person|employee))\b|इंसान|மனித/.test(
      t,
    )
  )
    return answer("ops");
  if (/match|cricket|score|recommend|batao|मैच|மேட்ச்/.test(t))
    return answer("redirect");
  if (
    c.pending &&
    /^(yes|y|yeah|ok(?:ay)?|sure|correct|confirm(?:ed)?|haan?|han|ji|theek|sahi|हाँ|हां|जी|ठीक|ஆம்|சரி)(?:[ ,.!।]*(?:correct|please|confirm|sahi hai|ठीक है|सही है|சரி|go ahead|kar do))?[ ,.!।]*$/.test(
      t,
    )
  ) {
    const q = c.pending;
    if (!p.actions.includes(q.action)) {
      delete c.pending;
      return answer("ops");
    }
    if (
      q.path === "reattempt" &&
      (!valid(q.body.date, now) || passed(q.body.date, q.body.slot, now))
    ) {
      delete c.pending;
      delete c.date;
      return answer("when", options(c, now, "expired"));
    }
    return answer(q.action, msg("done") + " " + q.summary, q);
  }
  if (/^(no|nahi|नहीं|இல்லை)[.! ]*$/.test(t) && c.pending) {
    delete c.pending;
    delete c.date;
    delete c.slot;
    delete c.addr;
    return answer("redirect");
  }
  function propose(action, path, body, summary) {
    if (!p.actions.includes(action)) return answer("ops");
    c.pending = { action, path, body, summary };
    return answer("confirm", summary + "\n" + msg("confirm"));
  }
  async function checkAddress(a) {
    delete c.pending;
    delete c.rejectedPin;
    const prompt = addressPrompt(c);
    if (prompt) return answer(!a.line1 || !hasStreet(a.line1) || !a.landmark ? "where" : "pin",prompt);
    if (!(await service(a.pincode))) {
      c.rejectedPin = a.pincode;
      return answer("pin", msg("unserviceable").replace("{pin}",a.pincode));
    }
    return propose("address_update","address",{...a},[a.line1,a.landmark,a.city,a.pincode].join(", "));
  }
  if (fields) {
    c.addr = {line1: fields.house + ", " + fields.street, landmark:fields.landmark, city:fields.city, pincode:fields.pincode};
    return checkAddress(c.addr);
  }
  if (/don.?t (cancel|return)|do not (cancel|return)|not prepaid/.test(t)) {
    delete c.pending;
    return answer("redirect");
  }
  if (
    /cancel|refuse|return|never ordered|did(n.?t| not) order|not ordered|don.?t want|do not want|wapas|nahi chahiye|order.*nahi kiya|वापस|रद्द|नहीं चाहिए|नहीं किया|வேண்டாம்|ரத்து|செய்யவில்லை/.test(
      t,
    ) ||
    (c.reason === "CUSTOMER_REFUSED" && t === "no")
  )
    return propose(
      "rto",
      "rto",
      { reason: "Customer confirmed refusal" },
      msg("rto"),
    );
  let guess = predict(t);
  if (/after lunch|after breakfast|after dinner|following day/.test(t)) {
    const afterTomorrow = /tomorrow.*following day|day after tomorrow/.test(t);
    if (afterTomorrow) t = "day after tomorrow " + t;
    t = t
      .replace("after lunch", "afternoon")
      .replace("after breakfast", "morning")
      .replace("after dinner", "evening");
  }
  if (
    guess === "prepaid" ||
    /prepaid|upi|online|pay(ment)? link|ऑनलाइन|ஆன்லைன/.test(t)
  )
    return propose(
      "prepaid",
      "payment-mode",
      { mode: "prepaid" },
      msg("prepaid"),
    );
  const offset = /day after|parso|परसों|மறுநாள்/.test(t)
    ? 2
    : /tomorrow|tmrw|kal\b|कल|நாளை/.test(t)
      ? 1
      : /today|aaj|आज|இன்று/.test(t)
        ? 0
        : /in 3 days/.test(t)
          ? 3
          : null;
  const matches = weekdays
    .map((re, i) => (re.test(t) ? i : -1))
    .filter((i) => i >= 0);
  const weekday = matches[0];
  const delta = (weekday - new Date(day(0, now)).getUTCDay() + 7) % 7;
  const date =
    t.match(/\d{4}-\d\d-\d\d/)?.[0] ??
    (offset != null
      ? day(offset, now)
      : weekday != null
        ? day(delta, now)
        : null);
  const slot = /morning|subah|सुबह|காலை/.test(t)
    ? "morning"
    : /afternoon|dopahar|दोपहर|மதியம்/.test(t)
      ? "afternoon"
      : /evening|shaam|sham|शाम|மாலை/.test(t)
        ? "evening"
        : null;
  if (slot || date || /reschedule|later|sunday|next week/.test(t)) {
    delete c.pending;
    if (
      /next week|not tomorrow|not today|\bnot (on )?(mon|tue|wed|thu|fri|sat|sun)/.test(
        t,
      ) ||
      matches.length > 1 ||
      (weekday != null &&
        (new Date(date).getUTCDay() !== weekday ||
          (delta === 0 && /\bnext\b/.test(t))))
    ) {
      delete c.date;
      delete c.slot;
      return answer("when", options(c, now, "unavailable"));
    }
    if (date) c.date = date;
    if (slot) c.slot = slot;
    if (!c.date) return answer("when", options(c, now));
    if (!valid(c.date, now) || passed(c.date, c.slot, now)) {
      const reason = passed(c.date, c.slot, now) ? "expired" : "unavailable";
      delete c.date;
      return answer("when", options(c, now, reason));
    }
    if (!c.slot) return answer("when", c.date + "\n" + msg("chooseTime"));
    return propose(
      "reattempt",
      "reattempt",
      { date: c.date, slot: c.slot, note: "Customer confirmed in chat" },
      c.date + " " + msg(c.slot),
    );
  }
  if (guess === "ops") return answer("ops");
  if (
    guess === "where" ||
    c.addr ||
    c.reason === "ADDRESS_ISSUE" ||
    /address|landmark|pincode|flat |house (?:no|number)|पता|முகவரி|\d{6}/.test(
      t,
    )
  ) {
    delete c.pending;
    const a = address(raw, (c.addr ??= { city: c.city }));
    return checkAddress(a);
  }
  if (
    guess === "redirect" &&
    !c.pending &&
    !/^(yes|haan|हाँ|ஆம்|no|hi|hello)$/.test(t)
  ) {
    guess = (await classify(c, t)) || guess;
    if (guess === "prepaid") {
      if (!/\b(pay|card|payment|cashless|digitally)\b/.test(t))
        return answer("redirect");
      return propose(
        "prepaid",
        "payment-mode",
        { mode: "prepaid" },
        msg("prepaid"),
      );
    }
    if (guess === "where") c.addr = { city: c.city };
  }
  return answer(
    guess === "redirect" && /yes|haan|हाँ|ஆம்|deliver/.test(t) ? "when" : guess,
  );
}
export function idle(c, now, delay) {
  if (c.status !== "waiting" || c.replied || now - c.last < delay) return;
  if (c.reminded) {
    c.status = "human";
    c.intent = "no_reply";
    return "handoff";
  }
  c.reminded = true;
  c.last = now;
  return say(c, "reminder") + " " + say(c, "redirect");
}
