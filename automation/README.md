# Throttle Works WhatsApp automation - private step 1

This deliberately inactive workflow verifies catalogue-grounded product enquiry responses before connecting an AI model, WhatsApp account or a live sender. The current response layer uses deterministic rules, not an LLM. It reads only the dedicated local staging catalogue API, returns previews, and never sends messages. Prices, stock, delivery promises and order lookup are not confirmed in this step. Every output has `previewOnly: true` and `sendAllowed: false`.

1. Keep the named local staging admin/shop server running on 127.0.0.1:4173.
2. Open a local n8n workspace and import `throttle-works-step1-product-enquiry.json`. Do not publish or activate it.
3. Edit the `Synthetic test messages` Code node to test fictional product enquiries. Run manually; inspect `Preview grounded replies ONLY` output.
4. Do not use real customer phone numbers, orders, or personal data here. If local catalogue access is unavailable, results must report unavailability or safe unconfirmed policy answers. No cloud workflow can access your laptop's localhost.

Run `node automation/build-step1-workflow.cjs` after editing `product-enquiry.cjs`; `node --test tests/product-enquiry.test.cjs` verifies the generated node and reply boundaries. The n8n workflow contains no credentials, live triggers, webhooks, or sender operations.

Next: product-aware AI interpretation using a chosen approved model and constrained outputs; then authenticated order lookup, permitted transactional messages, opt-out state and human handoff. A client-owned WhatsApp Business API number, approved use cases and production-ready data/configuration are required before any live message. Keep existing WhatsApp workflows unchanged.