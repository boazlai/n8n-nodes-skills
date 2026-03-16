# n8n-nodes-skills

This is an n8n community node that adds a `Skills Hub` node to n8n workflows.

The node initializes a central GitHub-backed skills registry, installs markdown skills from supported sources, and exposes those skills to n8n AI Agents as a tool.

[n8n](https://n8n.io/) is a [fair-code licensed](https://docs.n8n.io/sustainable-use-license/) workflow automation platform.

[Installation](#installation)
[Operations](#operations)
[Credentials](#credentials)
[Compatibility](#compatibility)
[Usage](#usage)
[Resources](#resources)
[Version history](#version-history)

## Installation

Follow the [installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) in the n8n community nodes documentation.

## Operations

The node supports three operation modes:

- `Initialize Repository`: Creates `skills-registry.json` in the authenticated GitHub user's target repository and stores that repository as the node's central source of truth.
- `Install Skill`: Fetches or accepts markdown content, writes it to `{skillName}/skill.md`, and updates `skills-registry.json`.
- `AI Tool Mode`: Returns the raw registry JSON or the raw markdown for a single installed skill.

## Credentials

Use n8n's built-in `GitHub API` credential. The node calls GitHub exclusively through `httpRequestWithAuthentication(..., 'githubApi', ...)` for repository operations.

The authenticated GitHub user must have permission to read source repositories when using GitHub shorthand and write access to the central repository used by the node.

## Compatibility

Built against the standard n8n community node starter package and the `n8n-workflow` peer dependency declared in this repository.

## Usage

Run `Initialize Repository` once before using `Install Skill` or `AI Tool Mode`. The node stores the selected central repository in workflow static data so later executions can keep using the same repository without adding extra parameters beyond the spec.

## Resources

- [n8n community nodes documentation](https://docs.n8n.io/integrations/#community-nodes)
- [GitHub REST API contents endpoints](https://docs.github.com/en/rest/repos/contents)

## Version history

Initial implementation of the Skills Hub node.
