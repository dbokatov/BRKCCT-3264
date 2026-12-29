# Cisco Live walkthrough

## Rehearse

Deploy the original greeting to both demo tenants, wire the two demo numbers, and call them. Check that a PROD run stops for approval and confirm who will approve on stage. Refresh the two Webex tokens. Have a recording of the before and after calls ready if the venue audio or network fails.

## Present

1. Open `wxcc-flows-ci-cd/flows/order-status.flow.json` in VS Code. Change the outbound connection from `WelcomeMessage` to use `onTimeout` and push a demo branch. Open the PR and show the failed check. The message points to the activity connection and tells you which output to use.
2. Restore `default` and change the greeting from “Welcome to customer service” to “Welcome to order status.” Push the fix, show the green check, and merge.
3. Open the **Webex CC flow release** run. Show the commit and DEV publish result. Call DEV and hear the new greeting. While PROD is waiting for approval, call its demo number and hear the original greeting.
4. Approve PROD after the DEV call. Show the same commit in the PROD job summary, then call the PROD number and hear the new greeting.

## Restore the original prompt

Revert the prompt change in Git and run the same promotion. After the DEV call, approve PROD and check the original greeting on its demo number. Webex publishes a new version that restores the earlier behavior, and Git records which change was reverted.

## Slide — From a DEV flow change to an approved PROD release

```mermaid
flowchart LR
    subgraph DEV["Webex CC DEV"]
        A["Flow Designer or AI Agent + MCP"] --> B["Publish as Test<br/>Call the DEV number"]
    end
    subgraph GH["GitHub"]
        C["Draft PR<br/>Mermaid visual diff"] --> D["Check flow and OnGlobalError fallback"]
        D -->|Review and merge| E["Verify the tested DEV version"]
    end
    subgraph PROD["Webex CC PROD"]
        F["Resolve named resources → validate → publish Live"] --> G["Record release<br/>Monitor with flow:error"]
    end
    B -->|Python exporter| C
    E -->|Approve PROD| F
```

Use three visual lanes for **Webex CC DEV**, **GitHub**, and **Webex CC PROD**. Put the **Flow Designer** and **AI Agent + MCP** authoring options together in the DEV lane. Label the first handoff **Export the tested version** and the second **Approve PROD**. Put the release record and the existing [flow error card](../../playbooks/ivr-error-card-from-webhook/) beneath PROD.

For the demo, first open a PR with a missing fallback path and show the OnGlobalError check fail. Connect the fallback in DEV, publish **Test**, call the test number, and export the corrected version. Show the green check and Mermaid diff before merging. After merge, show the DEV version verification, then approve PROD and show the resolved resource names, published version, and **Live** label.
