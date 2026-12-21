# Dellivery rescue architecture

~~~mermaid
flowchart LR
  T[TMS open NDR feed] --> P[Paginated poller]
  P --> C[Conversation state]
  E[Evaluation API] --> C
  W[Customer web chat] <--> C
  C <--> A[Local intent classifier and policy]
  A --> V[Date and PIN validation]
  V --> Q[Customer confirmation]
  Q --> J[Persist pending operation]
  J --> R[Rate limiter and retries]
  R --> T
  C <--> D[(Encrypted SQLite records)]
  C <--> O[Operations desk]
  C --> M[Reminder timer]
  M --> O
~~~

## Data and execution

One Node 24 process serves static files and JSON. The case ID derives from the tenant key digest and NDR ID. SQLite stores a case ID and AES-256-GCM ciphertext including AWB, reason, city, brand, language, timestamps, state, history, any pending proposal, write job and sandbox credential. Each save generates a new IV. The blocked table stores a tenant-scoped contact digest. The phone is discarded after computing that digest. Protect the secret separately from the database.

Waiting → active → confirmation → review while writing → resolved. Other exits include closed for abuse, blocked for STOP and human for agent requests or inactivity. An operator can resume automation. A timer checks every five seconds. No reply for one interval triggers one reminder. Another interval routes the case to the desk. The optional voice adapter posts AWB and language to an authenticated provider bridge only for ops cases.

Rules handle explicit intents, refusals, STOP, policy limits, language and slot extraction. A local nearest-neighbour classifier compares character trigrams with hand-authored examples. It cannot authorize writes. The agent uses controlled responses, with no third-party model prompts or transcript logging. Customer text remains visible in authorized chats. Demo data is shared in the demo inbox, so only enter fictional details.

## Delivery guarantees and trade-offs

A per-case promise queue serializes messages. Persist the write before sending. Retries reuse a SHA-256 key over case, operation and payload. On exhausted retries keep the job for explicit retry or a subsequent message. The sandbox must honor the idempotency header. A failed response alone never produces a success reply. STOP registers local suppression before the network call.

A per-key rolling window admits 30 requests per minute including retries. Network errors, 408, 429 and 5xx use bounded exponential backoff with jitter and numeric Retry-After. Polls follow next_page and repeat five minutes after completion. The next sweep can recover rows skipped by a changing feed.

Run one replica on persistent storage. The rate limiter, locks and active case index are process-local. A restart resets the request window. Multi-replica operation needs a shared queue, durable rate reservations and transactional row locking. The UI refreshes every three seconds and fetches the full authorized inbox. Larger fleets need server-side filters, incremental events, retention and role-based access. Chat links are bearer capabilities and should be short-lived and identity-bound before production.

## Optional integrations

For ambiguous text, extras.js restricts the input to a list of delivery words before calling the local Ollama chat endpoint. Schema-constrained labels feed the rule engine. Model output cannot invoke a TMS write. A timeout falls back to the local conversation flow. The policies table stores per-brand ops overrides for the dedicated SQLite database. Accepted voice requests and model usage are tracked per case for the cost report. A manual shipment refresh records a TMS status snapshot without changing the original rescue classification. The optional Twilio adapter uses an explicitly configured test number, never the number on a shipment.
