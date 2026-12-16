# The Invoice That Almost Got Paid: Siva Krishna Adimulam

[Open LedgerLens](https://sivakrishnahere.github.io/ledgerlens/) · [Watch the walkthrough](https://sivakrishnahere.github.io/ledgerlens/demo.mp4) · [Verification log](VERIFICATION.md) · [Questions & Assumptions](QUESTIONS.md)

## The problem, in my words

A scan and a PDF can describe the same bill. Retyping both perfectly could still lead to a second payment. A clerk needs a way to check what the document says, whether the numbers agree, and whether someone has seen this invoice before.

**Try the duplicate in one minute.** In a fresh browser profile, open Harbor Office Supply and compare the sample with its fields, tick the confirmation box and record the review. Choose **Photocopied scan**. The file is different, but the vendor and reference match. The tool holds it even though the rows add up.

## Questions I asked (and the answers), and questions I'd still ask

The brief confirms that staff receive PDFs and scans, retype invoices, and have paid one twice. It gives no cause or ledger access. I would first ask accounts payable to walk through the two records side by side. [Discovery questions and provisional answers](QUESTIONS.md) cover accounting rules, exceptions and retention. There was no direct customer interview.

## Assumptions I made

- Printed English PDFs up to 40 pages or a single image, up to 12 MB, USD, whole quantities, amounts with at most two decimal places. Use YYYY-MM-DD for confirmed dates. Both dates and explicit tax are required for the standard USD layout.
- **PDF bundles:** use Review page to select a document. Each page is extracted separately. Do not record an invoice that spans pages without reconciling all pages manually. Switching pages discards unsaved edits after confirmation.
- **Indian marketplace invoices:** supported INR layouts include labelled tax invoices and bills of supply with IGST or split GST. Dates on those layouts are DD-MM-YYYY. The grid uses net taxable values after discounts. Missing due dates prompt verification. Descriptions may omit wrapped text. Receipt, credit and debit note pages are reference-only. A credit note containing the selected invoice ID in the PDF text layer triggers a hold. Scanned references may be missed.
- The demo is for synthetic documents. Local history stores vendor, invoice number, normalized key, file fingerprint and page, issue date, GSTIN when detected, amount, currency, timestamp and edit log until site data is cleared. It includes recorded samples. Documents stay in the browser. Downloaded JSON includes source evidence and should be handled accordingly.
- Recording means a clerk checked transcription. It neither approves nor initiates a payment. A real approval requires the council's own controls.

## What I built and how to run it

Use a current Chrome browser. For local development use Node 22.12+ with npm. Tested with Node 26 on Windows.

~~~sh
npm ci
npm test
npm run dev
~~~

Open the URL Vite prints. For a static build run `npm run build` and serve `dist/` over HTTP. The public version is a static build on the gh-pages branch. The repository also includes the demo MP4.

### Review workspace

The overview starts with six synthetic examples. Try the Duplicates filter to see why two variants of the Atlas vendor name match. Adding your own files replaces the starter batch. Choose or drop up to 12 files. They run sequentially to avoid competing OCR jobs. The queue lives in this tab. Reloading discards drafts. **Clear queue** leaves saved review history intact.

- Search by vendor, filename or reference. The progress ring counts recorded reviews in this queue. **Ready** means the automated checks found no blocking issue. It still requires confirmation.
- Focus a field or line cell to find the corresponding document line. Highlighting requires a unique source line with coordinates. OCR can merge rows. Labels indicate the source or a validation problem, not a calibrated probability.
- **Enhance scan** retries OCR on a grayscale, higher-contrast copy. Compare with the untouched preview. This can also make a poor scan worse.
- The queue compares each file with earlier entries and local history. [Duplicate rules](desk.js) check matching SHA-256 fingerprints and page numbers, vendor and reference, a single detected GSTIN with the same reference, and vendor spelling variants. Similar OCR references also need matching dates, totals and currency. These checks can miss aliases or incorrectly hold different bills. Escalate matches outside this tool.
- Excel and CSV contain filtered summaries, one selected page per document. JSON includes individual rows, original values and corrections. Recorded changes retain old and new values, times and an optional reason in browser storage. This audit history is editable browser data and has no authenticated reviewer identity. Avoid sensitive notes.

### How it works

1. [read.js](read.js) renders PDFs using PDF.js and groups text by position. Images and PDFs with fewer than 35 text characters use Tesseract's English LSTM OCR locally. **Run OCR** retries a misleading PDF text layer. The model and worker are served with the site. No API key or remote inference.
2. [logic.js](logic.js) uses labelled lines and a description / quantity / unit price / amount pattern. This makes the result inspectable. Click a field for its source line. Compare against the original, especially for OCR. Never treat a missing value as a successful read.
3. Checks compare quantity × unit price, row sum, subtotal + tax, dates and normalized supplier/reference. Arithmetic uses integer cents. A wrong printed total deserves a supplier query even if extraction was perfect.
4. [app.js](app.js) allows corrections and row edits. Changes clear confirmation. Hard failures block recording. OCR and other warnings require human verification. JSON exports retain the original and current values, issues and status. Drafts and holds are not payment instructions.

### Known limits

A layout with multiple fields on one line, wrapped descriptions, hidden PDF text, discounts, handwriting or different languages can defeat the parser. A plausible wrong ID can pass. Source lines are evidence, not proof of completeness. A clerk can edit values incorrectly. There is no calibrated confidence score.

The duplicate key removes punctuation and case outside ASCII letters and numbers. It can merge distinct references and miss aliases, OCR substitutions or reused numbers. History is per origin and browser profile. Clearing storage, changing devices or concurrent saves can defeat the check. There is no identity management, immutable audit log or production security review.

## How I checked it works

[Verification log](VERIFICATION.md) lists inputs, observations and failures. Run `npm test` for logic tests. With Chrome installed and the dev server running, run `node verify.mjs http://localhost:5173/` in another terminal, substituting the displayed URL. Run `node batch.mjs http://localhost:5173/` for the queue, exports, highlighting, scan enhancement and corrections. Both scripts use isolated browser profiles.

## How I used AI tools

OpenAI Codex implemented the prototype, generated synthetic invoices, wrote and ran the checks, and prepared documentation and a captioned browser walkthrough. The task conversation is supplied separately. Tesseract is the runtime AI component. Field mapping and checks are deterministic. The examples were generated alongside the parser, so success on them cannot establish real supplier accuracy.

## What I'd do next with more time

Start with redacted supplier invoices and the original duplicate. Measure missed and incorrect holds. Connect vendor IDs to pending and paid entries, make duplicate prevention atomic in the payment system and log corrections with reviewer identity. Then use the observed errors to decide whether additional layout models are justified.

## Demo: [3-minute captioned walkthrough](https://sivakrishnahere.github.io/ledgerlens/demo.mp4)

[Download from the repository](demo.mp4). The walkthrough uses timed captures of the running app, including the failure case. No audio.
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
