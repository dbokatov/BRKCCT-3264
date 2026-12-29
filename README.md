# Cisco Live Webex Contact Center Flow Designer Demos

> [!WARNING]
> This Flow CI/CD automation example **is an unofficial community project. It is not a Cisco product** and is not supported by Cisco, Cisco TAC, or the authors. It comes with no warranty of any kind and no service-level commitment. There is no commitment to fix bugs or respond to issues.
>
> The example shows how customers can automate flow releases across multiple Webex Contact Center organizations or environments.

Sample flows and playbooks for the Cisco Live Flow Designer session.

## Demos

| Demo | What it shows |
| --- | --- |
| [Webex CC Flow CI/CD](wxcc-flows-ci-cd/) | Review a Flow Designer or JSON change in GitHub, verify it in DEV, and promote the same reviewed flow to PROD after approval. |

- [Get started](wxcc-flows-ci-cd/README.md#get-started) for the files to copy, GitHub variables and secrets, and first DEV and PROD test.
- [Test or add a flow](wxcc-flows-ci-cd/README.md#test-or-add-a-flow) to open a PR manually or use the Python exporter with a before-and-after diagram.
- [See the detailed workflow](wxcc-flows-ci-cd/README.md#detailed-workflow) for the path from PR checks to PROD approval.
- [Configure automatic token refresh](wxcc-flows-ci-cd/docs/oauth.md) when you are ready to use a Webex OAuth 2.0 integration.

## Playbooks

| Playbook | What it shows |
| --- | --- |
| [Send an IVR error card from Flow Designer](playbooks/ivr-error-card-from-flow/) | Post a Webex Adaptive Card from a flow error path and optionally link to the affected call in Flow Designer. |
| [Send an IVR error card from a webhook](playbooks/ivr-error-card-from-webhook/) | Register a `flow:error` subscription and use the Node.js listener to post the card with the event's debug link. |
