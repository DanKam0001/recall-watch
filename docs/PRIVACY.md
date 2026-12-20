# Recall Watch privacy policy

Last updated: 20 December 2026

Recall Watch is a Forge app for Jira. It checks public FDA medical device recalls against a parts list that your
team uploads, and helps you open CAPA work items in Jira.

## What leaves your Atlassian site

Nothing about you or your company. Once a day, and when you press "Check now", the app downloads public recall
records from the U.S. FDA (`https://api.fda.gov/device/recall.json`). The only thing in that request is a date
range, for example "recalls posted between 2025-12-20 and 2026-12-20". Your parts list, suppliers, products, Jira
data and user details are never sent to the FDA or anywhere else.

## What the app stores, and where

Everything is kept in Forge hosted storage, which Atlassian runs. The developer has no servers and no copy of your
data. The app stores:

- the parts list your admin uploads (part descriptions, suppliers, product names and the optional columns);
- the FDA recall records it downloaded and the matches it found;
- the review state of each match (to review, CAPA opened, dismissed, with the reason you typed);
- a short history for each match: what changed, when, and the Atlassian account ID of the person who did it;
- app settings (look-back window, CAPA project).

The app reads Jira work items and the Teamwork Graph as the signed-in user, so it only shows what that person can
already see. It writes Jira data only when someone asks it to open a CAPA: the new work item, its links to the
product records, and an issue property holding the recall evidence.

## How long it is kept

Until you remove it. Uploading a new parts list replaces the old one. When the app is uninstalled, Atlassian
deletes its Forge storage under the Forge platform's data deletion rules.

## Your choices

Your site admin controls who can use the app and can uninstall it at any time. For questions or requests about
your data, use the support contact on the app's installation page.
