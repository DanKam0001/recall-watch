# Recall Watch: setup for judges

About 5 minutes. You need a Jira Cloud site where you are a **site admin**. The app reads the Teamwork Graph, so
Atlassian asks for an **organization admin** to approve the install. A developer or trial site you own works.

**[Install Recall Watch](https://developer.atlassian.com/console/install/90a36567-1515-4bbd-b8eb-ae11c252a1a3?signature=AYABeIU%2FAzCGcFrY6igSF6Pypq4AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBkQzHxVPulGxjbUVUyttnKgAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDA7mRZNqriBDOoyGvwIBEIA7henfLazPd0eBHzxAQdm%2B38NCDmrIkYXhzus2HF8YNQybQblgySuPgTKc56kEjRYT0NNF9tpHmsFlWfoAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgF0OTBU52Lk3EKw2O2HhsBAAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMv4jD%2FHdKGTBFyUaSAgEQgDs3tb%2FyaLntzP8Zv74mOcv9zzv7XcmhapG26Hg5PolW1O6SgVmOtWk21MScffAsdKGBm8V8T6UCcQyJ3QAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAXnq95lz1ATV59iGC%2B1A8woAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyzD8r%2FPOFCBRAMOE4CARCAOy8u7632m4%2FPUcdHO%2BEDEmk3cnh9WMQ%2BXXsUO0MzOZhxlKiQ34UHfl9DIjUT1TrklOJw8TqGhXF0WYX9AgAAAAAMAAAQAAAAAAAAAAAAAAAAAMcaksRVFUbDpMwkFY6ueEP%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJ326LfRCX4Z7640K938jUg%2FY9dv9bzkONQ66jRrbQYIs%2BwNSytAe5D2dqkP83ZnaWAzL6YQDyZEERpwLGv%2FVcdXqc%3D&product=jira)** (opens Atlassian's install page)

## 1. Install (1 minute)

1. Open the installation link, pick your site and approve the scopes.
2. In Jira, open **Apps > Recall Watch**.

## 2. Load data and run the first check (2 minutes)

1. Click **Try the sample list**. This loads 20 parts from a made-up procedure-kit maker, "Sample Kit Co". The
   suppliers and part descriptions are real catalogue items, so the matches you see come from real FDA data.
2. Recall Watch starts checking straight away. In about a minute the header says **Up to date**, and **To review**
   lists the recalls that touch those parts (dozens, ranked by confidence).
3. Open **Settings** and pick a Jira project for CAPA tickets. Any project where you can create work items will do.

## 3. See the linked work (1 minute)

The panel that shows work already linked to an affected product needs each product's Jira record. Your site doesn't
have those yet, so the app can make them for you:

1. Open **Parts list** and click **Create demo work items in &lt;your project&gt;**. This makes 21 work items in the
   project you chose in Settings: for each sample product, a product record, a customer order the record blocks, and
   a lot release. All of them have the label `recall-watch-demo`, so you can find them with
   `labels = recall-watch-demo` and delete them afterwards.
2. Open **To review**, then **Review** on a high-confidence match. Under **Work already linked to these products** you
   see the product record and the order and lot hanging off it. The app reads this from the Teamwork Graph, plus
   each record's Jira links, as you. Each row says where it came from ("Teamwork Graph" or "Jira link only"), and
   the panel counts how many rows the graph returned.

## 4. Open a CAPA (30 seconds)

In the same recall, click **Create CAPA in Jira**. The new work item has:

- why the recall was flagged;
- your affected parts;
- the FDA reason and root cause;
- a link to the FDA notice;
- suggested checks.

It is linked to the affected product's record, and the match moves to **CAPA opened**.

## 5. Rovo agent (needs a site with Rovo)

Open Rovo chat and type `@Recall Watch`, then choose **Recall Watch (Jira)**. Try:

- "Which recalls need review?"
- "What's our exposure to Medline?"
- "Explain the highest-confidence recall match. What Jira work is already linked to the affected products?"

The agent can also open a CAPA. It shows a confirmation card first.

## 6. MCP tools (optional)

The app exposes three read-only tools over Atlassian's MCP server: `list-recall-matches`, `get-recall-match` and
`find-supplier-exposure`.

1. Turn them on: Atlassian Administration > Apps > Sites > your site > Connected apps > Recall Watch > Details > Tools
   > **Expose tools to MCP-compatible apps**.
2. Point an MCP client at `https://mcp.atlassian.com/forge/90a36567-1515-4bbd-b8eb-ae11c252a1a3` and sign in.

## What leaves your site

The only outside call goes to `api.fda.gov`, and it sends nothing but a date range. Recall matching happens inside the
app, in Atlassian's Forge platform. There is no developer server and no customer data in any outside request.
Details: [privacy policy](PRIVACY.md).

## If something looks off

| What you see | Why, and what to do |
|---|---|
| "Only Jira admins can change the parts list or settings" | Loading data needs Jira admin. Reviewing and opening CAPAs doesn't. |
| Linked work says "the Teamwork Graph didn't answer just now" | The graph is in Preview. The panel still shows the record's direct Jira links. Reopen the recall to try again. |
| No **Create demo work items** button | It only appears for the sample list before it has Jira keys, and only for admins. |
| A sync seems slow | The first check reads a year of FDA recalls, which takes about a minute. **Check now** runs again (at most every 2 minutes). |
