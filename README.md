# Mobile Groomer Match

Stockton-area mobile pet grooming referrals. This repository has a Vercel storefront and a separate worker source snapshot. It does **not** create a second customer database.

## Vercel public site

- `/` checks public city coverage, then opens the existing service request. Five city routes preselect the service city. Other locations are selected on the request form.
- `/join` explains partner terms. Availability, applications and approval are handled by the connected site. Portal, help and privacy links open the same service.
- `GET /api/coverage` reads only the existing public coverage endpoint. It returns listed service cities, never customer details, access credentials or individual partner data. If unavailable, the form still works without claiming openings.
- No production credentials or database are needed. The two public entry points hand off to the **live** site. Do not submit test data through them. New Vercel pages are excluded from indexing pending a cutover decision. No DNS changes, automatic messages, charges or payment collection are configured here.

Use Node 24. No third-party runtime dependencies. Run `npm test`, `npm run build` and `npm run dev` (127.0.0.1:4174). Local public preview simulates offline coverage; the Vercel function reads the public aggregate. Vercel: root directory, Other framework, npm run build, output public. The build reads the public URL, rate schedule and service areas from the existing worker. Do not edit generated files.

## Private application source

The worker directory contains the matching, applications, partner portal, reporting and billing logic. The worker is **not** the Vercel API. Its D1 database binding and host-authenticated identity headers are specific to its original hosting platform. Never trust client-supplied identity headers in a port. No database contents, real prospect list, credentials or configured owner email are included. The local owner identity uses an invalid test address. Never deploy the local worker simulator, which injects that identity. Tests use synthetic records with in-memory SQLite.

The worker snapshot includes a monthly profit view and migration 0007. It has not been applied to the hosted site by deploying the Vercel pages. Its default monthly expense budget is $150. Cash profit uses recorded receipts less acquisition costs and confirmed other costs. A blank expense amount is not zero. A $1,000 pre-tax target requires $1,150 collected at budget. Pricing remains $15 per eligible referral for the first ten approved businesses and $20 for later businesses, after three introductory credits. See the application and written agreement for exclusions, timing and dispute rules.

## Preview checklist

1. Confirm the preview lists the intended Git commit. Check home, partner information, mobile sizing, application and request destinations (stop before submitting).
2. Verify limited coverage, offline fallback, missing URLs and no private assets in public. Keep the existing site and matching connection running.
3. Before moving any operational routes, plan authenticated owner/partner sessions, durable storage and backup, schema and data reconciliation, private links, and a matching automation cutover. Do not split live leads between two databases. No migration is triggered by this build.
