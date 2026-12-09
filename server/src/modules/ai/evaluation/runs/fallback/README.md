# Day 7 recorded fallback for the two AI buttons (M4)

`recorded-demo-fallback.json` is a **recording** of one real live run on the synthetic NFST Applicant B case (declares 78, marksheet reads 72). It was produced by `../recordFallback.js` against a running server with live Groq. It is **not live output**. It exists so the demo can continue, and be described honestly, if live AI fails on stage.

| | |
|---|---|
| Provider / model | `groq` / `openai/gpt-oss-120b` |
| Prompt versions | applicant `check-v2`, officer `review-v2` |
| OCR | Tesseract.js 5.1.1 read 72, confidence 96.4, flag `VALUE_MISMATCH` |
| Contents | the exact reports the API returned: `reports.applicant.report` and `reports.officer.report` (`AiReportData` shape), plus latency and the number of attempts |
| Data | synthetic only; no credentials, tokens or e-mail addresses (a test checks this) |

## How to use it in the demo

1. Try live first. Both buttons are the real feature, and a recording does not prove live AI works.
2. If a button fails (rate limit, timeout, network), say so out loud, show that manual review still works, then show this recording and call it the **recorded fallback**.
3. The file carries `label`, `notice` and `live: false`. A panel that renders it must show that label. Do not hide it and do not call it live.
4. The reports inside were generated for the case as it was then. Treat the recording as an example of the output, not as the current state of any case.

## Live-AI limits to plan around (free Groq tier)

- The limit is about **8,000 tokens per minute**. One officer analysis uses about **7,700 tokens** (three model calls), so it can use nearly the whole minute. Leave **at least a minute** between the two AI buttons, and do not click **Analyse application** twice in a row.
- A failed attempt still spends tokens, so a quick retry usually fails again with `429 AI_RATE_LIMITED`. After a failure, wait a full minute and try once.
- During recording, the officer call returned `AI_UNAVAILABLE` twice, and once `AI_INVALID_OUTPUT` earlier, before succeeding. The cause of `AI_UNAVAILABLE` is not proven. No failing Groq response was logged, which points to a failure on our side of the connection (a network error is turned into `AI_UNAVAILABLE`). Keep the fallback ready.

## Re-recording

```bash
# Server running with AI_ENABLED=true and a freshly seeded DRAFT case for the applicant.
cd server
BASE_URL=http://localhost:5000/api/v1 \
RECORD_APPLICANT_EMAIL=applicant.b@example.test RECORD_APPLICANT_PASSWORD=... \
RECORD_OFFICER_EMAIL=officer.demo@example.test RECORD_OFFICER_PASSWORD=... \
node src/modules/ai/evaluation/runs/recordFallback.js --write
```

Credentials come from the environment only and are never written. Without `--write` the script saves nothing. The run takes several minutes because it waits a full token window between calls. The test `ai/tests/fallback.recorded.test.js` checks the label, the schema, that every cited evidence ID resolves, and that the file holds no secrets.
