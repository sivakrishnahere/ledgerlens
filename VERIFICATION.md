# Verification log · 15 December 2026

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

Two OCR regression tests bring the total to 20. A currency symbol misread previously caused an incorrect USD fallback and included a Total row as an item. Tests now cover both behaviours. The browser suite also verifies that Run OCR preserves validated PDF fields.
