# Vendor Exit Cursor companion

Vendor Exit's signed-in agent page can review and apply a Cursor Pro Plus billing change through the official Stripe portal on desktop Chrome.

1. Extract the ZIP. Open Chrome's extensions page, turn on Developer mode and choose **Load unpacked**. Select the extracted folder containing manifest.json.
2. Sign in at https://ve.freebuff.site/agent, allow Cursor in your vendor allowlist, then open Cursor Billing. Sign in directly to Cursor in the opened tab.
3. Open **Manage in Stripe**, select the Cursor Pro Plus plan, then **Cancel plan** to open Stripe's review. Return to Vendor Exit and choose **Review options**. The review displays what the companion actually read from Stripe.
4. Choose the exact billing action you want. Use **Check billing result** after returning to the original plan details in Stripe. If Stripe shows a redemption receipt, choose **Done** and reopen the plan details first.
5. You can remove the companion from Chrome when you finish.

The companion checks your Vendor Exit account and allowlist before a billing change. It uses the linked Stripe account and billing tab. The account email and review stay inside the Chrome profile. The companion doesn't ask for passwords or read authentication pages, cookies, or card numbers. If the billing page changes or the outcome cannot be confirmed, the companion stops without automatically resubmitting.

The download is an unpacked Chrome extension. If you installed a pilot copy, replace it with this download and reload your agent page. Chrome on Android and Safari on iPhone can open official Cursor Billing for a manual handoff.
