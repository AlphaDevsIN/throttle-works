# Razorpay sandbox foundation

The merchant account belongs to Throttle Works, not AlphaDevs. The owner's KYC and bank account setup must be completed privately by the owner.

## Local test configuration (not enabled by default)
Set `TW_RAZORPAY_MODE=test`, `RAZORPAY_TEST_KEY_ID=rzp_test_...`, and `RAZORPAY_TEST_KEY_SECRET` privately in the test environment. Never put secrets in source, browser code or chat. Use a separate webhook secret for signed test webhooks.

The adapter refuses production and live keys. It creates an order with the server's synthetic total, verifies Checkout and raw webhook HMACs, and re-fetches the payment from Razorpay to check captured status, amount, currency and stored provider order ID. Tests use a fake transport, not a merchant account.

## Before enabling sandbox checkout
- Add isolated payment attempt storage, receipt reconciliation, and a unique provider-order mapping. Do not automatically retry an uncertain create-order request.
- Add protected, staging-only checkout routes and signed webhook receiver, with atomic, idempotent database writeback for genuine test captures. A UI success callback alone must not mark an order paid.
- Verify capture, failure/cancellation, late and duplicate events, unknown references, invalid signatures, wrong amounts, and fixture cleanup with the client-owned test account. Do not use real customer data.
- No payment UI, public webhook route, merchant account integration, production payment capture, or live transaction is enabled by this commit.

Reference: https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/

## Local sandbox checkout
On an authorized Windows development laptop, run scripts/start-local-razorpay.ps1 from PowerShell (or invoke it via powershell -NoProfile -File from Command Prompt). It prompts privately for the scoped staging Atlas URI and test-only credentials. Keep the console open while testing http://127.0.0.1:4174/payment-test/. This loopback server uses the staging database only and refuses non-test keys. Do not paste credentials in chat, commit them, or enter real cards or OTPs. Use official Razorpay mock payment methods. Use Check admin writeback to verify confirmed / paid, exactly one captured event and exactly one audit row for success; zero for failure. Hosted Preview remains isolated and needs its own approved MongoDB network access. Do not broaden Atlas access merely for convenience. No live payment route, webhook or production payment activation is authorized by the local test.