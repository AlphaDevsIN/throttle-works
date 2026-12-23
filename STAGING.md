# Staging commerce data

The branch uses a scoped `MONGODB_URI` secret and the database `throttleworks_staging`. Do not use production credentials. Never paste connection strings into chat, commit them or expose them in frontend code.

`products`: independent catalogue with inactive/active toggle, stock or made-to-order state, price in whole paise, INR. Current storefront remains its existing demo catalogue until verified values are available.

`customers`: contact data separated from public catalogue; consent is optional and not inferred. 

`orders`: order-time customer/shipping/product snapshots, bounded item array, server-calculated totals and distinct payment/fulfilment status. Checkout must obtain item prices on the server, never trust client totals. No payment webhook, tax/shipping rules, admin authentication or live checkout yet.

Run `npm install` and `npm test` for unit tests. With staging-only URI set in your **private local environment** and current IP on the staging access list, run `npm run staging:smoke`. This explicitly creates missing collections and their strict validators/indexes, inserts three unique synthetic records, verifies exact order readback and rejects a malformed order, then removes only those synthetic IDs. Existing changed validators cause a refusal. No real customer, live notifications or charges. The command does not run automatically on Vercel. 

## Inventory holds and named admin sign-in

Local sandbox checkout reserves configured stocked items in the order transaction. Physical `stockQuantity` is unchanged until verified capture; `reservedQuantity` is deducted from availability. The verified capture consumes the hold exactly once; cancellation releases only orders without an uncertain external gateway attempt. Razorpay failed/dismissed/ambiguous attempts retain a hold for reconciliation because later capture remains possible. Stock reservation and consumption are not enabled for production. Never delete an order with an outstanding hold without reconciling it first. Unconfirmed demo fixtures and made-to-order items are not physically reserved.

Run the private setup on Windows from this checkout: `powershell -NoProfile -File .\scripts\start-local-admin.ps1`. Add `-Verify` to run all three synthetic staging smoke tests before prompting for the named accounts. Enter only the staging Atlas URI and choose private staging-only owner credentials (optional separate staff credentials). Input password is masked; transient process-only salted scrypt hashes are loaded into the local server, not committed or written to files. Open `http://127.0.0.1:4173/admin/`. Owner may manage product/inventory and order status; staff can read and perform permitted fulfilment actions. Both roles are restricted to the local staging test environment; actual production identities and hosted admin authentication are not provisioned. Stop old local 4173 server before starting and close the prompt to clear the temporary configuration. No real credentials in messages or screenshots.