# Send a Webex card from a Contact Center webhook

Webex Contact Center sends a `flow:error` event to this Node.js listener. The listener verifies the event and posts an Adaptive Card to a Webex space. When the event has a Flow Designer debug URL, the card includes **Open Debug**. The event already carries the executing version ID and debug URL for the affected interaction. [Webex CC flow error event](https://developer.webex.com/webex-contact-center/docs/api/guides/webhooks-cc)

![Lab Webex alert card with call details and the Open Debug button](../ivr-error-card-from-flow/images/webex-alert-card.png)

*Lab example from the Flow Designer playbook, showing the **Open Debug** button.*

## 1. Prepare the listener and alert space

Use Node.js 22 or later. Set up the bot and alert space using [step 1 of the Flow Designer playbook](../ivr-error-card-from-flow/README.md#1-create-a-webex-bot-and-an-alert-space). Put the listener behind an HTTPS reverse proxy or tunnel on port 443 with a valid certificate. Forward the public `/webhooks/wxcc` path to `http://127.0.0.1:3000/webhooks/wxcc`. Preserve the request body and Webex CC headers through the proxy. [Receiving Contact Center webhooks](https://developer.webex.com/webex-contact-center/docs/receive-and-verify-contact-center-webhooks)

## 2. Register a Webex Contact Center V2 subscription

1. In the Webex Developer Portal, go to **Webex Contact Center → API Reference → Data → Subscriptions → Register Subscription**. [Register Subscription](https://developer.webex.com/webex-contact-center/docs/api/v1/subscriptions/register-subscription)
2. Select **Version 2** in the upper-right menu. Confirm that the operation shows `POST /v2/subscriptions`.
3. Open **Configuration → Server**. Select the API host for your tenant's region and set **Bearer Token** to a Contact Center administrator token with `cjp:config_write` for the target tenant. Click **Save**.
4. Open **Parameters → Request Body (JSON)** and paste the request below. Keep `flow:error` and `flow:1.0.0` as shown. Replace the destination with your public HTTPS listener URL ending in `/webhooks/wxcc`, enter your Contact Center org UUID, and set a unique signing secret of 32–256 characters.

   ![Webex Developer Portal showing Version 2, POST /v2/subscriptions, and the sample flow:error JSON request](register-subscription-v2.jpg)

   ```json
   {
     "name": "IVR flow error notifications",
     "eventTypes": ["flow:error"],
     "resourceVersion": "flow:1.0.0",
     "destinationUrl": "https://<PUBLIC_HOST>/webhooks/wxcc",
     "orgId": "<WEBEX_CC_ORG_UUID>",
     "secret": "<WEBEX_CC_WEBHOOK_SIGNING_SECRET>"
   }
   ```

5. Check the region, org ID, and destination URL, then click **Run**. A successful registration returns **201 Created**. Copy `data.id` from the response into `WXCC_SUBSCRIPTION_ID` in step 3.
6. Set `WXCC_ORG_ID` and `WXCC_WEBHOOK_SECRET` to the values from the registration request. Save the secret when you register because the response omits it. The listener uses the Webex bot token separately to post the card. [Register and manage Contact Center subscriptions](https://developer.webex.com/webex-contact-center/docs/using-webhooks)

The same JSON works as the request body if you call `POST /v2/subscriptions` directly on your regional Webex CC API host.

## 3. Start the listener

Create a local environment file outside the repository. Set the values below and leave out `WXCC_FLOW_ID` to receive alerts for all subscribed flows. For a live demo, set it to the ID of your test flow.

```dotenv
WXCC_ORG_ID=<WEBEX_CC_ORG_UUID>
WXCC_SUBSCRIPTION_ID=<RETURNED_SUBSCRIPTION_ID>
WXCC_WEBHOOK_SECRET=<WEBEX_CC_WEBHOOK_SIGNING_SECRET>
WEBEX_BOT_TOKEN=<WEBEX_BOT_ACCESS_TOKEN>
WEBEX_ROOM_ID=<ALERT_SPACE_ID>
WXCC_FLOW_ID=<OPTIONAL_TEST_FLOW_ID>
```

From this directory, run the listener with the path to your environment file.

```bash
node --env-file=/path/to/wxcc-alerts.env listener.mjs
```

The listener verifies the Webex CC signature against the original request body. It also checks the configured subscription and org, the resource version, and the signed timestamp. It returns HTTP `204` after Webex accepts the card, and `503` if the Messages API call fails. The demo remembers delivered event IDs for ten minutes in one running process. A production deployment that needs deduplication across restarts or replicas can use a durable queue and event store. [Contact Center verification and delivery](https://developer.webex.com/webex-contact-center/docs/receive-and-verify-contact-center-webhooks) · [Webex cards](https://developer.webex.com/messaging/docs/buttons-and-cards)

## 4. Test the notification

1. Run `node --test listener.test.mjs` from this directory. The test sends signed sample events to a local listener and inspects the outgoing card through a local Messages API stand-in.
2. With the HTTPS endpoint and subscription configured, call a test number routed to a published flow and trigger a failure that emits `flow:error`.
3. Open the alert in Webex and confirm that it shows the interaction ID, failed activity, and reason from the event. When **Open Debug** is present, open it after the call and confirm it shows the same interaction.

Use the [Flow Designer playbook](../ivr-error-card-from-flow/) or this webhook listener for the demo call so each test exercises a single alert path.
