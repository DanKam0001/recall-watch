# Recall Watch privacy policy

Last updated: 21 December 2026

Recall Watch is a Forge app for Jira. It checks public FDA medical device and drug recalls against a parts list that
your team uploads, helps you open CAPA work items in Jira, and can hold a kit lot release in a Jira workflow when one of
its component lots has been recalled.

## What leaves your Atlassian site

Nothing about you or your company. Once a day, and when you press "Check now", the app downloads public recall
records from the U.S. FDA (`https://api.fda.gov/device/recall.json` and `https://api.fda.gov/drug/enforcement.json`).
The only thing in that request is a date range, for example "recalls posted between 2025-12-20 and 2026-12-20". To
read the list of recalled lots for one recall, the app asks the same FDA service for that recall by its public FDA
number. Your parts list, suppliers, products, lot numbers, Jira data and user details are never sent to the FDA or
anywhere else: lot numbers are compared inside the app.

## What the app stores, and where

Everything is kept in Forge hosted storage, which Atlassian runs. The developer has no servers and no copy of your
data. The app stores:

- the parts list your admin uploads (part descriptions, suppliers, product names and the optional columns);
- the FDA recall records it downloaded and the matches it found;
- the review state of each match (to review, CAPA opened, dismissed, with the reason you typed);
- for each kit lot release the gate has checked: its decision, any sign-off (who signed, when, the reason they wrote
  and which recalls it covered) and a short history of lot changes;
- a short history for each match: what changed, when, and the Atlassian account ID of the person who did it;
- app settings (look-back window, CAPA project, who may sign off a held lot).

The app reads Jira work items and the Teamwork Graph as the signed-in user, so it only shows what that person can
already see. It writes Jira data only when someone asks it to: opening a CAPA (the new work item, its links to the product records,
and an issue property holding the recall evidence), recording a different component lot on a lot release (the work
item's description), or signing off a held lot (a comment on the work item). The workflow rule itself only reads.

## How long it is kept

Until you remove it. Uploading a new parts list replaces the old one. When the app is uninstalled, Atlassian
deletes its Forge storage under the Forge platform's data deletion rules.

## Your choices

Your site admin controls who can use the app and can uninstall it at any time. For questions or requests about
your data, use the support contact on the app's installation page.
