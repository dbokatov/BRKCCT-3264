# Webex Contact Center Flow CI/CD

> [!WARNING]
> This Flow CI/CD automation example **is an unofficial community project. It is not a Cisco product** and is not supported by Cisco, Cisco TAC, or the authors. It comes with no warranty of any kind and no service-level commitment. There is no commitment to fix bugs or respond to issues.
>
> The example shows how customers can automate flow releases across multiple Webex Contact Center organizations or environments.

Use GitHub to review a FlowV2 change, verify it in DEV, and release the same reviewed flow to PROD after approval. Start with the included order-status greeting, then add a flow from your own lab.

![High-level workflow from Webex DEV through the Python exporter, GitHub review and approval, to Webex PROD](docs/images/dev-to-prod.png)

The image shows DEV as the authoring tenant. The first run below uses **Git-managed DEV**, which lets GitHub seed the sample flow. You can then keep that setup or [switch to DEV authoring](#use-dev-as-the-authoring-tenant).

[Get started](#get-started) · [Test or add a flow](#test-or-add-a-flow) · [Detailed workflow](#detailed-workflow) · [Troubleshooting](docs/setup.md#troubleshoot-a-run)

## Get started

### 1. Copy the demo into your GitHub repository

You need a GitHub repository you can administer and two distinct Webex CC lab organizations. Use Git and a current Node.js LTS release for local checks. Install Python 3 and GitHub CLI when [using the exporter](#option-2-automated--export-and-open-a-draft-pr-with-python).

- **Starting from this repository:** Fork it, enable Actions in the fork, and clone the fork. Use `main` as the default branch and PR base.
- **Adding to an existing repository:** Copy both paths below from this project, preserving the layout relative to the repository root. Commit them to your repository and merge them into `main`.

```text
YOUR-REPOSITORY/
├── .github/
│   └── workflows/
│       └── flow-cicd.yml
└── wxcc-flows-ci-cd/
    ├── README.md
    ├── flows/
    ├── scripts/
    └── docs/
```

Copy the **entire** `wxcc-flows-ci-cd/` folder. The workflow expects the scripts and `*.flow.json` files at these paths. The optional [DEV draft-import workflow](../.github/workflows/flow-dev-draft.yml) is a separate lab exercise. Use **Webex CC flow release** in Actions for this guide.

From the root of your clone, confirm that the sample flows pass the local check.

```bash
node wxcc-flows-ci-cd/scripts/flow.mjs check
```

### 2. Configure GitHub and Webex

#### Create the deployment environments

1. In your GitHub repository, open **Settings → Environments → New environment**. Create `dev` and `prod`.
2. In each environment, under **Deployment branches and tags**, select **Selected branches and tags** and add a branch rule for `main`.
3. In `prod`, enable **Required reviewers**, select your reviewer, and save. Arrange for a second person to approve if **Prevent self-review** is enabled. Confirm your GitHub plan supports required reviewers for your repository's visibility. [GitHub environment setup](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)

![GitHub repository header with the Settings tab highlighted](docs/images/github-repository-settings.png)

*GitHub Docs example. Start in your repository's Settings tab.*

#### Add each tenant's connection settings

Open **Settings → Environments → dev**. Add the two variables under **Environment variables** and the token under **Environment secrets**. Repeat in `prod` using the values for the separate PROD lab organization.

| Type | Name | Value |
| --- | --- | --- |
| Environment variable | `WXCC_ORG_ID` | Organization UUID from Webex Control Hub under **Management → Account → Info**. [Find your organization ID](https://help.webex.com/en-us/article/k5pal8) |
| Environment variable | `WXCC_API_ROOT` | The HTTPS root for your tenant's Flow Orchestration API. Copy the part of the working API URL that comes immediately before `/{orgId}/project/…`. Include `/flow-store` if your gateway uses that prefix. [Webex Flow Orchestration guide](https://developer.webex.com/webex-contact-center/docs/api/guides/flow-orchestration) |
| Environment secret | `WXCC_ACCESS_TOKEN` | A current OAuth access token for this tenant. Use a Webex CC administrator authorized for `cjp:config_read` and `cjp:config_write`. [Webex integration scopes](https://developer.webex.com/webex-contact-center/docs/integration-scopes) |

To obtain a token, [authorize a Webex integration](docs/oauth.md#2-register-and-authorize-the-integration) as an administrator in each target tenant and save the returned `access_token` in the corresponding GitHub environment secret. Renew it when it expires. For unattended releases, follow the [OAuth refresh setup](docs/oauth.md#3-store-the-refresh-token-and-give-the-dev-job-access) after the first successful release. [GitHub environment secrets](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets#creating-secrets-for-an-environment)

#### Add the repository variables

Open **Settings → Secrets and variables → Actions → Variables → New repository variable**. These switches are shared by the workflow. The tenant credentials above belong in their individual environments.

![GitHub Actions secrets and variables page with the Variables tab highlighted](docs/images/github-repository-variables.png)

*GitHub Docs example. Select Variables, then New repository variable.*

| Repository variable | Value | When to set it |
| --- | --- | --- |
| `WXCC_DEPLOY_ENABLED` | `true` | Set after configuring DEV. It enables the DEV validation and release jobs. |
| `WXCC_PROMOTE_ENABLED` | `true` | Set after the first DEV test and after configuring the `prod` reviewer. It enables the PROD approval path. |
| `WXCC_DEV_AUTHORING` | `true` | Optional. Enable for the [DEV authoring model](#use-dev-as-the-authoring-tenant). Leave unset for the first run below. |
| `WXCC_REQUIRE_GLOBAL_ERROR` | `true` | Optional. Enable after the flows you plan to release have a connected **OnGlobalError** fallback to an ending activity. [Configure this rule](docs/setup.md#configure-release-checks) |
| `WXCC_RESOURCE_BINDINGS` | JSON by flow name | Optional. Declare named dependencies for activity inputs that expose choices. GitHub looks up each declared name in the target tenant and uses the returned ID. [Configure named resources](docs/setup.md#resource-lookups-by-name) |

Webex Flow Validation runs for every selected flow. Use named lookups when the same resource exists in DEV and PROD with different IDs. [Dependency checks and examples](docs/setup.md#resource-lookups-by-name)

### 3. Test the starter in DEV and PROD

1. Keep `WXCC_PROMOTE_ENABLED` and `WXCC_DEV_AUTHORING` unset for the initial DEV test. Open **Actions → Webex CC flow release → Run workflow** on `main`.
2. Choose `validate-dev` and enter the exact flow name `CiscoLive_OrderStatus_Demo`. Run it and look for **Webex validation passed**. This mode checks the token, API root, and flow definition without creating a draft.

   ![GitHub Actions workflow page with the Run workflow button highlighted](docs/images/github-run-workflow.png)

   *GitHub Docs example. In your repository, select Webex CC flow release first.*

3. Run the same workflow with `deploy-dev` and check **Add the Dev label in DEV**. If the flow already exists and has no release record, review its current draft and labels first, then select **Initialize release record**. Confirm that the published version has **Latest** and **Dev**.
4. In DEV Control Hub, open **Contact Center → Customer Experience → Channels**. Associate a dedicated test number and entry point with the flow and the **Dev** label. Call the number and confirm the sample greeting. [Set up a Webex CC voice channel](https://help.webex.com/en-us/article/2dputx)
5. Set `WXCC_PROMOTE_ENABLED=true`. Run `promote` for the same flow with **Add the Dev label in DEV** and **Add the Live label in PROD** checked. If the existing PROD flow has no release record, review it and use **Initialize release record** for this run. After DEV passes, open **Review deployments** in the Actions run, select `prod`, and approve. [Review a GitHub deployment](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/review-deployments)
6. In PROD, map its dedicated test number and entry point to the flow with the **Live** label. Call that number and confirm the greeting. Check the Actions summary and Flow Designer **Version history** for the released version.

## Test or add a flow

### Option 1 (manual) — Edit JSON or add an export and create a PR

1. In your clone, create a branch from the latest `main`.

   ```bash
   git switch main &&
   git pull --ff-only origin main &&
   git switch -c flow/update-order-status
   ```

2. Choose the change to make.

   | Change | What to edit |
   | --- | --- |
   | Try a greeting update | Open [`flows/order-status.flow.json`](flows/order-status.flow.json). Find `WelcomeMessage` and change `properties.prompt.text`. Keep the existing flow name and filename. |
   | Update from Flow Designer | Edit and test the flow in your authoring tenant. Publish the tested version with **Test** and export it as FlowV2. Replace the existing file under [`flows/`](flows/) with that definition. |
   | Add a new flow | Export a tested flow with a unique Webex flow name. Add it under [`flows/`](flows/) using a new name ending in `.flow.json`. |

   FlowV2 uses `flowType: "FLOW"` with top-level `nodes` and `edges` arrays. Use the [Python preview](#option-2-automated--export-and-open-a-draft-pr-with-python) to normalize an export or follow the [Flow API export reference](docs/setup.md#export-through-the-flow-api). Review activity inputs and tenant references before committing.

3. Run the local check and review the exact file you are about to push. Change `FLOW_FILE` if you added or edited a different flow.

   ```bash
   FLOW_FILE=wxcc-flows-ci-cd/flows/order-status.flow.json
   node wxcc-flows-ci-cd/scripts/flow.mjs check &&
   git add -- "$FLOW_FILE" &&
   git diff --cached -- "$FLOW_FILE"
   ```

4. Commit the change and push your branch. The workflow uses the flow commit message as the Webex publish note.

   ```bash
   git commit -m 'Update the order status greeting' &&
   git push -u origin flow/update-order-status
   ```

5. On GitHub, open **Pull requests → New pull request** or **Compare & pull request**. Set **base** to `main` in your deployment repository and **compare** to your branch. Review **Files changed**, enter what you tested, and click **Create pull request**. [GitHub pull request guide](https://docs.github.com/en/pull-requests/how-tos/create-pull-requests/creating-a-pull-request)

For a browser-only change, use **Edit this file** on an existing JSON file or **Add file → Upload files** in `flows/` for a new export. Commit to a new branch, then open the same PR against `main`.

### Option 2 (automated) — Export and open a draft PR with Python

You need a published Webex flow and an authoring-tenant token with `cjp:config_read`. The exporter uses Python 3's standard library. To create a PR, also install Git, Node.js LTS, and [GitHub CLI](https://cli.github.com/). Configure your Git name and email and use `gh auth login`. If Git needs HTTPS credentials, run `gh auth setup-git`. Check `git remote -v` and make sure `origin` points to **your** deployment repository for both fetch and push. The exporter builds the draft PR against that repository's `origin/main`.

1. In Webex DEV or your separate authoring tenant, edit the flow in Flow Designer, or review the draft edited through an authorized MCP connection. Validate, publish with **Test**, and call its dedicated test number.

   <img src="docs/images/webex-publish-labels.png" alt="Webex Flow Designer Publish dialog with Latest, Dev, Live, and Test labels" width="520">

   Select **Test** in the Publish dialog. Webex also applies **Latest**. [Flow Designer version labels](https://help.webex.com/en-us/article/nhovcy4)

2. From the repository root, run the exporter in an interactive terminal.

   ```bash
   python3 wxcc-flows-ci-cd/scripts/export-flow-pr.py --label Test --create-pr
   ```

3. Enter the authoring tenant's HTTPS API root, organization UUID, hidden access token, and exact flow name. Open the file printed after **FlowV2 preview** and review it. Enter a commit message and type `push` when asked. The script runs the local check, pushes a branch to `origin`, and opens a draft PR with before-and-after Mermaid diagrams.
4. Open the draft PR, add the tested Webex version and call result, and mark it **Ready for review**.

#### Preview first or submit a file you already reviewed

Run without `--create-pr` to export a local preview. To submit that file later, replace the example name and path in the second command. `--from-file` uses the local file and needs no Webex token. It pushes the reviewed file when run with `--create-pr`.

```bash
python3 wxcc-flows-ci-cd/scripts/export-flow-pr.py --label Test

python3 wxcc-flows-ci-cd/scripts/export-flow-pr.py 'YOUR_EXACT_FLOW_NAME' \
  --from-file '/absolute/path/to/reviewed.flow.json' \
  --create-pr \
  --message 'Update order status routing'
```

For a scripted export with the name supplied up front, set `WXCC_AUTHOR_ORG_ID`, `WXCC_AUTHOR_ACCESS_TOKEN`, and `WXCC_AUTHOR_API_ROOT` locally. The script also accepts `WXCC_AUTHOR_DC` such as `us1` in place of the API root if the generated regional endpoint is the correct one for your tenant. Use `--label Dev` or `--label Live` to select a different tested version, or `--version-id VERSION_OBJECT_ID` to pin it. When omitted, the label defaults to **Latest** in the interactive form and **Test** when the flow name is supplied. [Script options and troubleshooting](docs/setup.md#exporter-configuration)

### Review and release

1. Opening the PR starts **Check the flow JSON**. Check **Files changed** for actual settings and **Flow visual diff** in exporter-created PRs for changed activities and routes.

   <img src="docs/images/pull-request-visual-diff.png" alt="Example visual diff from pull request 16, with added routes and activities and modified activities highlighted" width="720">

   [Example from PR #16](https://github.com/dbokatov/cisco-live-wxcc-flow-demos/pull/16). Amber marks modified activities, green marks additions, and red marks removals. A manually created PR can use the JSON diff. The exporter adds the diagrams to the PR description.

2. Review and merge into `main`. GitHub selects only new or changed flows. In Git-managed DEV, it validates, saves or imports the draft, validates again, publishes, and verifies the version. A DEV failure blocks PROD.
3. Check DEV in Actions and call its test number. In the run, select **Review deployments**, choose `prod`, and approve. GitHub uses the same commit and flow list in PROD, applies that tenant's bindings, and verifies the published version.
4. Check PROD in Actions and call its test number. If you change only the named resource bindings, use a [manual release](docs/setup.md#choose-version-labels-for-a-manual-release) for that flow. A merge with no flow changes has an empty release plan.

### Use DEV as the authoring tenant

Set `WXCC_DEV_AUTHORING=true` to use the two-tenant model shown at the top. In DEV, edit in Flow Designer or with an authorized AI Agent + MCP connection. Publish and test with **Test**, then use the exporter to open the PR. Keep **Test** pointing to the exact version in the PR until GitHub verifies it.

On merge, the workflow compares the published **Test** version in DEV with the reviewed FlowV2 definition. For this mode, make functional edits in DEV before exporting so the published version and PR match. Once DEV verification passes, PROD still requires approval.

### Author a flow in a third tenant and release it through Git

Leave `WXCC_DEV_AUTHORING` unset. Edit and test in the third tenant, use its API root, UUID, and token for the Python export, and open the PR against your deployment repository. The `dev` and `prod` GitHub environments still point to the two target tenants. Declare named resource dependencies when the exported IDs differ across tenants.

## Detailed workflow

```mermaid
flowchart TD
    A["Edit FlowV2 JSON or publish and test a change in Webex DEV"] --> B["Open PR to main<br/>Manual Git branch or Python exporter"]
    B --> C["GitHub PR check<br/>Check changed FlowV2 files and optional OnGlobalError rule"]
    C -->|Review and merge| D["GitHub Actions<br/>Plan new and changed flows at the merge commit"]
    D -->|No changes| Z["Skip deployment"]
    D -->|Changes and DEV enabled| E{"DEV mode"}
    E -->|Git-managed| F["Resolve declared resources and validate<br/>Check drift, save draft, validate, publish and read back"]
    E -->|DEV authoring| G["Check declared resources and validate<br/>Compare DEV Test version with the reviewed export"]
    F -->|DEV passes| H["Review the DEV result and call the DEV test number"]
    G -->|DEV passes| H
    F -->|Failure| X["Stop release"]
    G -->|Failure| X
    H -->|PROD enabled and reviewer approves| I["Webex CC PROD<br/>Resolve declared resources and validate<br/>Check drift, save draft, validate, publish and read back"]
    I --> J["Record release and call the PROD test number"]
```

Automatic releases apply **Latest** plus **Dev** in Git-managed DEV, and **Latest** plus **Live** in PROD. For manual runs, each target receives **Latest** plus any checked labels. [Manual label selection and drift checks](docs/setup.md)

## More guides

- [Configuration reference and troubleshooting](docs/setup.md)
- [Use a Webex OAuth 2.0 Integration with GitHub Actions](docs/oauth.md)
- [Cisco Live walkthrough](docs/demo.md)

### Use a Webex OAuth 2.0 Integration with GitHub Actions

See the [OAuth integration guide](docs/oauth.md) for obtaining and rotating access tokens in the workflow.

### Retire a flow from PROD

See [retire a flow from PROD](docs/setup.md#retire-a-flow-from-prod) for moving traffic and removing an old flow after sign-off.

*GitHub screenshots are from GitHub Docs and used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Repository settings](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments), [repository variables](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-variables), and [Run workflow](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow).*
