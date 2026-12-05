# OCR fixtures (synthetic only)

Every image shows "SYNTHETIC TEST DOCUMENT - NOT VALID FOR ANY PURPOSE". No real person or institution appears.

| File | Contents |
|---|---|
| `marksheet-a-clean.png` | Applicant A, 370/500 = 74.00% |
| `marksheet-b-mismatch.png` | Applicant B, 360/500 = 72.00% (Applicant B declares 78) |
| `marksheet-u-unreadable.png` | Same layout, blurred, low contrast and downscaled, for the "unreadable OCR" case |
| `marksheet-template.html` | Source layout. The PNGs were rendered from it with headless Chromium (Playwright) at 1100 px wide |
| `spike-results.json` | Measured output of `node scripts/ocr-spike.js --write` |
| `extraction-example.json` | The Applicant B run as a `GET /documents/:id/extraction` response example |

If you edit the template, re-render the PNGs, run `node scripts/ocr-spike.js --write`, then regenerate the AI snapshot fixtures.
