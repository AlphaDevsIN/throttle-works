# Staging commerce data

The branch uses a scoped `MONGODB_URI` secret and the database `throttleworks_staging`. Do not use production credentials. Never paste connection strings into chat, commit them or expose them in frontend code.

`products`: independent catalogue with inactive/active toggle, stock or made-to-order state, price in whole paise, INR. Current storefront remains its existing demo catalogue until verified values are available.

`customers`: contact data separated from public catalogue; consent is optional and not inferred. 

`orders`: order-time customer/shipping/product snapshots, bounded item array, server-calculated totals and distinct payment/fulfilment status. Checkout must obtain item prices on the server, never trust client totals. No payment webhook, tax/shipping rules, admin authentication or live checkout yet.

Run `npm install` and `npm test` for unit tests. With staging-only URI set in your **private local environment** and current IP on the staging access list, run `npm run staging:smoke`. This explicitly creates missing collections and their strict validators/indexes, inserts three unique synthetic records, verifies exact order readback and rejects a malformed order, then removes only those synthetic IDs. Existing changed validators cause a refusal. No real customer, live notifications or charges. The command does not run automatically on Vercel. 
