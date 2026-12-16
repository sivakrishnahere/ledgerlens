# Questions & Assumptions

The brief reports a double payment and manual re-entry. No council representative was available to confirm the details below. These are proposed discovery questions, not interview findings.

| What I would ask | Working assumption and consequence |
|---|---|
| Can we trace last month's duplicate? Was it a rescan, a vendor alias, or two clerks working concurrently? | Start with the same supplier and reference on different files. Compare those fields even when the amount changes. A match puts the invoice on hold. |
| Which system owns invoice IDs and payment status? Can we read vendor IDs and pending, paid, voided and reversed entries? | No integration credentials. Compare earlier queue entries and saved reviews in this browser. No match says nothing about payments elsewhere. |
| Can suppliers reuse numbers across years, issue revised invoices, or share a trading name? | Do not silently release a match. Refer it to accounts payable. A future design should use canonical vendor IDs and explicit revision links. |
| Which fields does the payment system require? What is its import schema? | Require vendor, number, issue and due dates, a supported currency, rows, subtotal, explicit tax and total. Export draft or reviewed JSON for inspection. No direct import. |
| Which date formats, currencies, tax rules and tolerances are valid? | Ask for ISO dates, integer quantities and cents or paise. Require exact equality. Escalate unclear dates, credits and exceptions. Never silently assume missing tax is zero. |
| Could we see redacted examples from the top suppliers and the worst scans? Are handwritten, multi-page or bundled invoices common? | Support printed English PDFs up to 40 pages. Verify the page groups, every row and the final totals. Keep separate invoices and notes apart. Request another copy if the page is unreadable. |
| Is a PO, receiving confirmation, vendor bank verification or second approver required? | None of these are available in the demo. The review only covers transcription and consistency. Keep existing payment controls. |
| Where may files and review logs be stored? Who can correct or delete records? | Synthetic documents only. Local processing and local browser history for the demo. No hosted document store. Require approved retention, access control and audit rules before any pilot. |
| Which suppliers repeat layouts, and who may approve a new template? | A clerk checks each draft. Layout rules stay in the current browser. A shared library would need an owner, version history and validation on unseen invoices. |
| May a clerk send invoices to an external AI service? | Assume no approval for council data. Local only keeps files in the browser. The optional hosted Gemini workflow passes approved synthetic or permanently redacted documents through Cloudflare to Google. |
| How will we judge a pilot? | Compare field errors, missed duplicates, false holds and median review time with the existing process. Agree on tolerances before rollout. |

## First proposed pilot

Reconstruct the duplicate with redacted records. Then have two clerks independently label a representative sample including failures. Reserve unseen suppliers for evaluation. Run alongside the current workflow without changing payments. Investigate every incorrectly cleared invoice before expanding scope.
