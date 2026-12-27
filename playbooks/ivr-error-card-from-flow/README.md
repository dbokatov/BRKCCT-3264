# Send a Webex card when an IVR flow fails

When an IVR flow fails, you want a message on your phone before you hear about it from an angry boss or see it on social media. This guide sends an Adaptive Card to a Webex space from your Webex Contact Center flow's error handler. The card identifies the flow and interaction, with an optional **Open Debug** button for the affected call.

You can also send the alert outside the flow with the [webhook playbook and Node.js listener](../ivr-error-card-from-webhook/). The listener uses the debug link included in the `flow:error` event.

![Example Webex alert card with call details and the Open Debug button](images/webex-alert-card.png)

## 1. Create a Webex bot and an alert space

1. In Webex for Developers, create a bot and save its access token in your approved credential store.
2. In the Webex App, create a group space for the alerts. Add the bot using its bot username and add the people who will respond.
3. Use the bot token with `GET https://webexapis.com/v1/rooms`. Find your alert space by its title and copy its `id`. You will use that value as `roomId` when posting the card.
4. On your phone, enable Webex notifications for the alert space so you can verify delivery during the test.

[Create a Webex bot](https://developer.webex.com/messaging/docs/bots) · [List rooms API](https://developer.webex.com/messaging/docs/api/v1/rooms/list-rooms)

## 2. Open the IVR flow's error handler

1. In Control Hub, open **Contact Center → Customer Experience → Flows** and open your test IVR flow in **Flow Designer**.
2. In **Event Flows**, open the **OnGlobalError** handler. Webex uses this handler when an activity fails and its error path has no configured connection. To alert on an error handled by a specific activity, add the notification to that activity's error path.
3. Keep the existing caller recovery path after the alert. In a standalone demo flow, **Disconnect Contact** can end the test call.

For a card with the interaction ID, connect the handler directly to the **Send Card** HTTP Request in step 4. Add step 3 when the card needs to open the affected interaction directly in Flow Designer.

![Lab OnGlobalError flow with Get Vers ID, Send Card, and Disconnect Contact activities](images/global-error-handler.png)

[Flow Designer error handling](https://help.webex.com/en-us/article/nhovcy4)

## 3. HTTP Request for a version ID (optional)

Use this lookup only when you want an **Open Debug** button that links directly to the problematic call. The URL uses the **flow version ID** in its `version` parameter, along with the flow ID, interaction ID, and org ID. [Webex CC debug URL format](https://developer.webex.com/webex-contact-center/docs/api/guides/webhooks-cc)

1. Create two **String** flow variables named `flowVersionID` and `debugVersionLabel`. Leave their initial values empty.
2. Add an **HTTP Request** activity named **Get Flow Version ID** before **Send Card**. Enable **Use Authenticated Endpoint** and select a Webex Contact Center HTTP connector with read access to flow metadata. This request uses the Contact Center connector credentials. The card request in step 4 uses the Webex bot token. [Webex Contact Center HTTP connector](https://help.webex.com/en-us/article/n54f5wd)
3. Configure the flow lookup.

   | Setting | Value |
   | --- | --- |
   | Method | `GET` |
   | Request Path in the source demo | `/flow-store/{{NewContact.OrgId}}/project/5e5c9ad6d61f870d6d778c1b/flows` |
   | Query parameter `ids` | `{{NewContact.FlowId}}` |
   | Query parameter `flowType` | `FLOW` |
   | Query parameter `includePagination` | `false` |
   | Parse Settings → Content Type | `JSON` |

   Use the request path for your connector and API gateway. Include `/flow-store` once if your gateway requires it. The ID filter selects the executing flow even when several names share a prefix. You can also search by `partialNameSearch`, as in the original demo, and verify that the result matches the executing flow. Use the Flow Designer variable picker for the exact start activity and variable names in your flow. Older voice flows may expose these under `NewPhoneContact`. [Flow list API specification](https://github.com/webex/webex-openapi-specs/blob/main/public-spec/webex-contact-center.json)

4. Inspect the lookup response in your test tenant. Find the entry in `tags` whose `id` matches the label your call is executing, such as `Test` or `Dev`. Map that entry's `flowVersionId` and `id` under **Parse Settings**. If the matching tag is the first entry in your verified response, use these example paths.

   | Output Variable | Path Expression |
   | --- | --- |
   | `flowVersionID` | `$[0].tags[0].flowVersionId` |
   | `debugVersionLabel` | `$[0].tags[0].id` |

   Use the index for the tag you verified. Select the executing version when known, especially after a label has moved to a newer publish. [Flow Designer version labels](https://help.webex.com/en-us/article/nhovcy4)

5. Add a **Condition** on the lookup's success path. Use the card with the debug button when `flowVersionID` is populated and `debugVersionLabel` matches `NewContact.FlowVersionLabel`. Route a failed lookup, an empty ID, or a label mismatch to the basic card in step 4. If the label moved during the call and you cannot identify the executing version reliably, use the basic card and search for the interaction ID in the **Debug** tab after the call.

<details>
<summary>Lab screenshots for the optional lookup</summary>

The lab request filters by flow name. Its parse settings use the tag position observed in that tenant.

![Lab GET request using the Webex Contact Center connector and partialNameSearch](images/version-lookup-request.png)

![Lab JSON parse settings mapping a tag's flowVersionId to the flowVersionID variable](images/version-lookup-parse-settings.png)

</details>

## 4. Send the Adaptive Card

![Lab event flow showing the Send Card request before Disconnect Contact](images/send-card-error-path.png)

1. Add an **HTTP Request** activity named **Send Card** and apply these settings.

   | Setting | Value |
   | --- | --- |
   | Request URL | `https://webexapis.com/v1/messages` |
   | Method | `POST` |
   | Authorization header | `Bearer <WEBEX_BOT_TOKEN>` |
   | Content Type | `Application/JSON` |
   | Response Timeout in the source demo | 2,000 ms |
   | Number of Retries in the source demo | 0 |

2. Paste the following JSON into **Request Body**. Replace `<WEBEX_ROOM_ID>` and `<FLOW_NAME>`. Use the variable picker to insert the interaction ID if its name differs in your flow. The example uses the modern Start Flow variable `NewContact.InteractionID`.

   ```json
   {
     "roomId": "<WEBEX_ROOM_ID>",
     "text": "IVR flow error in <FLOW_NAME>. Interaction ID: {{NewContact.InteractionID}}",
     "attachments": [
       {
         "contentType": "application/vnd.microsoft.card.adaptive",
         "content": {
           "$schema": "http://adaptivecards.io/schemas/adaptive-card.json",
           "type": "AdaptiveCard",
           "version": "1.0",
           "body": [
             {
               "type": "TextBlock",
               "text": "Webex CC Flow Error Detected",
               "weight": "Bolder",
               "size": "Medium",
               "color": "Attention",
               "wrap": true
             },
             {
               "type": "TextBlock",
               "text": "An IVR activity failed. Use the interaction ID to investigate.",
               "wrap": true
             },
             {
               "type": "FactSet",
               "facts": [
                 {
                   "title": "Flow",
                   "value": "<FLOW_NAME>"
                 },
                 {
                   "title": "Interaction ID",
                   "value": "{{NewContact.InteractionID}}"
                 }
               ]
             }
           ]
         }
       }
     ]
   }
   ```

3. If you configured the optional lookup, duplicate **Send Card** for the branch where the version was resolved. In that copy, add this `actions` property inside `attachments[0].content`, alongside `body`. Replace `<FLOW_DESIGNER_HOST>` with the host from a debug URL in your tenant.

   ```json
   {
     "actions": [
       {
         "type": "Action.OpenUrl",
         "title": "Open Debug",
         "url": "https://<FLOW_DESIGNER_HOST>/flow/{{NewContact.FlowId}}/debug/{{NewContact.InteractionID}}?orgId={{NewContact.OrgId}}&version={{flowVersionID}}"
       }
     ]
   }
   ```

4. Connect the send activities' success and error paths to the caller's recovery path, or to **Disconnect Contact** in the standalone demo. Keep the bot token and live tenant values in your local or tenant configuration. Before committing a flow export, check that it contains placeholders in place of any credentials and customer data.

<details>
<summary>Lab screenshots for the card request</summary>

![Lab Send Card activity posting to the Webex Messages API](images/send-card-request.png)

![Lab request body set to application/json with the Adaptive Card payload](images/send-card-request-body.png)

</details>

[Webex Adaptive Cards and message fallback text](https://developer.webex.com/messaging/docs/buttons-and-cards)

## 5. Test it end to end

1. Validate and publish the flow with your test label, then call a test number mapped to that label.
2. Trigger a controlled failure that reaches the configured alert path. Open the Webex notification on your phone and check that the card shows the expected flow name and interaction ID.
3. If you configured **Open Debug**, open it after the call with an account that can access Flow Designer debugging. Verify that it shows the same interaction and published version. Check that the basic card still arrives if the version lookup fails.
4. Confirm that the caller follows the expected recovery path or disconnects. Webex may display a generic card notification on mobile. Open it to see the alert details.

[Debug flows in Flow Designer](https://help.webex.com/en-us/article/nhovcy4) · [Webex mobile card notifications](https://developer.webex.com/messaging/docs/buttons-and-cards)
