# Scanner benchmarking

Run `npm install`, `npx playwright install chromium`, then `npm run benchmark:scan`.
For a report file: `npm run benchmark:scan -- --out benchmark-results/synthetic.json`.
The default suite uses a legacy drawn PNG and generated synthetic scoreboard images with independent reference scoring. It uploads each image through the real file picker, uses the real preprocessing, offline glyph engine, parser and review UI. It verifies that row selection is required and unverified drafts cannot be saved. The blank image must not yield a complete game. Accuracy is measured, not yet a release gate. No app source, cached assets or account state are changed.

## Real photos (local only)

Create a directory `benchmark-local/` (ignored by Git). Copy the example manifest and replace the example with your own consented, de-identified photo(s). Set image paths relative to the manifest. Use a tightly selected row or supply a normalized crop rectangle (x,y,w,h, each fraction of original image). Label each of ten frames from the actual screen: X strike, / spare, - miss, F foul, digits for pin counts. For an unusable or deliberately ambiguous image set unreadable=true; marks can be null. A known final total is optional and checked against independent scoring. Never commit names, images or local reports; redact names and identifying details before sharing. Run:
```
npm run benchmark:scan -- --manifest benchmark-local/manifest.json --out benchmark-local/results.json
```
Only local server requests are allowed. Tesseract and service workers are intentionally disabled; this benchmark is for the offline glyph path, not online OCR or device performance. Actual images are not transmitted. Synthetic timings are desktop Chromium wall time including scan initiation and UI completion, not iPhone latency. Accuracy denominators include all readable fixtures including rejected/partial cases; green precision is null if no green frames. Rejected-readable means no complete legal draft (including partial results). Unreadable complete results are reported separately. Frame corrections are estimated as incorrect or missing frames, not measured user taps. Keep a separate holdout dataset for later tuning. No real-world accuracy claim until real photos are collected.
