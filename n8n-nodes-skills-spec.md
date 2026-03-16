# n8n Skills Hub Custom Node - Build Instructions

## Overview
This custom node acts as a package manager and context router for an n8n AI Agent. It has three distinct modes controlled by the `Operation Mode` parameter. Two modes are for human administrators to set up and manage skills. One mode is strictly for the AI Agent to fetch those skills during a chat execution.

The node relies entirely on GitHub's REST API. It never executes code locally. It only moves text files.

## Core Architecture
The node must maintain a single source of truth in the central GitHub repository: a file named `skills-registry.json`. 

Example of the registry structure you will be managing:
`[ { "name": "hku-moodle-agent", "description": "Fetches course materials..." }, { "name": "word-writing-assistant", "description": "Formats docx outputs..." } ]`

## Step 1: Define the Node Properties
Set up the `INodeTypeDescription`. You must include `usableAsTool: true` at the root of the description object. Without this, the AI cannot connect to it.

Create a parameter named `operation` (Type: `options`). It must have three values:
* `init`: Initialize Repository
* `install`: Install Skill
* `ai_mode`: AI Tool Mode

Use n8n's `displayOptions` to show/hide the following parameters based on the chosen `operation`:

**Properties for 'init' Mode:**
* `repoName` (string): The name of the target GitHub repository.

**Properties for 'install' Mode:**
* `sourceType` (options): Values should be `url`, `github_shorthand`, and `manual_text`.
* `sourceInput` (string): The URL or shorthand (e.g., `resumx/skills/react-expert`). Shown if `sourceType` is not manual.
* `manualSkillName` (string): The name of the folder to create. Shown only if `manual_text`.
* `manualSkillContent` (string, typeOptions: `alwaysOpenEditWindow`): The raw markdown text. Shown only if `manual_text`.

**Properties for 'ai_mode' Mode (The AI Schema):**
* `aiAction` (options): Values must be `get_registry` and `read_skill`. 
* `skillName` (string): Description must read "The exact name of the skill to read. Required if action is read_skill." Show only if `aiAction` is `read_skill`.

## Step 2: Implement the Execution Logic
Inside the `execute` function, you will use a standard `if/else` block based on the `operation` parameter. All GitHub calls must use `this.helpers.httpRequestWithAuthentication.call(this, 'githubApi', options)`.

**Logic for 'init':**
1. Make a `PUT` request to `https://api.github.com/repos/{user}/{repoName}/contents/skills-registry.json`.
2. The payload `content` must be a Base64 encoded string of an empty JSON array `[]`.

**Logic for 'install':**
1. Determine the source based on `sourceType`.
2. If `manual_text`, take the `manualSkillContent` and Base64 encode it.
3. If `github_shorthand` (e.g., `owner/repo/skillname`), make a `GET` request to `https://api.github.com/repos/owner/repo/contents/skillname/skill.md`. Add the header `Accept: application/vnd.github.v3.raw` to get plain text.
4. Make a `PUT` request to your central repo to save the fetched/manual markdown into `{skillName}/skill.md`.
5. Make a `GET` request to fetch the current `skills-registry.json` and its `sha` hash.
6. Parse the registry, append the new skill's name and description, Base64 encode the updated JSON, and make a `PUT` request using the `sha` to update the file.

**Logic for 'ai_mode':**
1. Read the `aiAction` parameter provided by the LLM.
2. If `get_registry`, execute a `GET` to `skills-registry.json`. Use the `Accept: application/vnd.github.v3.raw` header. Return the raw text string in the node output.
3. If `read_skill`, take the `skillName` parameter provided by the LLM. Execute a `GET` to `{skillName}/skill.md` using the raw text header. Return the raw markdown string in the node output.

## Step 3: Security and Formatting Constraints
* Never use the `child_process` module.
* Always handle API rate limits gracefully by wrapping GitHub calls in `try/catch` blocks and returning clear error messages to the n8n UI if a request fails.
* Ensure the node outputs standard n8n JSON format: `return [[{ json: { response: yourData } }]];`