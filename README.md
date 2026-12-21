# Recall Watch

Recall Watch is a Jira app for companies that assemble medical kits from other companies' parts: procedure packs, IV
start kits, catheter trays. When a supplier's part is recalled, every kit lot built with it is at risk. Recall Watch
checks each new FDA device and drug recall against your parts list and suppliers, tells you why a recall matched, and
follows it through the Teamwork Graph to your kits, their lot releases and the open orders waiting on them. When someone tries to release a kit lot in Jira that
contains a recalled component lot, the release is stopped.

- **Install:** [installation link](https://developer.atlassian.com/console/install/90a36567-1515-4bbd-b8eb-ae11c252a1a3?signature=AYABeIU%2FAzCGcFrY6igSF6Pypq4AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBkQzHxVPulGxjbUVUyttnKgAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDA7mRZNqriBDOoyGvwIBEIA7henfLazPd0eBHzxAQdm%2B38NCDmrIkYXhzus2HF8YNQybQblgySuPgTKc56kEjRYT0NNF9tpHmsFlWfoAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgF0OTBU52Lk3EKw2O2HhsBAAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMv4jD%2FHdKGTBFyUaSAgEQgDs3tb%2FyaLntzP8Zv74mOcv9zzv7XcmhapG26Hg5PolW1O6SgVmOtWk21MScffAsdKGBm8V8T6UCcQyJ3QAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAXnq95lz1ATV59iGC%2B1A8woAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyzD8r%2FPOFCBRAMOE4CARCAOy8u7632m4%2FPUcdHO%2BEDEmk3cnh9WMQ%2BXXsUO0MzOZhxlKiQ34UHfl9DIjUT1TrklOJw8TqGhXF0WYX9AgAAAAAMAAAQAAAAAAAAAAAAAAAAAMcaksRVFUbDpMwkFY6ueEP%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJ326LfRCX4Z7640K938jUg%2FY9dv9bzkONQ66jRrbQYIs%2BwNSytAe5D2dqkP83ZnaWAzL6YQDyZEERpwLGv%2FVcdXqc%3D&product=jira) (Jira Cloud; the installer needs site admin, and an org admin approves it)
- **Judges:** [setup guide](docs/JUDGE_SETUP.md), about 10 minutes with the built-in sample data
- **Privacy:** [privacy policy](docs/PRIVACY.md). The only outside call is to `api.fda.gov`, and it sends a date range.
- **Support:** [open an issue](../../issues)

## Why

In 2025 and 2026, FDA posted 80 kit recalls that were caused by a recall from the kit maker's own supplier. Medline,
Cardinal Health, AVID Medical and others recalled their kits because a catheter, a syringe or an antiseptic applicator
inside had been recalled first. About 1 in 4 of these chains started with a drug recall (antiseptic applicators,
lidocaine, saline), so the app reads FDA's drug recalls as well as device recalls.

We replayed every openFDA recall from those two years, 7,414 in all (5,840 device, 1,574 drug), against a parts list for
each of the 80 chains. Each list held only what a kit maker has on file: the supplier's name and a plain description of
the part, with no catalogue numbers. The cases are in [eval/cascades.json](eval/cascades.json) and the replay is
[eval/cascade_eval.mjs](eval/cascade_eval.mjs).

| What we measured | Result |
|---|---|
| Chains where the supplier's recall is in openFDA's data | 67 of 80 |
| **Flagged by Recall Watch** | **60 of 67 (90%)**: 48 of 51 device, 12 of 16 drug; 56 of them as high confidence |
| Flagged among the 60 chains we never looked at while building the matcher | 53 of 60 |
| Flagged without the company-family table (for example C.R. Bard and CareFusion under BD) | 54 of 67 |
| A plain search for the supplier's name | 49 of 67, with 19 alerts per part in two years. Recall Watch: 3.8 |
| Time from FDA posting the supplier's recall to FDA posting the kit recall | median 39 days |

In 56 of the 60 flagged chains, FDA posted the supplier's recall before it posted the kit recall, a median of 39 days
earlier. Kit makers often start their recall before FDA posts it, though. Measured against the day the kit maker
started its recall, the supplier's recall was public first in 23 of the 60 flagged chains, with a median of 18 days' warning in those
(range 1 to 117). Across all 60 the median is 6 days after the start. So Recall Watch doesn't promise to be first. It makes sure the link between the two recalls isn't
missed, and that no lot with a recalled component is released while the team works it out.

The 7 misses, left as they are rather than tuned away: four Huons lidocaine chains, where FDA lists the importer
(Spectra Medical Devices) as the recalling company instead of Huons; Ethicon sutures; a Stryker reprocessed device
component; and a Barco network adapter.

## What it does

1. **Parts list.** Upload a CSV (your product, part description, supplier, and optionally the supplier part number,
   the product's Jira key and a `supplier_aliases` column with your own names for the supplier, separated by `;`) or
   try the sample list.
2. **Daily check.** A scheduled trigger reads new openFDA device recalls and drug enforcement reports. The matcher
   scores each recall against your parts by supplier name (with aliases such as "BD" for "Becton Dickinson", and
   company families such as C.R. Bard and CareFusion under BD), part numbers, descriptions weighted by word rarity
   across 5,840 recalls, and FDA product codes. Each match says why in plain words.
3. **Review.** To review, CAPA opened and Dismissed tabs. Each match shows the FDA reason, the root cause, your affected
   parts, and a lot check: type a lot number and see whether it is on FDA's list.
4. **How far it reaches.** The app reads the Teamwork Graph as the signed-in user and follows the recall through your
   own records: your parts, the kits they go into, those kits' lot releases (each run through the release gate's own
   check) and the open orders waiting on them. Below that it lists the work items already linked to each affected
   product's Jira record (orders, lot releases, earlier CAPAs), each labelled with where it came from.
5. **CAPA.** One click creates a Jira work item with the evidence and links it to the product records.
6. **Release gate.** Add the "Recall Watch release gate" rule to the workflow transition that releases a kit lot. The
   rule reads the component lots written in the work item and the products it is linked to, then:
   - **Stops** the release if a component lot is on FDA's recalled list or inside a listed range. Nobody can sign this
     off. Recording a different lot is the only way through.
   - **Asks a person** when a high-confidence recall can't be ruled out by lot number: FDA says all lots, FDA's lot
     list can't be read safely, or no lot is recorded. The person signs off with a written reason. The sign-off covers
     that exact set of recalls and lots, and lapses if any of them changes.
   - **Passes** when the lots aren't on FDA's list, and shows that evidence on the work item.
   - **Fails closed.** No parts list, an FDA check more than 3 days old, a parts list changed since the last check, or
     any error stops the release instead of letting it through.

   The rule is part of Jira's workflow, so it also stops a release made through Jira's REST API. A panel on each work
   item shows the decision (On hold, Needs sign-off, Clear), and that is where people record lots and sign off. The
   app page lists every lot by its state, including lots already released that a newer recall now touches.
7. **Rovo agent.** Ask "Can KIT-6 be released?" and the agent gives the same decision as the gate, with the recalls
   behind it and the next step. It can also list matches, explain one, sum up a supplier's exposure, and open a CAPA
   (it asks first).

## Built on Atlassian

| Piece | Forge module or API |
|---|---|
| App page | UI Kit `jira:globalPage` |
| Daily recall check | `scheduledTrigger` plus a queue consumer, results in Forge KVS |
| Release gate | `jira:workflowValidator` on the release transition |
| Lot panel | UI Kit `jira:issueContext` with a status badge; lots and sign-offs are saved as the signed-in user |
| Rovo agent | `rovo:agent` with five actions: check a lot before release, list matches, explain a match, supplier exposure, create CAPA (asks first) |
| MCP server | `rovo:mcp` exposes three read-only tools to any MCP client through Atlassian's MCP server |
| Reach and linked work | Teamwork Graph `jiraWorkItemHierarchy`, read as the user, plus Jira issue links; lots found are judged by the gate's code |
| CAPA | Jira REST: create work item, issue links |

All processing runs on Forge. There is no developer server.

## Layout

```
app/                 Forge app (deploy from here)
  manifest.yml       modules, scopes, egress
  src/engine/        matcher, lot lists, release-gate rules, CSV parser: pure JavaScript with no Forge imports
  src/backend/       openFDA sync, release gate, Jira, Teamwork Graph, storage, Rovo actions
  src/frontend/      UI Kit app page and work item panel
  test/              node --test unit tests (66)
eval/                replay of 80 real recall chains (fetch_data.mjs downloads the openFDA device and drug data)
demo/                a sample parts list with Jira keys
docs/                judge setup and privacy policy
```

## Develop

```
cd app
npm install
npm test
forge register      # once, to get your own app id
forge deploy && forge install
```

Accuracy test, from the repository root: `node eval/fetch_data.mjs 2025 2026`, then `node eval/cascade_eval.mjs`.

## Licence

MIT. See [LICENSE](LICENSE). Recall data is public openFDA data. Do not rely on openFDA to make medical care
decisions. Recall Watch flags recalls and holds lot releases for your quality team to review; it does not replace
that review.
