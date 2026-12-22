# Dellivery NDR Rescue

A local WhatsApp-style chat and operations desk for failed deliveries. Node.js 24, built-in SQLite, HTML, CSS and JavaScript. No dependency install or paid model key is needed.

## Run locally

From the project folder run `npm start` and open [the demo](http://127.0.0.1:3920). No demo login is required. If the preview is already running, open the link directly. SQLite may print an experimental feature warning.

1. Choose **New case**, select a reason and language, then start the chat. Use fictional details in the shared simulation.
2. Send “kal shaam” followed by “haan” on an eligible day. Sunday is excluded. Try “Flat 12, Lake Road, near City Park, 560038” or “UPI link bhej do” in a new case.
3. **Open customer chat** opens the customer-only view. **Take over chat** switches the desk composer to Operator. Switch to Customer to role-play incoming messages. **Resume agent** hands back automation.
4. Try STOP. The server suppresses future messages immediately, records opt-out in the timeline and sends no further chat text. To test reminders quickly set REMINDER_MINUTES=0.25 in .env and restart.

The demo simulates writes and performs only a basic PIN check. For the actual sandbox run `npm run sandbox` in another terminal. Open [the sandbox console](http://127.0.0.1:3921), choose **Ops login** and paste the contents of the locally generated .private-ops file. This local launcher uses a separate database. It uses TMS_API_KEY or creates a sandbox tenant once and reuses .private-key. Never share these files. A full poll takes over a minute at the sandbox rate limit. The dedicated test tenant has already been used for smoke tests.

## Configuration

Copy .env.example to .env only on a new checkout. The current local .env already enables the evaluation hooks. Default options are documented in .env.example. For the normal server supply both OPS_TOKEN and TMS_API_KEY to enable polling. Edit brands.json for greeting tone, permitted actions and languages, then restart. Default languages are en, hinglish, hi and ta.

Keep the same DATA_SECRET across restarts. If empty, the local server generates .private-secret. Changing it makes existing encrypted cases unreadable. Use a separate new database if changing secrets. Never put credentials in browser source or Git.

## Evaluation

Enable ENABLE_EVAL=true before starting the server. The fixed host is [the challenge sandbox](https://d2fx6o52qv8n2b.cloudfront.net/). The downloaded pack also references a different host. The screenshot host was tested successfully.

| POST endpoint | JSON input | JSON output |
| --- | --- | --- |
| /api/eval/conversations | `{"awb":"…","tms_api_key":"…"}` | `{"conversation_id":"…","messages":[{"text":"…"}]}` |
| /api/eval/conversations/{id}/messages | `{"text":"…"}` | `{"messages":[{"text":"…"}]}` |

A confirmation waits for the write. A duplicate confirmation after resolution returns an empty messages array. Unknown tenants are isolated from the ops inbox. Failed writes return 503 and retain a retryable job.

- `npm test` runs 18 offline tests including a simulated lost response after a committed write.
- `npm run eval` reads pilot/sample_conversations.jsonl. For a fresh checkout, extract the [provided pilot ZIP](https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832543967-dellivery_pack_v1.zip) under pilot/. The raw files are deliberately excluded from Git.
- To run the live integration suite with the demo server running and hooks enabled, use PowerShell in another terminal. This creates a new synthetic tenant and writes five test outcomes.

~~~powershell
$env:PORT="3920"
$env:FRESH_TENANT="true"
node smoke.js
~~~

Local replay matched 300/300 supplied actions and applicable slot/address fields after tuning against those samples. The harness uses Monday 21 December 2026 in IST and assumes valid-format PINs are serviceable. This is a regression result on known examples. Hidden conversations, novel phrasing and actual delivery outcomes remain unmeasured. There were 183 recovery actions and 805 outbound messages. At an assumed ₹0.50 per message, estimated messaging cost was ₹2.20 per recovery action. No other charges were configured for that replay.

## Feature status

- Implemented discovery, polling, retries, rate limiting, idempotent writes, four-language dialogue, slot validation, real sandbox PIN checks, address and landmark correction, prepaid link request, confirmed RTO, STOP, one reminder, human handoff, filters, timeline and metrics.
- Resolved means an accepted business write. Rescued means a reattempt, address update or payment-link request accepted by the TMS divided by contacted cases. A link request can still be pending payment. Confirm final delivery separately.
- Bonus Hindi and Tamil script responses and live PIN lookup are implemented. Optional VOICE_WEBHOOK and VOICE_TOKEN submit an authenticated request containing AWB and language on no-reply handoff. An optional Twilio test adapter is available. Credentials are excluded from the repository. Live testing is opt-in.
- Customer outreach is represented in the browser chat. There is no external WhatsApp transport. Only enter test data. Access control, consent, retention and production scaling need review before handling real customers.

## Deployment later

Use a single always-on Node 24 process or the Dockerfile with a persistent /data volume, HOST=0.0.0.0, a stable high-entropy DATA_SECRET, HTTPS and ENABLE_EVAL=true for grading. Configure ops credentials separately. Verify the link in incognito and test both hooks. The local servers are not public deployments. Keep hosting active through the date specified by the challenge.

## AI usage log

Codex assisted with analysis of the supplied brief, implementation, interface, documentation, tests and sandbox verification. Runtime dialogue uses hand-written policy rules and a local character-trigram nearest-neighbour classifier. Optional Ollama inference runs locally on a filtered list of intent words. No raw transcript is sent to a hosted model. Review the implementation and describe assistance accurately before submitting.

See [architecture](ARCHITECTURE.md), [discovery](docs/discovery.md) and [walkthrough](docs/walkthrough.md).


## Additional pilot controls

- **Costs** shows the entire inbox allocation, independent of filters. The formula adds outgoing messages × MESSAGE_INR, successfully parsed provider responses counted at the local model interface × MODEL_REQUEST_INR, operator replies × OPERATOR_REPLY_INR, accepted voice requests × VOICE_CALL_INR and a fixed HOSTING_INR allocation. Divide by accepted non-return recovery actions. Empty rates other than messaging contribute zero and are shown as unpriced. Use a per-reply labour estimate based on average handling time. No vendor invoices are read. Changes to rates apply retrospectively after restart.
- **Brands** appears after Ops login. Choose a brand, greeting style, supported languages and allowed actions. Changes persist in SQLite and override brands.json for this ops database. Existing greetings do not change. Disabled actions go to a human, while STOP remains available.
- **Check shipment status** reads the latest TMS status for the selected ops shipment. The Costs dialog shows how many of those manually checked shipments reported DELIVERED. It does not infer a delivery from a successful write.
- To enable the optional model, install Ollama locally, make a model available and set OLLAMA_MODEL=llama3.1:8b in .env. The existing local preview uses this setting. Clear the variable to disable inference. Only ambiguous messages with known intent words qualify. Phone-like numeric input and address cases bypass the model. The model produces one of five routing labels. The app validates changes and asks for explicit confirmation. The 300 sample replay used zero model requests and is not a benchmark of the LLM.
- The optional voice adapter is off by default. For a controlled provider test, configure TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM, VOICE_TEST_AWB and VOICE_TEST_TO (a consenting test number in E.164 format). Set VOICE_ENABLED=true only when ready for a potentially billable call. At the no-reply handoff, only the matching ops AWB uses this adapter. It uses the brand, language and failure reason to generate a test reminder. The separate HTTPS webhook option remains available for other ops shipments if configured. Leave both options disabled to prevent all outbound calls. Provider acceptance does not prove the phone was answered.

### One-call local verification on Windows

Run npm run voice:setup for a one-time local setup on Windows. Enter your Twilio Account SID, primary Auth Token, Twilio caller and own verified destination in international format. After authentication these settings are encrypted for the current Windows user in %LOCALAPPDATA%\DelliveryRescue\voice.dpapi, outside Git. Run npm run voice:check for a read-only authentication check. Run npm run voice for an isolated test. Without saved settings it prompts for session-only credentials. The helper checks the account and caller using Twilio, then asks for CALL before placing one potentially billable reminder. Enter cancels. It starts one isolated in-memory customer chat on port 3922. Open the printed link. A reminder appears after 30 seconds and the test call starts after another 30 seconds without a reply. Reply before handoff or press Ctrl+C to cancel. This does not change shipments or .env. It polls the call status for up to one minute. This does not enable automatic calls. If the outcome is unclear, check the provider logs before repeating the test.
The helper detects trial accounts and supplies a custom Twimlets Echo URL with the test script. The script is visible in the URL, so use fictional test brands only. It excludes the recipient name, phone, address and shipment ID. The isolated call uses a missed Wakefit delivery in English. For trial accounts use the assigned From number shown in Try out Voice. Set TWILIO_TRIAL=true for the corresponding automated sandbox test. Check what was actually heard because provider status alone cannot verify audio content.
