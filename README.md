# Recall Watch

Recall Watch is a Jira app for medical device makers who build kits from other companies' parts. When a supplier's
part is recalled, the kit maker usually learns about it weeks later. Recall Watch checks every new FDA device recall
against your parts list and suppliers. It tells you why each recall matched and shows the Jira work already linked to
the affected product. Then it opens a CAPA work item with the evidence filled in.

- **Install:** [installation link](https://developer.atlassian.com/console/install/90a36567-1515-4bbd-b8eb-ae11c252a1a3?signature=AYABeIU%2FAzCGcFrY6igSF6Pypq4AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBkQzHxVPulGxjbUVUyttnKgAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDA7mRZNqriBDOoyGvwIBEIA7henfLazPd0eBHzxAQdm%2B38NCDmrIkYXhzus2HF8YNQybQblgySuPgTKc56kEjRYT0NNF9tpHmsFlWfoAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgF0OTBU52Lk3EKw2O2HhsBAAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMv4jD%2FHdKGTBFyUaSAgEQgDs3tb%2FyaLntzP8Zv74mOcv9zzv7XcmhapG26Hg5PolW1O6SgVmOtWk21MScffAsdKGBm8V8T6UCcQyJ3QAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAXnq95lz1ATV59iGC%2B1A8woAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyzD8r%2FPOFCBRAMOE4CARCAOy8u7632m4%2FPUcdHO%2BEDEmk3cnh9WMQ%2BXXsUO0MzOZhxlKiQ34UHfl9DIjUT1TrklOJw8TqGhXF0WYX9AgAAAAAMAAAQAAAAAAAAAAAAAAAAAMcaksRVFUbDpMwkFY6ueEP%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJ326LfRCX4Z7640K938jUg%2FY9dv9bzkONQ66jRrbQYIs%2BwNSytAe5D2dqkP83ZnaWAzL6YQDyZEERpwLGv%2FVcdXqc%3D&product=jira) (Jira Cloud; the installer needs site admin, and an org admin approves it)
- **Judges:** [setup guide](docs/JUDGE_SETUP.md), about 5 minutes with the built-in sample data
- **Privacy:** [privacy policy](docs/PRIVACY.md). The only outside call is to `api.fda.gov`, and it sends a date range.
- **Support:** [open an issue](../../issues)

## Why

Kit makers such as Medline and Cardinal Health had to recall their own kits in 2025-2026 because a part from a
supplier had been recalled first. In every case below, the supplier's recall was already public on openFDA before the
kit maker's recall was posted.

We replayed seven of these real cascades through the matcher (`eval/run_eval.mjs`). The parts list held only what a
kit maker would have on file: the supplier name and a plain description, with no catalogue numbers.

| Supplier part, then kit maker | Flagged | Days before the kit recall was posted |
|---|---|---|
| CONMED AirSeal access port, then Medline | yes, high | 120 |
| BD Alaris pump infusion set, then Cardinal Health | yes, high | 48 |
| B. Braun IV administration set, then Medline | yes, high | 47 |
| Zimmer Biomet bone cement mixing bowl, then Medline | yes, high | 82 |
| Bard Silastic Foley catheter, then Medline | yes, high | 63 |
| Medline Namic angiographic manifold, then AVID Medical | yes, high | 84 |
| Ferndale Mastisol liquid adhesive, then Medline | yes, high | 28 |

Result: 7 of 7 flagged, a median of 63 days before the kit maker's own recall was posted. A part drew 3.7 other alerts
in two years on average.

## What it does

1. **Parts list.** Upload a CSV (your product, part description, supplier, and optionally the supplier part number and the product's Jira key) or try
   the sample list.
2. **Daily check.** A scheduled trigger reads new openFDA device recalls. The matcher scores each recall against your
   parts by supplier name (with aliases such as "BD" for "Becton Dickinson"), part numbers, descriptions weighted by
   word rarity across 5,840 recalls, and FDA product codes. Each match says why in plain words.
3. **Review.** To review, CAPA opened and Dismissed tabs. Each match shows the FDA reason, root cause and your
   affected parts.
4. **Linked work.** The app reads the Teamwork Graph as the signed-in user. It shows the work items already linked
   to the affected product's Jira record: open orders, lot releases, earlier CAPAs.
5. **CAPA.** One click creates a Jira work item with the evidence and links it to the product records.

## Built on Atlassian

| Piece | Forge module or API |
|---|---|
| App page | UI Kit `jira:globalPage` |
| Daily recall check | `scheduledTrigger` plus a queue consumer, results in Forge KVS |
| Rovo agent | `rovo:agent` with four actions: list matches, explain a match, supplier exposure, create CAPA (asks first) |
| MCP server | `rovo:mcp` exposes three read-only tools to any MCP client through Atlassian's MCP server |
| Linked work | Teamwork Graph `jiraWorkItemHierarchy`, read as the user, plus Jira issue links |
| CAPA | Jira REST: create work item, issue links |

All processing runs on Forge. There is no developer server.

## Layout

```
app/                 Forge app (deploy from here)
  manifest.yml       modules, scopes, egress
  src/engine/        matcher, CSV parser, word weights: pure JavaScript with no Forge imports
  src/backend/       openFDA sync, Jira, Teamwork Graph, storage, Rovo actions
  src/frontend/      UI Kit page
  test/              node --test unit tests
eval/                replay of real recall cascades (fetch_data.mjs downloads the openFDA data)
demo/                a sample parts list with Jira keys
docs/                judge setup and privacy policy
```

## Develop

```
cd app
npm install
node --test test/*.test.mjs
forge register      # once, to get your own app id
forge deploy && forge install
```

Accuracy test: `node eval/fetch_data.mjs 2025 2026`, then `node eval/run_eval.mjs`.

## Licence

MIT. See [LICENSE](LICENSE). Recall data is public openFDA data. Do not rely on openFDA to make medical care
decisions. Recall Watch flags recalls for your quality team to review; it does not replace that review.
