# Dellivery NDR Rescue

[**Open the live demo**](https://dellivery-ndr-rescue-7gb0.onrender.com/) · [Architecture](ARCHITECTURE.md) · [Discovery](docs/discovery.md) · [Walkthrough](docs/walkthrough.md) · [Evaluation API](#automated-evaluation-api)

> [!NOTE]
> The demo runs on Render’s free plan. After a period of inactivity, it may take **about one minute** to wake up. Keep the tab open while the dashboard loads.

A driver can’t find a building. The customer sends “behind City Park” in chat. Dellivery NDR Rescue combines that landmark with the address already provided, checks the PIN and asks for confirmation before updating the transport management system (TMS).

Customers can also reschedule, request a prepaid link or decline the order in **English, Hinglish, Hindi or Tamil**. Operators can follow each shipment’s timeline and take over the conversation.

The challenge brief estimates that **18% of cash-on-delivery orders fail on the first attempt** and each return to origin (RTO) costs the brand **₹150 to ₹200**. The pilot targets the time between a failed attempt and a return, when a customer can still help resolve the problem.

## Try the demo

**No login required.** The [public dashboard](https://dellivery-ndr-rescue-7gb0.onrender.com/) opens a shared simulation. Use fictional details because other visitors can see the inbox.

### Rescue a delivery in two minutes

1. Choose **New case → Address issue → English → Start chat**. You play the customer. Use **Open customer chat** to watch both sides of the conversation in separate tabs.
2. Enter `12B` for the house number, `Lake Road` for the street, `Behind City Park` for the landmark, `Bengaluru` for the city and `111111` for the PIN.
3. Choose **Review address**. The demo rejects this PIN and retains the other four fields. Change only the PIN to `560038` and review again.
4. Check the summary. Select **Edit address** to revise it or **Confirm address** to finish. Look for **Simulation accepted · address** in the timeline and the updated rescue count.

Prefer typing? In another address case, send `Flat 12, Lake Road, 560038`, then `Behind City Park`. The agent combines the two messages and asks for confirmation. The simulation checks PIN format and rejects repeated digits. The sandbox checks whether the carrier serves the PIN.

### Who can test what?

| Access | What you can verify |
| --- | --- |
| Public demo | Chat, address forms, simulated updates, human takeover, metrics and costs. Choose **Voice preview** to hear a 16-second English Wakefit sample with a transcript. Playback places no call. |
| Protected Ops inbox | The hosted pilot imported 2,000 sandbox events. Operators can configure brands, check shipment status and schedule a controlled Twilio test. [Run your own sandbox inbox](#connect-to-the-challenge-sandbox) to explore the workflow with your own credentials. |
| Evaluator with a sandbox key | Use the [evaluation API](#automated-evaluation-api) to start a conversation, send customer messages and verify writes in the TMS. No Ops login is needed. |

### What else to try

| Scenario | How to test it |
| --- | --- |
| Reschedule in Hinglish | Start **Unreachable** and send `kal shaam` (tomorrow evening). Review the date and slot before replying `haan`. Sundays are excluded. |
| Switch from cash to prepaid | Start **Cash unavailable** and send `UPI link bhej do`. Confirm the request. Payment can still be pending. |
| Refuse an order | Start **Refused** and decline the shipment. Inspect the return confirmation and timeline. A return counts as resolved but contributes zero rescues. |
| Human intervention | Select **Take over chat**, reply as the operator, then choose **Resume agent** to hand back control. |
| No reply (local) | Set `REMINDER_MINUTES=0.25` in `.env` and restart. Wait for one reminder and then handoff. A late reply resumes automation if an operator hasn't intervened. |
| Opt out | Send `STOP` in a fresh case. The timeline records the opt-out and the agent stays silent. |

## How a failed delivery moves through the system

A **non-delivery report (NDR)** records a failed delivery attempt. Its reason determines the opening question. The **air waybill number (AWB)** identifies the shipment across the chat, TMS and operations desk.

~~~mermaid
flowchart LR
    T[Transport system] -->|Open NDRs| A[Conversation agent]
    A <-->|Questions and replies| C[Customer web chat]
    A -->|Confirmed action| W[Write worker]
    W -->|Retry with the same key| T
    A --> S[Encrypted case records]
    W --> S
    S --> N[(Hosted Neon Postgres)]
    S --> L[(Local SQLite)]
    S --> O[Operations desk]
    O -->|Human takeover| A
~~~

- **Language and decisions.** The [agent](agent.js) uses rules and a [local text classifier](intent.js) to interpret English, Hinglish, Hindi and Tamil. It can reply in Hindi and Tamil scripts. It validates dates, slots and address fields before asking for confirmation. Operators can configure tone, languages and allowed actions under **Brands**.
- **A lost response.** The TMS might schedule a delivery and then drop the response. The [TMS client](tms.js) reuses the same idempotency key on retries so the carrier can recognize the original request and avoid a second booking. It reads 50 records per page, limits traffic to 30 requests per minute per key and backs off on temporary failures.
- **Safety and oversight.** The [server](server.js) stores encrypted case records and tracks messages, handoffs and writes in the timeline. The agent closes abusive exchanges, avoids refund or discount promises and honors opt-outs. Operators can filter by reason or status and search by AWB or brand.

## Understand the dashboard

**Rescue rate = accepted recovery actions ÷ contacted cases × 100.** A recovery action is a reattempt, corrected address or prepaid-link request accepted by the TMS. For example, 3 rescues among 1,997 contacted cases display as **0.15%**. The dashboard truncates to two decimal places.

**Check shipment status** fetches a snapshot from the sandbox. An accepted address change can leave a shipment in `NDR`. `REATTEMPT_SCHEDULED` means another attempt is booked. Only `DELIVERED` confirms delivery. For a rollout, compare final RTO and reattempt success rates against a comparable group handled by the existing calling team.

**Costs** uses the entire inbox, independent of filters. It adds messaging, model requests, operator replies, accepted voice requests and allocated hosting costs, then divides by rescues. Rates come from [the environment settings](.env.example). Unpriced items contribute zero. Changing rates recalculates historical estimates.

## Verify the results

| Check | Observed result | What it covers |
| --- | --- | --- |
| `npm test` | **27 / 27 passed** | Offline tests including a lost write response, address collection across turns and late replies |
| `npm run eval` | **300 / 300 matched** | Expected action and applicable slot, address and invalid-PIN checks on the supplied conversations |
| Messaging estimate | **₹2.20 per recovery action** | 805 outbound messages × ₹0.50 ÷ 183 recovery actions, with other costs unpriced |

To reproduce the replay, extract the [challenge pilot pack](https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832543967-dellivery_pack_v1.zip) so that `pilot/sample_conversations.jsonl` exists. The raw pack is excluded from Git. The [replay harness](evaluate.js) fixes the date to Monday, 21 December 2026 in India and assumes valid-format PINs are serviceable. The recorded run made zero model calls.

**Scope of the result.** The agent was tuned on these 300 examples. The score measures regression performance on known examples. Accuracy on unseen conversations, actual delivery rates and savings still need field validation.

## Run locally

With **Node.js 24** installed, run this from the repository root. The app uses built-in SQLite and browser JavaScript. No package installation, account, or model key is required.

~~~sh
npm start
~~~

Open [the local dashboard](http://127.0.0.1:3920). The default demo runs with SQLite. For Neon, first run `npm ci` and configure a separate development database.

## Connect to the challenge sandbox

1. Run `npm run sandbox` in a second terminal. The launcher uses `TMS_API_KEY` if configured. Otherwise it creates a test tenant once and saves its key in `.private-key`.
2. Open [the sandbox dashboard](http://127.0.0.1:3921). Choose **Ops login** and paste the contents of the generated `.private-ops` file. Until login, you see simulated cases.
3. Allow over a minute for a full poll of the 2,000-event inbox. Select a shipment, confirm a change, inspect its timeline and choose **Check shipment status**. This writes to the [hosted challenge sandbox](https://d2fx6o52qv8n2b.cloudfront.net/) and uses a separate local database.

### Automated evaluation API

The hosted base URL is `https://dellivery-ndr-rescue-7gb0.onrender.com`. Send `Content-Type: application/json`. The sandbox launcher also enables these routes. For `npm start`, set `ENABLE_EVAL=true` in `.env` before starting. Both routes accept JSON. The first reads the shipment using the evaluator's key. Use the returned conversation ID in the second route.

| POST endpoint | JSON input | JSON output |
| --- | --- | --- |
| /api/eval/conversations | `{"awb":"…","tms_api_key":"…"}` | `{"conversation_id":"…","messages":[{"text":"…"}]}` |
| /api/eval/conversations/{id}/messages | `{"text":"…"}` | `{"messages":[{"text":"…"}]}` |

A confirmation waits for the write. A duplicate confirmation after resolution returns an empty messages array. Unknown tenants are isolated from the ops inbox. Failed writes return 503 and retain a retryable job.

<details>
<summary>Run the live integration suite against a fresh test tenant</summary>

With the demo server on port 3920 and evaluation enabled, run the following in a second PowerShell window. This creates a synthetic tenant and writes five test outcomes.

~~~powershell
$env:PORT="3920"
$env:FRESH_TENANT="true"
node smoke.js
~~~

</details>

## Configuration and deployment

For a fresh checkout, copy [`.env.example`](.env.example) to `.env` if you need overrides. Supply both `OPS_TOKEN` and `TMS_API_KEY` for polling on the normal server. Keep `DATA_SECRET` stable across restarts. If omitted, the app generates `.private-secret` locally. Losing the secret makes encrypted records unreadable. Keep all credentials and private files out of Git.

- **Brands** appears after Ops login. Choose a brand, greeting style, supported languages and allowed actions. Changes persist in SQLite and override brands.json for this ops database. Existing greetings do not change. Disabled actions go to a human, while STOP remains available.
- To enable the optional model, install Ollama locally, make a model available and set OLLAMA_MODEL=llama3.1:8b in .env. Clear the variable to disable inference. Only ambiguous messages with known intent words qualify. Phone-like numeric input and address cases bypass the model. The model produces one of five routing labels. The app validates changes and asks for explicit confirmation. The 300 sample replay used zero model requests and is not a benchmark of the LLM.

### Storage and hosting

The live pilot runs one Node.js 24 Docker service on Render Free with Neon Postgres in Singapore. In a restart test, the agent retained an incomplete address, accepted the missing landmark after restart and completed the correction. Background polling and reminders pause while the service sleeps.

With a dedicated Neon project, set `NEON_DATABASE_URL` and keep `DATA_SECRET` stable. Docker installs the driver. For local use with Neon, run `npm ci` first. The single server restores encrypted records at boot and batches changes to Postgres. It waits for storage before submitting a shipment write and before returning successful chat responses. Run one writer only. An abrupt shutdown may lose background changes awaiting flush. The local SQLite files are separate and are never uploaded.

For a separate deployment, build the [Dockerfile](Dockerfile), set `HOST=0.0.0.0`, use HTTPS and enable `ENABLE_EVAL=true` for grading. For SQLite deployments, mount persistent storage at `/data`. The customer channel is a WhatsApp-style web chat. Production use would need a messaging provider, stronger operator authentication, retention controls and load testing.

### Live voice tests

The public preview uses a recorded sample. The hosted Twilio test uses a different voice and requires Ops login. Calls can use trial credit or incur charges.

Configure `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` and `VOICE_TEST_TO` privately. Use international phone numbers and set `TWILIO_TRIAL=true` for a trial account. Set `OPS_VOICE_TEST=true`, `VOICE_ENABLED=true` and `VOICE_TEST_AWB=OPS-TEST` for the protected workflow.

1. Choose **Test voice reminder**, select the country code and enter your own verified number. Confirm consent, type `CALL` and select **Schedule test**.
2. A synthetic Wakefit case receives a chat reminder after about 30 seconds. Reply before the 60-second handoff to cancel. If unanswered, the server requests one call to the entered number.
3. Inspect the timeline for the provider response. The test expires after two minutes and has a five-minute cooldown. Provider acceptance alone cannot confirm that anyone answered.

The server checks the exact destination against the configured test number, optional comma-separated `VOICE_VERIFIED_TO` entries and Twilio’s verified caller IDs. Only configure previously verified numbers. Twilio restrictions still apply. An unapproved number never redirects to another phone. Regular shipments cannot trigger this hosted test.

<details>
<summary>Test one personalized Twilio voice reminder on Windows</summary>

Run `npm run voice:setup` for a one-time local setup on Windows. Enter your Twilio Account SID, primary Auth Token, Twilio caller and own verified destination in international format. After authentication these settings are encrypted for the current Windows user in %LOCALAPPDATA%\DelliveryRescue\voice.dpapi, outside Git. Run `npm run voice:check` for a read-only authentication check. Run `npm run voice` for an isolated test. Without saved settings it prompts for session-only credentials. The helper checks the account and caller using Twilio, then asks for CALL before placing one potentially billable reminder. Enter cancels. It starts one isolated in-memory customer chat on port 3922. Open the printed link. A reminder appears after 30 seconds and the test call starts after another 30 seconds without a reply. Reply before handoff or press Ctrl+C to cancel. This does not change shipments or .env. It polls the call status for up to one minute. This does not enable automatic calls. If the outcome is unclear, check the provider logs before repeating the test.

The helper detects trial accounts and supplies a custom Twimlets Echo URL with the test script. The script is visible in the URL, so use fictional test brands only. It excludes the recipient name, phone, address and shipment ID. The isolated call uses a missed Wakefit delivery in English. For trial accounts use the assigned From number shown in Try out Voice. Set TWILIO_TRIAL=true for the corresponding automated sandbox test. Check what was actually heard because provider status alone cannot verify audio content.

</details>

## AI usage log

Codex assisted with discovery, implementation, interface design, documentation, testing and deployment. Sound generated the English Wakefit preview. The runtime agent uses rules and a local character-trigram classifier. Optional Ollama inference receives only selected intent words. Application code validates actions and handles confirmation and writes.
