# Dellivery NDR discovery

## People and problem

Ritu owns last-mile performance. Fatima and 40 desk agents call from a spreadsheet in Gurugram. Karan owns the TMS and the courier app depends on its next-run instructions. Brand teams pay ₹150–200 per return. Customers need a way to correct a failed delivery in a familiar language while couriers need one unambiguous instruction.

The brief estimates 18% of COD shipments fail the first attempt. The desk reaches about 35% of customers, often too late to avoid return. The separate 31% pilot RTO baseline needs a denominator check with Ritu before reporting lift.

The 2,000 supplied events contain 757 unreachable customers, 462 address issues, 270 future delivery requests, 266 refusals and 245 cash issues. Scheduling covers 51.35% by initial reason, but the customer's actual request takes precedence.

## Five-day pilot scope

Poll open NDRs even if webhooks drop. Open one chat per NDR, ask in the preferred language and follow language switches. Collect a valid slot, correct the address with a landmark and serviceable PIN, request a payment link, or confirm refusal. Read back details before updating the TMS. Do not infer refusal from silence. Send one reminder, then route to the desk. STOP immediately suppresses outreach and requests a TMS opt-out. Abuse ends the conversation politely.

The desk can filter, take over, reply, resume and inspect a timeline. A browser chat represents the customer channel. Production WhatsApp onboarding, actual payment collection, refund decisions, changing route capacity, customer identity verification and real phone calls are outside this local pilot.

## Measurement plan

| Measure | Definition and decision |
| --- | --- |
| RTO | Distinct returned AWBs / eligible pilot AWBs in a mature cohort. Confirm the baseline population, then target below 24% from 31% in four weeks. |
| Reattempt success | Delivered at next attempt / completed reattempts, target above 70%. Report pending attempts separately. |
| Contact | First outbound within 30 minutes of failed attempt / all eligible NDRs, target 100%. Measure actual replies separately against the desk's 35% reach. |
| Resolution | Median failure-to-confirmed-disposition under two hours. Show unresolved backlog and p90 alongside median. The UI currently measures from local intake. |
| Economics | Messaging, model, calls and operator labour / incremental deliveries saved against a holdout. Investigate above ₹10. UI estimates message cost per accepted recovery action only. |

In week one randomize eligible AWBs within brand, reason and language between desk-only and assisted care. Track opt-outs, duplicate writes, incorrect slots, unserved PINs, handoff age and complaints daily. Sample transcripts across languages with access controls. Stop automated writes for any duplicate or confirmed incorrect booking, reconcile with dispatch, and re-enable only after regression coverage. Compare mature delivery outcomes at four weeks. Avoid counting a payment link or address change as delivered.

## Operational risks

Missing language defaults to English. Ambiguous replies need human review. An HTTP timeout can conceal a successful booking, so persist the exact operation and reuse the same idempotency key. Confirm channel consent, permitted hours, escalation ownership and data retention before a real rollout. The seeded feed contains old failures, so exclude backfill from contact SLA measurement.
