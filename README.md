# The Invoice That Almost Got Paid: Siva Krishna Adimulam

[Open LedgerLens](https://sivakrishnahere.github.io/ledgerlens/?v=8) · [Watch the walkthrough](https://sivakrishnahere.github.io/ledgerlens/demo.mp4) · [Verification log](VERIFICATION.md) · [Questions & Assumptions](QUESTIONS.md)

## The problem, in my words

A scan and a PDF can describe the same bill. Retyping both perfectly could still lead to a second payment. A clerk needs a way to check what the document says, whether the numbers agree, and whether someone has seen this invoice before.

**Try a recurring supplier.** Teach one verified invoice with **Teach this layout**. On the next upload, LedgerLens can read the same table across multiple pages, even when the sample had only one page. A successful local match uses zero Gemini calls. The clerk still checks the result.

**Try the duplicate in one minute.** In a fresh browser profile, open Harbor Office Supply and compare the sample with its fields, tick the confirmation box and record the review. Choose **Photocopied scan**. The file is different, but the vendor and reference match. The tool holds it even though the rows add up.

## Questions I asked (and the answers), and questions I'd still ask

The brief confirms that staff receive PDFs and scans, retype invoices, and have paid one twice. It gives no cause or ledger access. I would first ask accounts payable to walk through the two records side by side. [Discovery questions and provisional answers](QUESTIONS.md) cover accounting rules, exceptions and retention. There was no direct customer interview.

## Assumptions I made

- Printed English PDFs up to 40 pages or a single image, up to 12 MB, whole quantities, amounts with at most two decimal places. Use YYYY-MM-DD for confirmed dates. Both dates and explicit tax are required for the standard USD layout.
- **Local PDF bundles** — Choose **Group pages locally** before editing. Assign continuation pages to the same invoice, keep distinct invoices separate and mark supporting notes. Verify all assignments before reading. Switching preview pages after grouping preserves the draft.
- **Indian marketplace invoices:** supported INR layouts include labelled tax invoices and bills of supply with IGST or split GST. Dates on those layouts are DD-MM-YYYY. The grid uses net taxable values after discounts. Missing due dates prompt verification. Descriptions may omit wrapped text. Receipt, credit and debit note pages are reference-only. A credit note containing the selected invoice ID in the PDF text layer triggers a hold. Scanned references may be missed.
- The demo is for synthetic documents. Local history stores vendor, invoice number, normalized key, file fingerprint and page, issue date, GSTIN when detected, amount, currency, timestamp and edit log until site data is cleared. It includes recorded samples. Local processing keeps documents in the browser. Gemini asks for approval before sending the file. Use synthetic or permanently redacted data. Downloaded JSON includes source evidence and should be handled accordingly.
- Recording means a clerk checked transcription. It neither approves nor initiates a payment. A real approval requires the council's own controls.

## What I built and how to run it

| Mode | How to start | Where files go |
|---|---|---|
| Hosted demo | [Open LedgerLens](https://sivakrishnahere.github.io/ledgerlens/?v=8) | Local checks in the browser. Approved Gemini requests use the configured Cloudflare Worker. |
| Windows, local only | Build the app and run **Start LedgerLens.cmd**. Press Enter at the key prompt. | Stays on your computer |
| Optional Gemini | Use the same launcher and enter your key privately | Google receives the whole PDF or page image only after approval |

Use a current Chrome browser. For local development use Node 22.12+ with npm. Tested with Node 26 on Windows.

~~~sh
npm ci
npm test
npm run dev
~~~

Open the URL Vite prints. For a static build run `npm run build` and serve `dist/` over HTTP. The public version is a static build on the gh-pages branch. The repository also includes the demo MP4.

### Choose an extraction mode

| Mode | What happens after upload |
|---|---|
| **Smart mode** | Tries a saved layout locally first. On a miss, asks before using Gemini when available. |
| **Gemini AI** | Skips saved templates and asks to read the complete PDF or image. The clerk still checks the draft. |
| **Local only** | Uses saved templates, PDF text and OCR. No document goes to Gemini. |

On the hosted site, a status request checks service availability without uploading an invoice. If the Worker or secret is unavailable, the app displays a notice and uses local extraction. Declining consent keeps the document local. The original PDF includes hidden text and metadata. Use synthetic or permanently redacted files only.

### Hosted Gemini usage limits

The demo uses `https://ledgerlens-invoices.sivakrishnahere.workers.dev`. The [Worker](worker.mjs) permits **20 attempts sitewide in any rolling 60 minutes**, with at least **10 seconds** between attempts from the same IP. The hosted upload limit is **4 MiB** and the app supports up to 40 PDF pages. Each response is capped at 8,192 output tokens. The Windows launcher uses its own key and is separate from the shared demo quota.

The [Durable Object](https://developers.cloudflare.com/durable-objects/get-started/) reserves a slot before calling Google. Provider failures consume a slot. Concurrent requests use the same transactional counter. A missing counter stops the request. One IP can use the full allowance when no one else is using it. Each request frees its slot after 60 minutes. The counter keeps at most 20 timestamps and keyed IP hashes, dropping expired entries on the next successful reservation. Invoice bytes and model output are processed in memory. Cloudflare and Google may process request data under their respective terms. Origin checks control browser access. This is a public demo with no clerk authentication. Quotas limit requests and cannot guarantee a particular bill.

### Deploy the Worker

1. Run `npm ci`, `npm test`, `npm run worker:check` and `npx wrangler login`. Use a Cloudflare account with a workers.dev subdomain.
2. Review [wrangler.jsonc](wrangler.jsonc). Set SITE_ORIGIN to the exact frontend origin without a path. The configuration declares `GEMINI_API_KEY` as a required secret so future deployments check for it. Only the binding name belongs in Git.
3. Run `npx wrangler secret put GEMINI_API_KEY` and enter the key at the private prompt, or use [Cloudflare Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/). Choose **Secret**, set **Variable name** to the literal text `GEMINI_API_KEY` and place the key only in **Value**. Run `npm run worker:deploy` to publish the Worker with the SQLite-backed counter. Never put a key in a variable name, Git, frontend variables or a public issue.
4. Set [worker-url.js](worker-url.js) to the deployed HTTPS origin with no trailing slash. If using a different frontend host, update the matching host guard in [app.js](app.js). Run `npm run build` and publish only `dist/` to GitHub Pages. Check the mode banner, decline one request and test a synthetic PDF. The public site never asks visitors for an API key.

### Review workspace

The overview starts with six synthetic examples. Try the Duplicates filter to see why two variants of the Atlas vendor name match. Adding your own files replaces the starter batch. Choose or drop up to 12 files. They run sequentially to avoid competing OCR jobs. The queue lives in this tab. Reloading discards drafts. **Clear queue** leaves saved review history intact.

- Search by vendor, filename or reference. The progress ring counts recorded reviews in this queue. **Ready** means the automated checks found no blocking issue. It still requires confirmation.
- Focus a field or line cell to find the corresponding document line. Highlighting requires a unique source line with coordinates. OCR can merge rows. Labels indicate the source or a validation problem, not a calibrated probability.
- **Enhance scan** retries OCR on a grayscale, higher-contrast copy. Compare with the untouched preview. This can also make a poor scan worse.
- The queue compares each file with earlier entries and local history. [Duplicate rules](desk.js) check matching SHA-256 fingerprints and page numbers, vendor and reference, a single detected GSTIN with the same reference, and vendor spelling variants. Similar OCR references also need matching dates, totals and currency. These checks can miss aliases or incorrectly hold different bills. Escalate matches outside this tool.
- Excel and CSV contain filtered summaries, one row per review. JSON includes individual rows, original values and corrections. Recorded changes retain old and new values, times and an optional reason in browser storage. This audit history is editable browser data and has no authenticated reviewer identity. Avoid sensitive notes.

### How it works

1. [read.js](read.js) renders PDFs using PDF.js and groups text by position. Images and PDFs with fewer than 35 text characters use Tesseract's English LSTM OCR locally. **Run OCR** retries a misleading PDF text layer. The model and worker are served with the site. Local OCR needs no API key.
2. [logic.js](logic.js) uses labelled lines and a description / quantity / unit price / amount pattern. This makes the result inspectable. Click a field for its source line. Compare against the original, especially for OCR. Never treat a missing value as a successful read.
3. Checks compare quantity × unit price, row sum, subtotal + tax, dates and normalized supplier/reference. Arithmetic uses integer cents. A wrong printed total deserves a supplier query even if extraction was perfect.
4. [app.js](app.js) allows corrections and row edits. Changes clear confirmation. Hard failures block recording. OCR and other warnings require human verification. JSON exports retain the original and current values, issues and status. Drafts and holds are not payment instructions.

### Known limits

A layout with multiple fields on one line, wrapped descriptions, hidden PDF text, discounts, handwriting or different languages can defeat the parser. A plausible wrong ID can pass. Source lines are evidence, not proof of completeness. A clerk can edit values incorrectly. There is no calibrated confidence score.

The duplicate key removes punctuation and case outside ASCII letters and numbers. It can merge distinct references and miss aliases, OCR substitutions or reused numbers. History is per origin and browser profile. Clearing storage, changing devices or concurrent saves can defeat the check. There is no identity management, immutable audit log or production security review.

### Comparing OCR with PDF text
Run OCR on a digital PDF to compare recognition with embedded text. If PDF fields pass validation or have fewer issues, they remain in the form. Use View text to inspect both readings. A valid-looking field can still be wrong. For GST layouts with an unreadable rupee symbol, verify inferred currency.
### Other supplier layouts

Try **Marketplace GST bundle** for a synthetic two-page example. The product page is selected first. The service fee has its own invoice number. Use Review page to switch. The parser identifies column labels, seller and invoice markers. It checks printed line tax against CGST and SGST or IGST and keeps the fee separate. Missing quantity can be inferred as one when unit price less discount equals net. Confirm this against the original.

Additional English layouts can use unit price before quantity, named months, dotted Indian dates and common supplier and total labels. Supported currency labels include INR, USD, GBP, EUR, AUD and CAD for decimal-point amounts. Mixed currencies, decimal commas, handwritten text, multi-page tables and unknown layouts may need manual review.

When automatic extraction misses a field, use **Assign from source text**. Select a single value in the text, choose the destination and apply. You can also type corrections directly, add rows or rerun OCR. Source selection cannot recover text missing from both the PDF layer and OCR. Validation and duplicate holds still apply.

### Local retail fallback

Try **Retail receipt · tax included**. The [fallback](adaptive.js) compares short field labels using a nearest-neighbour classifier based on overlapping three-character sequences. It only proposes missing fields when a candidate is sufficiently distinct. It can also identify store headings and interpret quantity, MRP, discount and amount columns. An explicit tax-inclusive label and matching gross row sum are required to compare rows to the inclusive total. GST components must still reconcile. Check highlighted suggestions manually.

This classifier runs in the browser. It has no provider key and sends no document to a model service. It has not been validated against real Myntra, H&M or Zudio receipts. Unknown languages, missing labels, rounding adjustments and difficult photos may need manual entry.

### Optional Gemini reader on this computer

The browser bundle contains no Gemini key. The optional local Node server binds only to 127.0.0.1:4317. It serves the built application and accepts PDF and JPEG requests from its own origin.

On Windows with Node 22.12 or newer, run npm ci and npm run build from a fresh source checkout. Then double-click **Start LedgerLens.cmd**. The prebuilt Windows package already contains dist and skips both npm steps. Press Enter at the hidden prompt for local use without a key, or enter a key to enable Gemini. Keep the terminal open while using the app. The launcher does not write the key to a file. It passes the key through the local process environment. Close the window to stop the server. Alternatively set GEMINI_API_KEY in a trusted server environment and run npm run gemini. GEMINI_MODEL overrides the default gemini-3.1-flash-lite.

The launcher defaults to **Smart mode**. Choose **Gemini AI** to bypass template matching. Approve the file prompt to send the original PDF in one request to Google, including all pages, metadata and hidden text. The app checks the page count before sending. Startup examples do not call Google. Cancel or select **Local only** for page-by-page review. Images and manual page requests use JPEG.

The form opens after the response. Gemini groups continuation pages, extracts the rows and final totals, and returns separate invoices as separate queue entries. Use the document selector to switch invoices. Review page previews the original without replacing the draft. Reset edits restores that draft. The full-PDF mode disables single-page retries to avoid replacing the combined data. Re-upload to run again.

Each page must occur once in an invoice group or the excluded page list. Missing, repeated or invalid page numbers invalidate the response. Verify the groups yourself, especially any excluded pages. The local comparison covers the first page of each group. For multi-page invoices the app never substitutes first-page amounts for missing whole-invoice totals or rows. Limits are 40 pages, 12 MB, 12 invoices per PDF, 200 rows per invoice and one invoice per page at most. Timeouts and incomplete responses can require a smaller file. A failed full-document request falls back to a clearly marked local page.

Only send synthetic or properly redacted documents. Google says not to send sensitive, confidential or personal information to unpaid services. Check provider terms and pricing before use. Do not paste a key into chat, browser scripts, Vite variables or version control.

For manual retries, select only suggestions you verified. Choosing line items replaces the whole grid. The form still checks arithmetic and duplicate history. A source line may refer to the original extraction. Changes are noted in the review history. No model can guarantee accuracy. This local service has no hosted-user authentication or billing controls. Do not expose it on the public internet.

Run node gemini-check.mjs after building to test the local workflow with a simulated provider. No personal API key is needed for this test.


### Teaching a recurring invoice layout

1. Open a complete invoice. Correct the fields and check every line against the source. Tick the confirmation box and select **Teach this layout**. Saving a layout does not record the invoice.
2. LedgerLens learns an ordered pattern of headings and unique field labels such as “Ticket code”. It tests the rules against the reviewed invoice before saving. The layout library stores the supplier, currency, label rules, heading pattern and an ID in this browser. It does not store a sample PDF or copy old amounts. Recorded review history is separate.
3. Leave **Smart mode** selected. LedgerLens reads fresh values and rows locally, checks the supplier, currency, headings and arithmetic, then presents the draft for human review. A successful match makes zero Gemini requests. The same duplicate checks apply. **Saved layouts** lets you inspect or remove templates. Teaching the same supplier, currency and heading pattern again updates the template.
4. On a miss, the Gemini launcher asks before sending anything. Choose **Local only** to avoid automatic cloud prompts. One complete page can be enough to teach a recurring table. A changed layout may require a new review.

This is rule-based template learning. It does not fine-tune Gemini. Line items must be reproducible by the existing local table reader. A template can miss a valid layout or misread a document that balances. Cost savings depend on the match rate and the provider plan.

### Teaching an invoice that spans pages

You can use a Gemini draft or start without a key. For local setup, upload the PDF, select **Group pages locally**, assign each page and select **Read grouped invoices**. For example, give a separate fee page its own invoice number in the grouping menu. Verify the combined form and check the confirmation box. Select **Teach this layout** from the invoice you checked. You can also teach a recorded review while it is still open. Only the current invoice supplies field rules. The saved map covers the PDF, including supporting pages and independent companion invoices. Check each separate invoice before recording.

The local reader extracts fresh text across the PDF and tries OCR for pages with little text. It checks the saved page map and parses grouped rows and summaries. Companion invoices must also parse and balance locally. It keeps related credit holds. If item descriptions alone differ, verify the displayed local wording before accepting it for training. Changes in amounts or quantities cannot be approved through that prompt. Saved layouts live in this browser and origin. Structured text, correct page grouping and a supported table are still needed. Repeated totals, unreadable scans, ambiguous labels and different page types can prevent matching. Limits are 40 pages and 12 groups per PDF.


### Reusing a layout with more or fewer pages

**One page to five.** Review a single-page invoice, tick the confirmation and choose **Teach this layout**. Upload the longer PDF in the same browser. [The document reader](document-layout.js) checks the invoice number on the first page and the total on the last page, removes repeated headings and reads fresh line items. It looks for page numbers, matching headers or repeated invoice references on later pages. Each middle page must provide item evidence. Confirm every row, including identical purchases. If a file contains separate invoices, use **Group pages locally** to check their assignments.

**Multi-page examples.** Teach one invoice with a first page, at least one middle page containing line items, and a final page. Check **Saved layouts** for the flexible length label. When a three-page sample grows to five pages, the reader checks all three middle pages against the learned headings. Each must contribute item evidence. The app verifies printed page numbering when recognized, invoice IDs, row arithmetic and the final totals. Fees and supporting notes keep separate assignments. Only one contiguous invoice group can change length per matching PDF. Changed headings, ambiguous group assignments, unreadable rows or new page types may need manual grouping. Use **Local only** to avoid a Gemini prompt.

## How I checked it works

[Verification log](VERIFICATION.md) lists inputs, observations and failures. Run `npm test` for logic tests. With Chrome installed and the dev server running, run `node verify.mjs http://localhost:5173/` in another terminal, substituting the displayed URL. Run `node batch.mjs http://localhost:5173/` for the queue, exports, highlighting, scan enhancement and corrections. Both scripts use isolated browser profiles. Run `node worker-check.mjs` to exercise three simultaneous requests using Miniflare and a simulated provider.

The browser integration test in `node gemini-check.mjs` uses a simulated Gemini service and requires a fresh build. It tests the local-only and optional Gemini workflows without a real key.

## How I used AI tools

OpenAI Codex implemented the prototype, generated synthetic invoices, wrote and ran the checks, and prepared documentation and a captioned browser walkthrough. The AI transcript belongs with the submission and is kept separate from public source files. Tesseract runs OCR in the browser. The Cloudflare Worker or optional local server can request a draft from Gemini. The browser applies rule-based layout matching, duplicate checks and arithmetic checks. The examples were generated alongside the parser, so success on them cannot establish real supplier accuracy.

## What I'd do next with more time

Start with redacted supplier invoices and the original duplicate. Measure missed and incorrect holds. Connect vendor IDs to pending and paid entries, make duplicate prevention atomic in the payment system and log corrections with reviewer identity. Then use the observed errors to decide whether additional layout models are justified.

## Demo: [3-minute captioned walkthrough](https://sivakrishnahere.github.io/ledgerlens/demo.mp4)

[Download from the repository](demo.mp4). The walkthrough uses timed captures of the running app, including the failure case. No audio.
