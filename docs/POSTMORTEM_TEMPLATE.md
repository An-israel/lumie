# Postmortem: <short title>

**Blameless.** This is about how the system and our process let the problem
happen, not about who made a mistake. People acted on what they knew at the time.

| | |
|---|---|
| Date | YYYY-MM-DD |
| Written by | |
| Status | Draft / Reviewed / Actions done |
| Severity | Customers couldn't order / some customers affected / no customer impact |

## Summary

Two or three sentences: what happened, how long, and how it was fixed.

## Impact

- Who was affected (customers, staff), and how many.
- Orders or payments affected (numbers; list order numbers in an appendix if needed).
- Money involved (refunds, lost sales, if known).
- How long: from first impact to full recovery.
- Error budget used (see docs/ENGINEERING.md, "SLOs, SLIs and error budget").

## Timeline (Lagos time)

| Time | What happened |
|---|---|
| HH:MM | First sign of the problem (alert, customer message, ...) |
| HH:MM | Someone started looking |
| HH:MM | Cause found |
| HH:MM | Fix or workaround in place |
| HH:MM | Confirmed back to normal |

## Root cause

What actually caused it. Keep asking "why?" until you reach something we can
change (a missing check, a missing alert, an unclear step), not "someone forgot".

## What went well

## What went badly

## Where we got lucky

## Action items

| Action | Type (prevent / detect / respond) | Owner | Due | Done |
|---|---|---|---|---|
| | | | | |

Add a test or an alert for every cause, so the same problem can't come back
unnoticed. Update docs/RUNBOOK.md if a step was missing or wrong.
