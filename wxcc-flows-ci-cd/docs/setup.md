# Flow CI/CD configuration reference

Start with the [getting-started guide](../README.md#get-started) for the files to copy, GitHub settings, and first DEV and PROD test.

## 1. Add the workflow to GitHub

See [copy the demo into your GitHub repository](../README.md#1-copy-the-demo-into-your-github-repository) for the required paths. Run **Webex CC flow release**. For a shared repository, protect `main` with PR review and require the **Check the flow JSON** status check after it has run. Review changes to the workflow and deploy scripts alongside flow changes.

## 2. Connect the Webex tenants

See [configure GitHub and Webex](../README.md#2-configure-github-and-webex) for the environment and repository settings. Start with two lab organizations and dedicated test numbers. For unattended token refresh, use the [OAuth 2.0 integration guide](oauth.md).

## Configure release checks

### Resource lookups by name

Every release uses the Webex Flow Validation API against the target tenant, then validates the saved draft before publishing. For a cross-tenant resource reference, you can also ask GitHub to look up its exact display name. The lookup uses Webex **Get Activity Input Choices** and writes the matching tenant value into the deployment copy of the JSON. Create and test the resource in each tenant before running the release.

Under **Settings → Secrets and variables → Actions → Variables**, add the optional repository variable `WXCC_RESOURCE_BINDINGS`. Use the exact flow name as the key. For each binding, enter the exported activity's `name`, the Webex API input name, and the expected resource display name. This example uses illustrative activity and resource names.

```json
{
  "OrderStatus": [
    { "activity": "QueueContact_1", "input": "destination", "name": "Order Support" },
    { "activity": "PlayMessage_1", "input": "audioFile", "name": "Welcome v2" }
  ]
}
```

Use **Describe an Activity** in the Webex Flow Orchestration API (`GET /{orgId}/project/{projectId}/v2/activities/{activityName}`) to identify the input name and confirm it exposes choices. The two example inputs illustrate the format. Use the supported input and the actual field location from your tenant's FlowV2 export. By default, the script looks for the named input in the activity's `inputs` or `properties`. For a nested value, add `"path": ["inputs", "prompts", "0", "value"]` using the actual keys and array indices from your export. Use `event` for an activity inside an event graph, and `parentInput` for an input whose choices depend on a sibling value in `inputs` or `properties`. List a parent binding before its dependent binding.

Each declared dependency must have one exact match among the choices returned by Webex, or the job stops before writing any draft. The Actions summary shows the names that resolved. In DEV authoring mode, the lookup must agree with the reviewed Test export. A binding-only change in GitHub variables does not select a flow for automatic deployment. Use a manual run for that flow.

Named lookups cover declared inputs with a Webex choices API. For inputs without choices, use a supported tenant override or verify and prepare the reference separately. Values computed at runtime and resources referenced indirectly through connectors or subflows need their own tests. A matching name confirms the reference exists. Compare the schedule, audio, or other resource's actual configuration separately. [Flow Designer overrides](https://help.webex.com/en-us/article/nhovcy4) · [Webex Activity Input Choices API specification](https://github.com/webex/webex-openapi-specs/blob/main/public-spec/webex-contact-center.json)

### Test with the same audio prompt name in DEV and PROD

1. In both lab organizations, open **Control Hub → Contact Center → Customer Experience → Audio Files**. Upload a test WAV with the same name in each organization, for example `CI_Demo_Welcome.wav`. Use a mono, 8 kHz, 8-bit μ-law WAV. [Manage audio files](https://help.webex.com/en-us/article/be12vp/Manage-audio-files)
2. In DEV, create a new lab flow named `AudioPromptLookupDemo` with **Start → Play Message → Disconnect Contact**. Set Play Message to use the uploaded audio prompt and name the activity `PlayDemoPrompt`. If the repository enforces **OnGlobalError**, add the fallback before testing. Publish as **Test**, call the DEV number routed to that label, then [export the tested version into a PR](../README.md#option-2-automated--export-and-open-a-draft-pr-with-python).
3. Use the activity type from the export to call **Describe an Activity** in Webex and confirm the audio choices input. The API specification gives `play-message` / `audioFile` as an example. With the API root and organization ID for each tenant, query that input's choices. The example request is:

   ```text
   GET {root}/{orgId}/project/5e5c9ad6d61f870d6d778c1b/v2/activities/play-message/inputs/audioFile/choices?search=CI_Demo_Welcome
   ```

   Check for one matching `choices[].name` in each tenant and record its `value`. For a cross-tenant substitution test, those values should differ. In the DEV FlowV2 preview, locate the DEV value on the Play Message node. Use that property's path in the binding when it is nested or differs from the choices input name.
4. Add the binding to the repository Actions variable `WXCC_RESOURCE_BINDINGS`. This example applies when the export stores the source value directly at `inputs.audioFile`. Use the exact name from `choices[].name`, including the extension if Webex returns one. For a nested value, add `path` as described above.

   ```json
   {
     "AudioPromptLookupDemo": [
       {
         "activity": "PlayDemoPrompt",
         "input": "audioFile",
         "name": "CI_Demo_Welcome.wav"
       }
     ]
   }
   ```

5. Once the sample flow is on `main`, run **Webex CC flow release → Run workflow → validate-dev** for `AudioPromptLookupDemo`. Confirm that the DEV summary shows `PlayDemoPrompt.audioFile → CI_Demo_Welcome.wav` and that validation passes. Then run `promote`, select **Live** for PROD, and approve the PROD lab job after DEV passes. In Git-managed DEV, select **Dev** if your test number uses that label. In DEV authoring mode, leave **Test** on the exact exported version through the verification job.
6. Confirm the named binding and successful publish in the PROD Actions summary. Call the PROD number mapped to **Live** and listen for the prompt. For direct evidence of the cross-tenant substitution, export the published PROD version and compare the bound field with the PROD `choices[].value` from step 3.

### OnGlobalError fallback

In Flow Designer, open **Event Flows → OnGlobalError** and connect the event to a fallback route that reaches an ending activity, for example **Play Message → Disconnect Contact**. Set the repository Actions variable `WXCC_REQUIRE_GLOBAL_ERROR=true` after the flows you plan to release have a fallback. The policy checks changed flows and manually selected flows. To check the entire catalog locally, run:

```bash
WXCC_REQUIRE_GLOBAL_ERROR=true node wxcc-flows-ci-cd/scripts/flow.mjs check
```

Use FlowV2 JSON with an `eventFlows` array. The documented API event name is `GlobalErrorHandling`. [Flow Designer OnGlobalError](https://help.webex.com/en-us/article/nhovcy4)

### Release records and changes made directly in Webex

Each job archives a tenant-specific release record with the Git SHA, Webex flow and version IDs, label assignments, and a draft fingerprint for Git-managed flows. The next managed deployment checks the labels and saved draft against that record under the Webex lock before saving. In [DEV authoring mode](../README.md#use-dev-as-the-authoring-tenant), GitHub expects work to happen in DEV and verifies the published **Test** version against the reviewed export.

If an existing flow has no record, inspect its current draft and labels, then select **Initialize release record** in a manual run. This authorizes its first managed deployment and records the result. New flows get their record automatically. A record can expire under GitHub's artifact retention settings. If a retained record detects drift, review the Webex changes and restore the managed baseline before retrying. Bring intentional changes into a reviewed flow PR. [GitHub artifact retention](https://docs.github.com/en/actions/tutorials/store-and-share-data)

## 3. Seed DEV and PROD with the original prompt

See [test the starter in DEV and PROD](../README.md#3-test-the-starter-in-dev-and-prod) for `validate-dev`, the first deployment, required manual label selections, and test calls.

## Release new or changed flows

The catalog identifies flows by exact name. A file move or formatting-only change does not deploy a flow. A new name is treated as a new flow. A deleted file is listed as a retirement request. Open the Actions summary to see the selected flow names, commit, and publish notes.

Each release uses the Git commit message for that flow change as the Webex **Publish note**. If Git cannot find a non-merge commit for the file in the release range, the release uses the release commit message. Tenant writes happen one flow at a time. If a job fails partway through, confirm the versions already published before rerunning. A retry can create another version of a flow already released.

## Choose version labels for a manual release

1. Open **Actions → Webex CC flow release → Run workflow** on `main` and enter the exact repository flow name.
2. Select `validate-dev` for validation only, `deploy-dev` for DEV only, or `promote` for DEV followed by approved PROD. With `WXCC_DEV_AUTHORING=true`, the DEV release job verifies the existing **Test** version.
3. For each publishing tenant, check any combination of **Dev**, **Live**, and **Test**. If all three are unchecked, the new version receives **Latest** only.
4. Verify the selected labels in the Actions summary and in Flow Designer **Version history**. An entry point using a moved label can route calls to the newly published version. [Flow version labels](https://help.webex.com/en-us/article/nhovcy4)

Merge-triggered publishing defaults to **Latest** and **Dev** in DEV and **Latest** and **Live** in PROD. Edit `WXCC_DEV_PUSH_LABELS` and `WXCC_PROD_PUSH_LABELS` at the top of the [workflow](../../.github/workflows/flow-cicd.yml) to customize these defaults. Use a space-separated list such as `'Dev Test'` or `''` for **Latest** only.

## Exporter configuration

The [interactive Python instructions](../README.md#option-2-automated--export-and-open-a-draft-pr-with-python) are the quickest path. For a terminal or automation with the exact flow name supplied, set these values locally.

| Variable | Value |
| --- | --- |
| `WXCC_AUTHOR_ORG_ID` | Organization UUID for the tenant holding the tested flow. |
| `WXCC_AUTHOR_ACCESS_TOKEN` | Token for that tenant with `cjp:config_read` and the required Webex permissions. |
| `WXCC_AUTHOR_API_ROOT` | The same kind of HTTPS root used by `WXCC_API_ROOT` in the workflow. |
| `WXCC_AUTHOR_DC` | Optional alternative to the root, such as `us1` or `eu2`. The script uses `https://api.wxcc-REGION.cisco.com` when no explicit root is set. Use the root when your gateway or path differs. |

From Bash in the repository root, an example preview is:

```bash
export WXCC_AUTHOR_ORG_ID='YOUR-AUTHORING-ORG-UUID'
export WXCC_AUTHOR_API_ROOT='https://YOUR-AUTHORING-FLOW-API-ROOT'
printf 'Webex access token: '
read -rs WXCC_AUTHOR_ACCESS_TOKEN
printf '\n'
export WXCC_AUTHOR_ACCESS_TOKEN

python3 wxcc-flows-ci-cd/scripts/export-flow-pr.py 'YOUR_EXACT_FLOW_NAME' --label Test

unset WXCC_AUTHOR_ACCESS_TOKEN
```

Screen the preview for tenant-specific references, URLs, request bodies, headers, and customer data before pushing it. For automated export and submission, export the preview first and pass the reviewed file with `--from-file`, `--create-pr`, and a single-line `--message`. With an API export and `--create-pr` in a single command, the tool requires an interactive `push` confirmation.

| If you see… | Check |
| --- | --- |
| `can't open file … export-flow-pr.py` | Run from the root of your clone on a branch containing the script. |
| `No published version with the Test label` | Use the label on the tested version or pass its 24-character API version object ID with `--version-id`. The display version number is different. |
| `already matches main. No PR to create.` | The normalized export already matches the definition on `origin/main`. |

### Export through the Flow API

Use the [Flow Orchestration API](https://developer.webex.com/webex-contact-center/docs/api/guides/flow-orchestration) if you prefer to export with your own API client. Use an authoring-tenant token with `cjp:config_read`.

1. List flows at `GET {root}/{orgId}/project/5e5c9ad6d61f870d6d778c1b/flows`. Use `flowType=FLOW` and `partialNameSearch`, page through results as needed, and select the exact name.
2. Record the flow's `id` and the tested label's `tags[].flowVersionId`. This version object ID is distinct from the version number shown in Flow Designer.
3. Request `GET {root}/{orgId}/project/5e5c9ad6d61f870d6d778c1b/v2/flows/{flowId}:export?version={flowVersionId}` and save the response as JSON.
4. To normalize the result locally, run `python3 wxcc-flows-ci-cd/scripts/export-flow-pr.py 'YOUR_EXACT_FLOW_NAME' --from-file /path/to/flow-export.json` without `--create-pr`. Review the saved FlowV2 preview before copying it into `flows/` or using it to open a PR.

## Publish a test flow from GitHub

This optional lab exercise uses the separate [DEV draft-import workflow](../../.github/workflows/flow-dev-draft.yml). Copy that file to `.github/workflows/` if you copied only the main release workflow.

1. Open **Actions → Import test flow into Webex CC DEV → Run workflow** on `main` and select `dbokatov_cidc` or `dbokatov_cicd2`.
2. To publish, check **Publish to DEV with the Dev label**. The job uses the configured `dev` environment and requires `WXCC_DEPLOY_ENABLED=true`. An unchecked run imports or reuses the draft.
3. Verify the result in Actions. If a version already has the **Dev** label, this workflow verifies that version. Call a dedicated number mapped to the selected flow and label to confirm the greeting.

## Retire a flow from PROD

Removing a flow file adds **Retirement requested** to the PR check summary. A retirement-only change skips tenant deployment. To retire the live flow, move traffic and references to its replacement, then make a test call. Keep the old flow, version labels, and routing details for your rollback window. Delete it in Control Hub after sign-off and verify the replacement path again. [Cisco routing and flow management guide](https://help.webex.com/en-us/article/nhovcy4)

## Troubleshoot a run

| Symptom | Check |
| --- | --- |
| **Run workflow** is missing | Enable Actions, check that `flow-cicd.yml` is on the default branch, and verify that you have repository write access. |
| DEV or PROD skipped | Check `WXCC_DEPLOY_ENABLED`, `WXCC_PROMOTE_ENABLED`, the branch, and selected run mode. A PR triggers the JSON check. |
| PROD stops before approval | Confirm that the DEV job passed and that `prod` has a supported **Required reviewers** rule and allows `main`. |
| HTTP 401 or 403 | Renew the token. Check its scopes, tenant UUID, and Webex administrator permissions. |
| HTTP 404 | Check the Flow API root, gateway path such as `/flow-store`, and access to Flow Orchestration endpoints. For a resource lookup, confirm the activity and input names against Webex activity discovery. |
| Resource name has zero or multiple matches | Check `WXCC_RESOURCE_BINDINGS`, the target tenant, the exact display name, and any required parent input. |
| DEV Test version differs from the PR | Check that the **Test** label still points to the exact version exported for review. Export the tested version again and update the PR if needed. |
| Existing flow has no release record | Inspect the tenant draft and labels. For a first managed deployment, select **Initialize release record** in the manual run. |
| Draft or labels changed in Webex | Inspect them and reconcile the change before retrying. See the [release record guide](#release-records-and-changes-made-directly-in-webex). |
| HTTP 409 | Check for an open Flow Designer edit or a concurrent change. The release handles a same-name import race by looking the flow up again. |
| Published prompt differs from the call | Check which flow and version label the entry point uses. Then inspect the call in Flow Designer Debug. |

After an ambiguous write failure, inspect the draft, published versions, and release record before rerunning. [Webex API specification](https://github.com/webex/webex-openapi-specs/blob/main/public-spec/webex-contact-center.json)
