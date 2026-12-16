# LedgerLens verification log

The current build passed 83 automated tests on Windows with Node and Chrome browser checks. The dated examples below document how the prototype evolved.

## One-page training and longer PDFs

In an isolated Chrome session, removed every previously saved template, taught a one-page synthetic invoice and reloaded. Uploaded a five-page invoice with a new ID, five rows at 10.00 and tax of 2.00. Expected one draft for SINGLE-5 with total 52.00. All five rows appeared, the total remained 52.00 when previewing page five and confirmation stayed unchecked. Neither the Gemini prompt count nor the provider call count increased. The provider was simulated. Run `npm run build` then `node gemini-check.mjs` to repeat this test.

[Document tests](document-layout.test.js) cover changed product descriptions, missing middle rows, duplicate page numbers, unexpected IDs, a credit note, changed columns, separate invoices and incorrect totals. Rejecting a match means the clerk must review the file locally or decide whether to request Gemini. The test set cannot establish a real supplier success rate.

## Initial checks

**Environment** Windows, Chrome via Playwright, Node 26.15.0. The final browser run targeted [the published site](https://sivakrishnahere.github.io/ledgerlens/) in a fresh profile. The original 16 logic tests passed. Two GST cases added later also pass (18 total). The browser assertions passed after the Pages build completed. The first launch during deployment timed out waiting for the canvas.

## Expected values and observations

These are synthetic fixtures, not a customer dataset. The main example is Harbor Office Supply, HOS-2041, issued 2026-11-02 and due 2026-12-02. The independent arithmetic check is 12 × $25 + 2 × $85 + 5 × $6 = $500, plus $40 tax = $540. The expected array in [verify.mjs](verify.mjs) includes the descriptions and every numeric cell.

| Input | Expected check | Observed result |
|---|---|---|
| [1.pdf](public/1.pdf) | Match all 20 fields, require confirmation | 20/20 matched. Save disabled before confirmation. Recorded locally. Reloading flagged the same invoice. |
| [2.pdf](public/2.pdf) | Printed $590 exceeds expected $540 by $50 | Held. Extracted the printed amount correctly and identified a subtotal plus tax conflict. Do not edit a supplier error just to balance. |
| [3.pdf](public/3.pdf) | 03/04/2026 has two interpretations | Held. Preserved the text. Simulated confirmation of March 4, entered 2026-03-04 and compared original and corrected JSON. Editing the total again cleared confirmation. |
| [4.pdf](public/4.pdf) | Reference omitted | Held for missing invoice number. No reference invented. |
| [5.pdf](public/5.pdf) | Second amount printed as $160 for 2 × $85 | Held on line 2 and subtotal. Printed rows sum to $490, while subtotal says $500. |
| [6.pdf](public/6.pdf) | Due 2026-10-02 before November issue | Held for reversed dates. |
| [scan.png](public/scan.png) | Slightly rotated, grayscale and blurred copy of 1 | 20/20 values matched via OCR. Different filename still triggered a duplicate after recording 1. |
| [scanned.pdf](public/scanned.pdf) | Image-only copy embedded in a PDF | Automatic OCR, 20/20 matched, duplicate blocked. |
| [faint.jpg](public/faint.jpg) | 460 × 552 tilted, blurred, compressed copy | OCR failed on the reference, due date and all rows. Issue date became 2026-1102. The total was correct. The missing reference prevented a duplicate match. Other checks blocked recording. An incorrect non-USD warning also appeared. Request a better copy. |
| [services.pdf](public/services.pdf) | Alternate layout, unlabelled vendor, $1,200 and explicit $0 tax | Parsed Maple Street Services LLC, MS/102 and 2 × $600.00. Total normalized to 1200.00. Vendor heading inference prompted verification. |
| [7.pdf](public/7.pdf) | Two pages | Page selector offers both pages. The blank second page cannot be recorded. Earlier builds rejected the whole file. |

## How to reproduce

Run `npm ci`, `npm test`, then `node verify.mjs https://sivakrishnahere.github.io/ledgerlens/` with Chrome installed. The script uploads the local fixtures into an isolated profile, checks the screen and parses the downloaded JSON. For a manual check, open each linked file alongside the form, verify individual rows, and try ticking confirmation on an invalid invoice. The record button should stay disabled.

The scan variants share a source. These results measure specific behaviours on a small controlled set, not a general accuracy rate. A normal-looking but incorrect vendor or ID could escape checks. Real evaluation needs unseen suppliers, actual ledger matches and independently labelled cases.

### Comparing OCR with PDF text
Run OCR on a digital PDF to compare recognition with embedded text. If PDF fields pass validation or have fewer issues, they remain in the form. Use View text to inspect both readings. A valid-looking field can still be wrong. For GST layouts with an unreadable rupee symbol, verify inferred currency.

## Queue and workspace regression checks

31 logic tests including duplicate variants, alternate header labels and CSV escaping. Browser scripts use Chrome in an isolated context.

| Scenario | Observed result |
|---|---|
| [Atlas](public/atlas.pdf) and [copy](public/atlas-copy.pdf) | Corporate suffix and punctuation changes still produced a duplicate hold on the later document. |
| Four-file batch including a scan | Four queue rows. Searching Atlas returned two. The CSV contained two records plus headers. The Excel download had the XLSX ZIP signature. |
| Source evidence | Focusing a vendor on a scan and the issue date on a PDF displayed line highlights. |
| Correction history | A corrected date persisted while switching documents. Recorded history included the prior date and reason. A test caught a moving confirmation checkbox, fixed by showing the reason field during editing. |
| Image enhancement | High-contrast OCR ran on the sample scan. No claim of accuracy improvement across arbitrary scans. |

Run `node batch.mjs http://localhost:5173/` after starting the dev server. These checks cover synthetic examples. The mock batch is not a benchmark of supplier accuracy.
## Additional layouts

40 logic tests after adding three marketplace cases and six column-order and currency variants. [Marketplace GST bundle](public/marketplace.pdf) uses synthetic data. Page 2 contains a two-unit purchase with two separate 180.00 tax lines. Expected total 2360.00. Page 1 contains a separate fee with total 118.00. A missing tax component must trigger a hold. Manual source assignment was checked in Chrome by selecting a vendor substring and confirming the edit history changed.

### Local retail fallback

47 logic tests. The synthetic [retail receipt](public/retail.pdf) checks discounted prices and included tax. Two shirts cost 1200 before discount, 1000 afterwards. The bag adds 180. The printed total is 1180 including 90 CGST and 90 SGST, leaving 1000 before tax. Run node retail.mjs http://localhost:5173/ to check the receipt and confirm that a changed total disables recording. No brand-specific success rate is implied.

## Gemini local integration

The browser check in gemini-check.mjs uses an injected provider response, not a real account. It checks that cancelling sends nothing, requests carry a JPEG, only selected fields change, invalid totals are blocked, confirmation resets and a simulated quota error preserves the form. Direct requests without the local origin and required header are rejected. Live account access and model accuracy are unverified.

## Gemini-first and retail regression checks

- A marketplace PDF split Unit and Price across header lines. The reader missed the table. After allowing a wrapped heading, the PDF text produced INR 1,474.58 plus 265.42 tax, matching the printed 1,740.00. An OCR retry retained the product total.
- An apparel invoice separated the description, HSN and amounts and printed a fee on another page. After adding a GST table reader, the product page gave INR 4,660.19 plus 139.81 tax and the fee page gave INR 16.95 plus 3.05. Checked the two totals against the PDF separately. Kept the documents local and used invented examples in regression tests.
- Automated browser checks use a simulated provider. Verified a declined prompt, successful draft, blank field fallback, manual changes, validation hold, provider quota error and local-only mode. Unit tests also check conflicting totals. These tests measure the integration, not real Gemini accuracy.

### Whole PDF mode

Generated a synthetic four-page PDF in Chrome. The simulated Gemini endpoint received the exact PDF bytes once. Pages 1 and 2 produced one invoice with a total of 60.00. Page 3 produced a separate invoice for 20.00. Page 4 appeared in the excluded page warning. Previewing page 2 preserved a vendor edit without another request. Omitting page 4 from the simulated response held the review. No private invoices or real provider keys were used in this integration test.


### Saved layout checks

The browser test used a synthetic supplier with an unfamiliar Ticket code label. Confirmed the corrected invoice number, taught the layout and reloaded Chrome. A new two-page file with distinct IDs R-512 and R-513 and an amount of 95.00 on each page filled two drafts locally. The simulated provider call count stayed unchanged and no consent prompt appeared. A different supplier triggered the prompt. Declining made no call. Removed the saved layout. Unit tests also reject conflicting mappings, invalid sums, ambiguous matches and unverifiable corrections. These examples do not establish a real-world match rate.

### Multi-page layout reuse

A browser test trained from a recorded two-page draft while the second page was visible, then reloaded the app. A changed invoice with a new ID and a different second row produced the new total of 98.00. The simulated Gemini request count did not increase. Re-uploading the original raised the duplicate warning. Another browser test grouped both pages locally, taught the layout and checked a fresh total of 103.00 without a cloud request.

Separately tested local grouping, saving, reloading and replay on three private retail PDFs with two, three and eight pages. The eight invoice totals matched the earlier checks. These files stayed on the device and are not shipped. Replay checks repeatability. Changed synthetic invoices test fresh extraction. Neither test guarantees accuracy on other layouts.

### Variable page counts

Chrome grouped and taught a three-page synthetic invoice, reloaded and read a five-page invoice with a fresh ID, five rows and a total of 52.00. No Gemini prompt appeared and the simulated provider call count stayed unchanged. Unit tests also cover shorter and longer groups through 40 pages, bad page numbering, conflicting IDs, incorrect totals and a shifted fee invoice with its credit note. No live Gemini request is needed for these checks.

### Hosted gateway and three modes

The [Worker tests](worker.test.js) use a simulated provider and in-memory transaction stub. Checked the shared rolling 60-minute cap, per-IP spacing, UTC midnight rollover, denied origins, invalid files, missing secret and quota failure. A successful synthetic PDF request left 19 slots. An immediate second attempt returned HTTP 429 before reaching the provider. The local launcher integration test also passed with the shared Gemini request module. Live provider accuracy has not been measured.

The first emulator run exposed a Windows storage issue and an unsupported redirect option. The concurrency test uses an ephemeral Durable Object in Miniflare. The Worker now uses manual redirect handling and rejects non-success responses. In a simultaneous three-request test one synthetic request reached the mock provider and two received HTTP 429. Cloudflare production configuration uses persistent SQLite storage.

### Rolling quota

Simulated 20 attempts from one IP spaced ten seconds apart across UTC midnight. Attempt 21 was rejected. A different IP was also blocked until the earliest reservation reached 60 minutes. Exactly one slot became available then. Tested 20 distinct clients and migration away from the previous daily counter. No live Gemini allowance was consumed by these tests.
