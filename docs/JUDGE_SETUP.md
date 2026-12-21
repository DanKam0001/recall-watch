# Recall Watch: setup for judges

About 10 minutes. You need a Jira Cloud site where you are a **site admin**. The app reads the Teamwork Graph, so
Atlassian asks for an **organization admin** to approve the install. A developer or trial site you own works.

**[Install Recall Watch](https://developer.atlassian.com/console/install/90a36567-1515-4bbd-b8eb-ae11c252a1a3?signature=AYABeIU%2FAzCGcFrY6igSF6Pypq4AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBkQzHxVPulGxjbUVUyttnKgAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDA7mRZNqriBDOoyGvwIBEIA7henfLazPd0eBHzxAQdm%2B38NCDmrIkYXhzus2HF8YNQybQblgySuPgTKc56kEjRYT0NNF9tpHmsFlWfoAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgF0OTBU52Lk3EKw2O2HhsBAAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMv4jD%2FHdKGTBFyUaSAgEQgDs3tb%2FyaLntzP8Zv74mOcv9zzv7XcmhapG26Hg5PolW1O6SgVmOtWk21MScffAsdKGBm8V8T6UCcQyJ3QAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAXnq95lz1ATV59iGC%2B1A8woAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyzD8r%2FPOFCBRAMOE4CARCAOy8u7632m4%2FPUcdHO%2BEDEmk3cnh9WMQ%2BXXsUO0MzOZhxlKiQ34UHfl9DIjUT1TrklOJw8TqGhXF0WYX9AgAAAAAMAAAQAAAAAAAAAAAAAAAAAMcaksRVFUbDpMwkFY6ueEP%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJ326LfRCX4Z7640K938jUg%2FY9dv9bzkONQ66jRrbQYIs%2BwNSytAe5D2dqkP83ZnaWAzL6YQDyZEERpwLGv%2FVcdXqc%3D&product=jira)** (opens Atlassian's install page)

## 1. Install (1 minute)

1. Open the installation link, pick your site and approve the scopes.
2. In Jira, open **Apps > Recall Watch**.

## 2. Load data and run the first check (2 minutes)

1. Click **Try the sample list**. This loads 22 parts from a made-up procedure-kit maker, "Sample Kit Co". The
   suppliers and part descriptions are real catalogue items, so the matches you see come from real FDA device and
   drug recalls.
2. Recall Watch starts checking straight away. In about a minute the header says **Up to date**, and **To review**
   lists the recalls that touch those parts (dozens, ranked by confidence).
3. Open **Settings** and pick a Jira project for CAPA tickets and demo work items. Any project where you can create
   work items will do. To try the release gate in step 6, pick a **company-managed** project: that is the kind of
   workflow we tested the rule on.

## 3. See the linked work (1 minute)

The panel that shows work already linked to an affected product needs each product's Jira record. Your site doesn't
have those yet, so the app can make them for you:

1. Open **Parts list** and click **Create demo work items in &lt;your project&gt;**. This makes 22 work items in the
   project you chose in Settings. For each of the 7 sample products there is a product record, a customer order the
   record blocks, and a lot release whose description lists the lot of each component. One more Foley catheter tray
   lot (FCT-2604) is marked as already shipped. All of them have the label `recall-watch-demo`, so you can find them
   with `labels = recall-watch-demo` and delete them afterwards.
2. Open **To review**, then **Review** on a high-confidence match. Under **Work already linked to these products** you
   see the product record and the order and lot hanging off it. The app reads this from the Teamwork Graph, plus
   each record's Jira links, as you. Each row says where it came from ("Teamwork Graph" or "Jira link only"), and
   the panel counts how many rows the graph returned.
3. In the same window, type a lot number under **Got a lot number? Check it against this recall** to see whether FDA
   lists it.

## 4. Open a CAPA (30 seconds)

In the same recall, click **Create CAPA in Jira**. The new work item has:

- why the recall was flagged;
- your affected parts;
- the FDA reason and root cause;
- a link to the FDA notice;
- suggested checks.

It is linked to the affected product's record, and the match moves to **CAPA opened**.

## 5. See every lot's state (30 seconds)

Open the **Release gate** tab. It sorts every lot release into **On hold**, **Already released, now recalled** and
**Clear to release**. The Foley catheter tray lot is on hold: its catheter lot NGKV0617 is on FDA's list for recall
98716, posted by C.R. Bard Inc. Your parts list calls that supplier BD, and Recall Watch knows Bard is part of BD. The
lot that already shipped, FCT-2604, shows under **Already released, now recalled**. Lots that use a recalled part but
have no lot number recorded wait for a person.

## 6. Stop a release in Jira's workflow (3 minutes)

1. Go to **Jira settings > Work items > Workflows**, find your project's workflow and click **Edit**.
2. Click **Add rule**, choose **Recall Watch release gate** under **Marketplace rules**, click **Select**, pick the
   transition that releases a lot (in a default workflow, the one into **Done**), click **Add**, then
   **Update workflow**.
3. Open the Foley catheter tray lot release that hasn't shipped and move it to Done. Jira refuses: "Recall Watch
   stopped this release. Lot NGKV0617 of SKC-4001 is on FDA's recalled list (recall 98716, C.R. Bard Inc)…". The same
   rule applies when the transition comes through Jira's REST API.
4. Expand the **Recall Watch** panel on that work item (it opens collapsed). Click **Use a different lot**, type a lot
   that isn't on the list, for example `NGKV0999`, and click **Save and re-check**. Nobody can sign off a listed lot:
   changing the lot is the only way through. If nothing else on it is held, move it to Done again and it goes
   through.
5. Open the Total knee pack lot release. Its bone cement mixing bowl (SKC-2001) has no lot recorded and Zimmer Biomet
   has a high-confidence recall, so the panel says **NEEDS SIGN-OFF**. Write a reason of at least 10 characters and
   click **Sign and clear**. The sign-off is saved with your name and covers exactly those recalls and lots; if a new
   recall arrives, it lapses and the lot is held again.

## 7. Rovo agent (needs a site with Rovo)

Open Rovo chat (**Ask Rovo**), click the agent name at the top of the chat, choose **Browse agents**, search for
"Recall Watch" and open it. Try:

- "Can &lt;key of the Foley catheter tray lot release&gt; be released?"
- "Which recalls need review?"
- "What's our exposure to Medline?"

The agent can also open a CAPA. It shows a confirmation card first. If you pick Recall Watch from a work item's
**Agents** button and the answer doesn't mention Recall Watch's data, you are still talking to Rovo's general agent:
use **Browse agents** as above.

## 8. MCP tools (optional)

The app exposes three read-only tools over Atlassian's MCP server: `list-recall-matches`, `get-recall-match` and
`find-supplier-exposure`.

1. Turn them on: Atlassian Administration > Apps > Sites > your site > Connected apps > Recall Watch > Details > Tools
   > **Expose tools to MCP-compatible apps**.
2. Point an MCP client at `https://mcp.atlassian.com/forge/90a36567-1515-4bbd-b8eb-ae11c252a1a3` and sign in.

## What leaves your site

The only outside calls go to `api.fda.gov`. They send a date range, or the FDA number of a recall the app already
downloaded (to read its list of recalled lots). Recall matching and lot checks happen inside the app, in Atlassian's
Forge platform. Your parts, suppliers and lot numbers are never sent anywhere. There is no developer server.
Details: [privacy policy](PRIVACY.md).

## If something looks off

| What you see | Why, and what to do |
|---|---|
| "Only Jira admins can change the parts list or settings" | Loading data needs Jira admin. Reviewing, recording lots and opening CAPAs don't. |
| Linked work says "the Teamwork Graph didn't answer just now" | The graph is in Preview. The panel still shows the record's direct Jira links. Reopen the recall to try again. |
| No **Create demo work items** button | It only appears for the sample list before it has Jira keys, and only for admins. |
| A sync seems slow | The first check reads a year of FDA device and drug recalls, which takes about a minute. **Check now** runs again (at most every 2 minutes). |
| Jira says "Recall Watch can't check this release because…" | The gate fails closed. It needs a parts list and an FDA check from the last 3 days. Press **Check now** on the app page, then try again. |
| The **Release gate** tab says "Not enforced yet" | The rule hasn't run on a transition yet. Add it to the workflow (step 6) and move a lot. |
