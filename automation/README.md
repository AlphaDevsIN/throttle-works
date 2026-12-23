# Throttle Works WhatsApp automation - private step 1

This deliberately inactive workflow verifies catalogue-grounded product enquiry responses before connecting an AI model, WhatsApp account or a live sender. The current response layer uses deterministic rules, not an LLM. It reads only the dedicated local staging catalogue API, returns previews, and never sends messages. Prices, stock, delivery promises and order lookup are not confirmed in this step. Every output has `previewOnly: true` and `sendAllowed: false`.

1. Keep the named local staging admin/shop server running on 127.0.0.1:4173.
2. Open a local n8n workspace and import `throttle-works-step1-product-enquiry.json`. Do not publish or activate it.
3. Edit the `Synthetic test messages` Code node to test fictional product enquiries. Run manually; inspect `Preview grounded replies ONLY` output.
4. Do not use real customer phone numbers, orders, or personal data here. If local catalogue access is unavailable, results must report unavailability or safe unconfirmed policy answers. No cloud workflow can access your laptop's localhost.

Run `node automation/build-step1-workflow.cjs` after editing `product-enquiry.cjs`; `node --test tests/product-enquiry.test.cjs` verifies the generated node and reply boundaries. The n8n workflow contains no credentials, live triggers, webhooks, or sender operations.

Next: product-aware AI interpretation using a chosen approved model and constrained outputs; then authenticated order lookup, permitted transactional messages, opt-out state and human handoff. A client-owned WhatsApp Business API number, approved use cases and production-ready data/configuration are required before any live message. Keep existing WhatsApp workflows unchanged.
## Step 2: Gemini private intent interpretation

Model: `gemini-3.5-flash-lite`. The request contains one fictional message only, uses stateless mode, no tools, bounded output, and an allowed intent enum. The model never writes the reply or chooses prices; the local deterministic catalogue renderer and safety rules do that. The provider's free tier may use submitted content to improve products; no actual customer data may be sent under this test setup. Free tier eligibility varies by project. Never attach billing or run more requests automatically.

To verify one actual model request in the local environment, run `powershell -NoProfile -File .\scripts\test-private-gemini.ps1`; confirm your Google project is unbilled, then paste its key into the private masked prompt. The script sends exactly one fictional intent request and prints only the final validated preview. The key is process-only and removed on exit.

For the inactive n8n workflow `throttle-works-step2-gemini-private.json`, import it manually. In `Gemini Test Intent (credential required)` choose a generic Header Auth credential with Name `x-goog-api-key` and the privately held API key as its value. Do not add it to workflow JSON or a message. Execute manually after confirming the free test project. Keep the local staging admin/shop server on 4173. Nothing is published or sent to WhatsApp.

Official documentation: https://aistudio.google.com/docs/models/gemini-3.5-flash-lite, https://aistudio.google.com/docs/structured-output, https://aistudio.google.com/docs/interactions-overview.
## Step 3: Private secure order status preview

Import `throttle-works-step3-order-status-private.json` only into a private local n8n test environment. It requires the built-in crypto module enabled only for that isolated test runner. The manual fixture workflow uses fresh ephemeral HMAC credentials, exact fictional order and customer IDs, two-minute one-use claims, and a minimal status-only reply. It checks owner, wrong owner, missing and tampered claim, expired claim, replay, different order, and missing order. No real customer data, network access, or sending occurs. A production integration must replace the test-only claim issuer and fixture repository with verified WhatsApp sender/account association, durable replay/rate limiting, approved consent, and a server-owned customer/order lookup. Never expose the test issuer or activate this workflow publicly.
For a read-only Atlas staging smoke against an existing synthetic test order, run powershell -NoProfile -File .\scripts\test-private-order-status.ps1 and enter the staging URI privately. It selects only status fields and customer ID from a synthetic order, verifies owner and rejects wrong, replayed and missing claims. No writes or messages.

## Step 4: Private transaction notification previews

Manual synthetic fixtures in throttle-works-step4-notifications-private.json model confirmed, shipped and delivered updates from stored audit and verified capture records. They require verified customer association and opt-in and reject duplicates, opt-out, mismatched identity, unpaid and stale events. They emit preview text only, with sendAllowed false. No live event listener, sender, actual contact or approved WhatsApp template is connected. Production requires a transactional durable outbox, provider-verified events, consent and approved utility templates, with idempotent dispatch and explicit launch approval.

## Step 5: Private support handover

The inactive manual throttle-works-step5-support-private.json routes fictional verified sender events into isolated support queues. It stores only category, open status, priority and a fictional ticket reference; raw messages, phone numbers and addresses are not written to the queue. Explicit opt-out is prioritized and retained for the duration of the test; an explicit support request does not re-enable follow-ups. Duplicate events and open categories cannot create extra tickets. No real refunds, cancellations, customer messages, or staff alerts are performed. This is a fixture queue; a production integration needs durable authenticated storage, bounded retention, atomic idempotency, a staff inbox and a verified WhatsApp sender adapter.
A staging-only MongoDB adapter is prepared in staging-support-store.cjs: optimistic atomic replacement prevents concurrent duplicate tickets and persists opt-out. Run powershell -NoProfile -File .\scripts\test-private-support.ps1 for a masked URI smoke with one random synthetic inbox that is cleaned up. The n8n workflow remains fixture-only; no live staff inbox or dispatch is configured.
