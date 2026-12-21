# Walkthrough

## Three-line project summary

Dellivery Rescue helps customers reschedule failed orders, correct addresses, request online payment or confirm returns in four languages.
A Node.js service combines local intent classification, confirmed TMS writes, encrypted SQLite storage and a live operations desk.
Next I would compare delivered orders and RTO against a desk-only holdout, then connect a consent-aware calling provider.

## Show the workflow

Open a fresh address case. Enter “Flat 22, Lake Road, near City Park, 56003”. Correct the PIN to 560038. Check the read-back and confirm. Point out the difference between simulation and a sandbox timeline. Open a second customer chat, take over from the desk and demonstrate that the bot pauses. Use a new case to show STOP.

## If a courier gets the wrong slot

“I’m sorry we sent the courier at the wrong time. I’ll pause automated changes for the affected cases and ask dispatch to check the current booking before anyone retries. We’ll compare the customer’s words, the exact date and slot we showed them, their confirmation and the TMS timeline. If we parsed the wrong day, we’ll check other bookings using that language and date rule. If the write timed out, we’ll look for an accepted booking before retrying. We’ll confirm the corrected time with the customer through an allowed channel, coordinate one change with dispatch and verify it in the courier system. I’ll report the affected count and add the example to regression tests before we resume.”

## What to measure first

Daily review of first contact within 30 minutes, duplicate and wrong-slot incidents, handoff backlog, opt-outs, median and p90 resolution time. Compare next-attempt deliveries, mature RTO and incremental costs by brand, language and reason. Treat the in-app rescue rate as an early indicator only.

## Before publishing

Use genuine commits as you review and change the project. Keep pilot files and keys private. Check Git history, confirm the public deployment works in incognito and verify both hooks. Review the AI usage log and only make authorship declarations you can personally attest to.
