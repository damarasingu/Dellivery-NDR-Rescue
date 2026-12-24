const $ = (id) => document.getElementById(id);
const chat = location.hash.slice(1);
for (const btn of document.querySelectorAll("[data-policy]"))
  btn.onclick = () => $(btn.dataset.policy).showModal();
const languages = {
  en: "English",
  hi: "Hindi",
  ta: "Tamil",
  hinglish: "Hinglish",
};
if (chat) document.body.className = "chat";
const names = {
  CUSTOMER_NOT_REACHABLE: "Unreachable",
  ADDRESS_ISSUE: "Address issue",
  COD_NOT_READY: "Cash unavailable",
  CUSTOMER_REFUSED: "Refused",
  FUTURE_DELIVERY_REQUESTED: "Later delivery",
};
for (const [k, v] of Object.entries(names))
  for (const id of ["reason", "kind"]) $(id).add(new Option(v, k));
for (const v of [
  "waiting",
  "active",
  "awaiting reply",
  "resolved",
  "human",
  "review",
  "blocked",
  "closed",
])
  $("filter").add(new Option(v, v));
const esc = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const time = (t) =>
  new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
let selected = chat,
  data,
  last = "",
  busy = false;
async function api(path, body, token = sessionStorage.ops || "") {
  const r = await fetch("/api/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
      "X-Chat": chat,
    },
    body: JSON.stringify(body),
  });
  const result = await r.json();
  if (!r.ok) throw Error(result.error || "Unable to open this case");
  return result;
}
const badge = (c) =>
  '<span class="badge ' +
  c.status +
  '">' +
  (c.queued ? "Awaiting reply" : c.status) +
  "</span>";
function rescueRate(rescued, contacted) {
  if (!contacted) return "No data";
  const hundredths = Math.floor((10000 * rescued) / contacted);
  const percent = rescued && !hundredths
    ? "&lt;0.01%"
    : (hundredths / 100).toFixed(2) + "%";
  return percent + ' <small style="font-weight:400;white-space:nowrap">' +
    rescued.toLocaleString("en-IN") + " of " + contacted.toLocaleString("en-IN") + "</small>";
}
const shipmentMeaning = {
  NDR: "Delivery failed. No successful delivery recorded.",
  REATTEMPT_SCHEDULED: "Another delivery attempt is scheduled.",
  RTO_CONFIRMED: "Return to the sender has been approved.",
  DELIVERED: "The carrier has confirmed delivery.",
};
function render() {
  if (!data) return;
  document
    .querySelectorAll(".loading")
    .forEach((el) => el.classList.remove("loading"));
  const { list, scope, costs } = data;
  const filtered = list.filter(
    (c) =>
      chat ||
      ((!$("filter").value ||
        $("filter").value === (c.queued ? "awaiting reply" : c.status)) &&
        (!$("reason").value || $("reason").value === c.reason) &&
        (c.awb + " " + c.brand)
          .toLowerCase()
          .includes($("search").value.toLowerCase())),
  );
  const c = filtered.find((x) => x.id === selected) || filtered[0];
  if (selected !== c?.id) $("text").value = "";
  selected = c?.id;
  if (!chat) {
    $("scope").textContent =
      scope === "ops" ? "TMS · OPERATIONS · " + data.storage : "SIMULATION · TEST DATA";
    $("voiceTest").hidden = !data.voiceTest;
    $("new").hidden = scope !== "demo";
    $("brands").hidden = scope !== "ops";
    $("access").textContent = sessionStorage.ops ? "Log out" : "Ops login";
    const contacted = list.filter((x) =>
      x.history.some((h) => h.role === "agent"),
    ).length;
    const resolved = list.filter((x) => x.status === "resolved"),
      rescued = resolved.filter((x) => x.intent !== "rto").length;
    const times = resolved
        .map((x) => (x.end - x.start) / 60000)
        .sort((a, b) => a - b),
      m = times.length >> 1;
    $("stats").innerHTML = Object.entries({
      Contacted: contacted,
      Resolved: resolved.length,
      "Rescue rate": rescueRate(rescued, contacted),
      "Median resolution": times.length
        ? ((times[m] + times[(times.length - 1) >> 1]) / 2).toFixed(1) + " min"
        : "No data",
      "Est. cost / rescue":
        costs?.perRescue != null ? "₹" + costs.perRescue.toFixed(2) : "No data",
    })
      .map(
        ([k, v]) =>
          "<div>" +
          k +
          (v === "No data" ? "<b class='empty'>" : "<b>") +
          v +
          "</b></div>",
      )
      .join("");
    $("count").textContent = filtered.length + " cases";
    const inbox = filtered
      .map(
        (x) =>
          '<button data-id="' +
          x.id +
          '" class="' +
          (x === c ? "selected" : "") +
          '"><div class="row"><h2>' +
          esc(x.brand) +
          "</h2>" +
          badge(x) +
          "</div>" +
          names[x.reason] +
          "<br><small>" +
          esc(x.awb) +
          " · " +
          esc(languages[x.lang] || x.lang) +
          "</small></button>",
      )
      .join("");
    if (
      $("list").dataset.version !==
      JSON.stringify([
        selected,
        filtered.map((x) => [x.id, x.status, x.lang, x.queued]),
      ])
    ) {
      $("list").innerHTML = inbox || "<p>Try another search or filter.</p>";
      $("list").dataset.version = JSON.stringify([
        selected,
        filtered.map((x) => [x.id, x.status, x.lang, x.queued]),
      ]);
    }
  }
  const key = JSON.stringify(c);
  if (key === last) return;
  last = key;
  $("details").innerHTML = $("thread").innerHTML = "";
  $("send").style.display =
    c && ["waiting", "human", "active"].includes(c.status) ? "flex" : "none";
  if (!c) {
    $("top").textContent = "No matching conversations";
    return;
  }
  $("top").innerHTML =
    '<div class="row"><div><h2>' +
    esc(c.brand) +
    " · Dellivery</h2><small>" +
    esc(c.awb || "Delivery support") +
    "</small></div>" +
    badge(c) +
    "</div>";
  $("thread").innerHTML = c.history
    .filter((h) => h.role !== "event")
    .map(
      (h) =>
        '<div class="bubble ' +
        h.role +
        '">' +
        esc(h.text).replaceAll(" \u2014 ", "\n") +
        "<small>" +
        h.role +
        " · " +
        time(h.time) +
        "</small></div>",
    )
    .join("");
  if (c.hint && c.history.at(-1)?.text !== c.hint) {
    const note = document.createElement("p");
    note.textContent = c.hint;
    $("thread").append(note);
  }
  if (c.address) renderAddress(c);
  $("thread").scrollTop = $("thread").scrollHeight;
  if (chat) return;
  const human = c.status === "human" && !c.queued;
  const prev = $("role").value;
  $("role").innerHTML =
    '<option value="customer">Customer</option>' +
    (human ? '<option value="reply">Operator</option>' : "");
  if (human && prev === "reply") $("role").value = prev;
  $("details").innerHTML =
    "<h2>Shipment</h2><dl><dt>Reason</dt><dd>" +
    names[c.reason] +
    "</dd><dt>Language</dt><dd>" +
    esc(languages[c.lang] || c.lang) +
    "</dd><dt>Handled by</dt><dd>" +
    (human
      ? "Operator"
      : c.queued
        ? "Agent on reply"
        : ["active", "waiting"].includes(c.status)
          ? "Auto agent"
          : "Inactive") +
    "</dd></dl>" +
    (scope === "ops"
      ? "<small>Last TMS status: " +
        esc(c.delivery || "Unchecked") +
        "<br>" + (c.delivery ? (Object.hasOwn(shipmentMeaning,c.delivery) ? shipmentMeaning[c.delivery] : "Check again for the latest carrier update.") : "Check to fetch the latest carrier update.") +
        '</small><button data-mode="sync">Check shipment status</button>'
      : "") +
    (c.retry
      ? '<button data-mode="retry">Retry pending write</button>'
      : human
        ? '<button data-mode="resume">Resume agent</button>'
        : c.queued || ["active", "waiting"].includes(c.status)
          ? '<button data-mode="take">Take over chat</button>'
          : "") +
    '<button id="link">Open customer chat</button><h2>Timeline</h2>' +
    c.history
      .map(
        (h) =>
          '<div class="event">' +
          esc(
            h.role === "event"
              ? h.text
                  .replace(
                    "NDR received · " + c.reason,
                    "Failed delivery reported",
                  )
                  .replace(/ · \d{4}-\d\d-\d\dT.*Z$/, "")
              : h.role[0].toUpperCase() + h.role.slice(1) + " message",
          ) +
          "<small>" +
          time(h.time) +
          "</small></div>",
      )
      .join("");
  $("link").onclick = () => window.open("/#" + c.id, "_blank", "noopener");
}
async function refresh() {
  try {
    data = await api(chat ? "customer" : "list");
    render();
    $("live").textContent = "Live";
  } catch (e) {
    $("live").textContent = "Offline";
    $("notice").textContent = e.message;
    if (sessionStorage.ops) $("access").textContent = "Log out";
  }
}
function renderAddress(c) {
  const a = c.address;
  const labels = ({
    hi:["डिलीवरी का पता","मकान / फ्लैट नंबर","सड़क / इलाका","लैंडमार्क","शहर","पिन कोड","पता जाँचें","पुष्टि करें","पता बदलें","मदद लें"],
    ta:["விநியோக முகவரி","வீட்டு எண்","தெரு / பகுதி","அடையாளம்","நகரம்","பின்கோடு","முகவரியைச் சரிபார்","உறுதி செய்","திருத்து","உதவி கேள்"],
    hinglish:["Delivery address","House / flat no.","Street / area","Paas ka landmark","City","PIN code","Address check karein","Haan, confirm","Edit karein","Agent se baat karein"]
  })[c.lang] || ["Delivery address","House / flat no.","Street or locality","Landmark","City","PIN code","Review address","Confirm address","Edit address","Ask an operator"];
  const box = document.createElement("div");
  box.className = "addressBox";
  const form = document.createElement("form");
  form.className = "addressFields";
  form.innerHTML = '<strong>'+labels[0]+'</strong>';
  for (const [i,name] of ["house","street","landmark","city","pincode"].entries()) {
    const label = document.createElement("label");
    label.textContent = labels[i+1];
    const input = document.createElement("input");
    input.name = name;
    input.required = true;
    input.maxLength = 120;
    input.value = a[name];
    if (name === "house") input.pattern = ".*[0-9].*";
    if (name === "landmark") input.placeholder = c.lang==="en" ? "e.g. Behind Westside" : "";
    if (name === "pincode") {
      input.inputMode = "numeric";
      input.maxLength = 6;
      input.pattern = "[1-9][0-9]{5}";
      if (a.rejected) {
        const warning = document.createElement("small");
        warning.textContent = ({hi:"सेवा उपलब्ध नहीं",ta:"சேவை இல்லை",hinglish:"Delivery unavailable"})[c.lang] || "Outside delivery area";
        label.append(warning);
        input.setAttribute("aria-invalid","true");
        input.oninput = () => {input.removeAttribute("aria-invalid");warning.remove();};
      }
    }
    label.append(input);
    form.append(label);
  }
  function action(parent,text,fn,primary=false) {
    const el = document.createElement("button");
    el.type = fn ? "button" : "submit";
    el.textContent = text;
    if (primary) el.className = "primary";
    if (fn) el.onclick = fn;
    parent.append(el);
  }
  action(form,labels[6],null,true);
  action(form,labels[9],()=>send("customer","human"));
  form.onsubmit = e => {
    e.preventDefault();
    send("customer","",Object.fromEntries(new FormData(form)));
  };
  if (a.confirming) {
    action(box,labels[7],()=>send("customer",({hi:"हाँ",ta:"ஆம்",hinglish:"haan"})[c.lang] || "Yes"),true);
    action(box,labels[8],()=>{
      box.replaceChildren(form);
      $("thread").scrollTop = $("thread").scrollHeight;
      form.elements.house.focus();
    });
  } else box.append(form);
  $("thread").append(box);
}
async function send(mode,text=$("text").value,address) {
  if (busy) return;
  busy = true;
  try {
    await api("chat", { id: selected, mode, text, address });
    $("text").value = "";
    $("notice").textContent = "";
    await refresh();
    if (mode === "take") $("role").value = "reply";
  } catch (e) {
    $("notice").textContent = e.message;
    alert(e.message);
  } finally {
    busy = false;
  }
}
$("list").onclick = (e) => {
  const b = e.target.closest("button");
  if (b) {
    selected = b.dataset.id;
    $("text").value = "";
    render();
  }
};
$("details").onclick = (e) => {
  if (e.target.dataset.mode) send(e.target.dataset.mode);
};
$("send").onsubmit = (e) => {
  e.preventDefault();
  send($("role").value);
};
for (const id of ["search", "filter", "reason"]) $(id).oninput = render;
const modal = document.querySelector("dialog");
$("new").onclick = () => modal.showModal();
$("previewVoice").onclick = () => $("previewDialog").showModal();
$("previewDialog").onclose = () => {
  $("sample").pause();
  $("sample").currentTime = 0;
};
$("voiceTest").onclick = () => {
  $("callError").textContent = "";
  $("callDialog").showModal();
};
$("callDialog").onclose = () => $("callForm").reset();
$("cancelCall").onclick = () => $("callDialog").close();
$("callDialog").oncancel = e => { if ($("armCall").disabled) e.preventDefault(); };
$("callForm").onsubmit = async e => {
  e.preventDefault();
  const number = $("destination").value.replace(/[\s()-]/g,"");
  const to = $("dialCode").value + number;
  if (!/^\+[1-9]\d{7,14}$/.test(to)) {
    $("callError").textContent = "Enter the local number or choose Other and include + and country code.";
    return;
  }
  $("armCall").disabled = $("cancelCall").disabled = true;
  $("callError").textContent = "Checking recipient…";
  try {
    selected = (await api("voice-test", {to, confirm:$("callConfirm").value, consent:$("callConsent").checked})).id;
    $("callDialog").close();
    for (const id of ["search", "filter", "reason"]) $(id).value = "";
    await refresh();
  } catch (e) { $("callError").textContent = e.message; }
  finally { $("armCall").disabled = $("cancelCall").disabled = false; }
};
$("cancel").onclick = () => modal.close();
$("create").onsubmit = async (e) => {
  e.preventDefault();
  selected = (
    await api("demo", { reason: $("kind").value, lang: $("language").value })
  ).id;
  for (const id of ["search", "filter", "reason"]) $(id).value = "";
  modal.close();
  await refresh();
};
$("access").onclick = () => {
  if (sessionStorage.ops) {
    delete sessionStorage.ops;
    location.reload();
    return;
  }
  $("loginHint").textContent =
    location.port === "3921"
      ? "Paste the contents of .private-ops from your project folder."
      : location.port === "3920"
        ? "For the local sandbox, open http://127.0.0.1:3921 and sign in there."
        : "Use the token provided by your operations administrator.";
  $("loginError").textContent = "";
  $("login").showModal();
};
$("dismiss").onclick = () => $("login").close();
$("login").onclose = () => $("loginForm").reset();
$("loginForm").onsubmit = async (e) => {
  e.preventDefault();
  const token = $("token").value.trim();
  $("loginError").textContent = "";
  $("signIn").disabled = true;
  $("signIn").textContent = "Signing in…";
  try {
    const result = await api("list", undefined, token);
    if (!$("login").open) return;
    if (result.scope !== "ops") throw Error("Invalid ops token");
    sessionStorage.ops = token;
    $("login").close();
    location.reload();
  } catch (error) {
    $("loginError").textContent =
      error.message === "Invalid ops token"
        ? "Token not accepted. Check the token and try again."
        : "Could not connect to the server. Please try again.";
    $("token").select();
  } finally {
    $("signIn").disabled = false;
    $("signIn").textContent = "Sign in";
  }
};
$("costButton").onclick = () => {
  if (!data?.costs) return;
  const { rows, total, rescued, perRescue } = data.costs;
  const money = (n) => "₹" + n.toFixed(2);
  $("costRows").innerHTML =
    rows
      .map(
        (r) =>
          '<div class="event"><div>' +
          esc(r.label) +
          "<br><small>" +
          r.count +
          " " +
          r.unit +
          " × " +
          (r.configured || r.rate
            ? money(r.rate) + (r.configured ? "" : " default")
            : "unpriced") +
          "</small></div>" +
          money(r.amount) +
          "</div>",
      )
      .join("") +
    '<div class="event">Total <strong>' +
    money(total) +
    '</strong></div><div class="event">Per rescue (' +
    rescued +
    " recoveries)<strong>" +
    (perRescue === null ? "No rescues" : money(perRescue)) +
    "</strong></div>";
  $("modelInfo").textContent =
    (data.model
      ? "Local language model configured: " + data.model
      : "Local rules and text similarity only") +
    (data.scope === "ops"
      ? " · " +
        data.list.filter((c) => c.delivery === "DELIVERED").length +
        " delivered among " +
        data.list.filter((c) => c.delivery).length +
        " manually checked shipments."
      : "");
  $("costDialog").showModal();
};
const options = {
  languages,
  actions: {
    reattempt: "Reschedule",
    address_update: "Correct address",
    prepaid: "Request payment link",
    rto: "Return to sender",
  },
};
for (const [id, values] of Object.entries(options))
  for (const [key, label] of Object.entries(values))
    $(id).insertAdjacentHTML(
      "beforeend",
      '<label><input type="checkbox" name="' +
        id +
        '" value="' +
        key +
        '"> ' +
        label +
        "</label>",
    );
function loadPolicy() {
  const p = data.policies[$("brandName").value];
  $("tone").value = p.tone;
  for (const input of $("brandForm").querySelectorAll("input"))
    input.checked = p[input.name].includes(input.value);
  $("brandError").textContent = "";
}
$("brandName").onchange = loadPolicy;
$("brands").onclick = () => {
  $("brandName").replaceChildren(
    ...Object.keys(data.policies)
      .sort()
      .map((b) => new Option(b, b)),
  );
  if (!$("brandName").value) return;
  loadPolicy();
  $("settings").showModal();
};
$("cancelBrand").onclick = () => $("settings").close();
$("brandForm").onsubmit = async (e) => {
  e.preventDefault();
  const f = new FormData(e.target);
  try {
    await api("policy", {
      brand: $("brandName").value,
      settings: {
        tone: $("tone").value,
        languages: f.getAll("languages"),
        actions: f.getAll("actions"),
      },
    });
    $("settings").close();
    await refresh();
  } catch (err) {
    $("brandError").textContent = err.message;
  }
};
await refresh();
setInterval(refresh, 3000);
