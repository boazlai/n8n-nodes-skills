"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SkillsHub = void 0;
const n8n_workflow_1 = require("n8n-workflow");
const REGISTRY_PATH = 'skills-registry.json';
function encodeBase64(value) {
    return Buffer.from(value, 'utf8').toString('base64');
}
function decodeBase64(value) {
    return Buffer.from(value.replace(/\n/g, ''), 'base64').toString('utf8');
}
function buildGithubContentsUrl(owner, repoName, filePath) {
    const encodedPath = filePath
        .split('/')
        .filter((segment) => segment.length > 0)
        .map((segment) => encodeURIComponent(segment))
        .join('/');
    return `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/contents/${encodedPath}`;
}
function extractSkillDescription(markdown) {
    const lines = markdown
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0 && line !== '---' && !line.startsWith('```'));
    for (const line of lines) {
        if (!line.startsWith('#')) {
            return line;
        }
    }
    if (lines[0]) {
        return lines[0].replace(/^#+\s*/, '');
    }
    return 'No description provided.';
}
function getSkillNameFromUrl(sourceInput) {
    const url = new URL(sourceInput);
    const segments = url.pathname.split('/').filter((segment) => segment.length > 0);
    const lastSegment = segments.at(-1);
    if (!lastSegment) {
        throw new Error('Unable to determine a skill name from the provided URL.');
    }
    return decodeURIComponent(lastSegment.replace(/\.md$/i, ''));
}
function parseGithubShorthand(sourceInput) {
    var _a;
    const segments = sourceInput.split('/').map((segment) => segment.trim()).filter((segment) => segment.length > 0);
    if (segments.length < 3) {
        throw new Error('GitHub shorthand must use the format owner/repo/skill-folder.');
    }
    const [owner, repoName, ...skillSegments] = segments;
    const skillPath = skillSegments.join('/');
    const skillName = (_a = skillSegments.at(-1)) !== null && _a !== void 0 ? _a : '';
    if (!skillName) {
        throw new Error('GitHub shorthand must include a skill folder name.');
    }
    return { owner, repoName, skillPath, skillName };
}
async function githubRequest(context, itemIndex, options) {
    var _a, _b;
    try {
        return await context.helpers.httpRequestWithAuthentication.call(context, 'githubApi', options);
    }
    catch (error) {
        const statusCode = (_a = error === null || error === void 0 ? void 0 : error.statusCode) !== null && _a !== void 0 ? _a : error === null || error === void 0 ? void 0 : error.httpCode;
        const responseHeaders = (_b = error === null || error === void 0 ? void 0 : error.response) === null || _b === void 0 ? void 0 : _b.headers;
        const rateLimitRemaining = responseHeaders === null || responseHeaders === void 0 ? void 0 : responseHeaders['x-ratelimit-remaining'];
        let message = error.message || 'GitHub request failed.';
        if (statusCode === 403 && rateLimitRemaining === '0') {
            message = 'GitHub API rate limit exceeded. Retry after the limit window resets.';
        }
        throw new n8n_workflow_1.NodeOperationError(context.getNode(), message, { itemIndex });
    }
}
async function getAuthenticatedGithubUser(context, itemIndex) {
    const response = (await githubRequest(context, itemIndex, {
        method: 'GET',
        url: 'https://api.github.com/user',
    }));
    if (!response.login) {
        throw new n8n_workflow_1.NodeOperationError(context.getNode(), 'Unable to resolve the authenticated GitHub user.', {
            itemIndex,
        });
    }
    return response.login;
}
async function getRepositoryContext(context, itemIndex) {
    const staticData = context.getWorkflowStaticData('node');
    const owner = typeof staticData.repoOwner === 'string' ? staticData.repoOwner : '';
    const repoName = typeof staticData.repoName === 'string' ? staticData.repoName : '';
    if (!owner || !repoName) {
        throw new n8n_workflow_1.NodeOperationError(context.getNode(), 'Central repository is not initialized. Run the node once in Initialize Repository mode first.', { itemIndex });
    }
    return { owner, repoName };
}
async function fetchUrlContent(context, itemIndex, url) {
    try {
        const response = await context.helpers.httpRequest({
            method: 'GET',
            url,
            json: false,
        });
        return typeof response === 'string' ? response : JSON.stringify(response);
    }
    catch (error) {
        throw new n8n_workflow_1.NodeOperationError(context.getNode(), error.message || 'Failed to fetch the source URL.', {
            itemIndex,
        });
    }
}
async function resolveInstallSource(context, itemIndex, sourceType) {
    if (sourceType === 'manual_text') {
        const skillName = context.getNodeParameter('manualSkillName', itemIndex, '').trim();
        const markdown = context.getNodeParameter('manualSkillContent', itemIndex, '');
        if (!skillName) {
            throw new n8n_workflow_1.NodeOperationError(context.getNode(), 'Manual Skill Name is required.', { itemIndex });
        }
        return {
            skillName,
            markdown,
            description: extractSkillDescription(markdown),
        };
    }
    const sourceInput = context.getNodeParameter('sourceInput', itemIndex, '').trim();
    if (!sourceInput) {
        throw new n8n_workflow_1.NodeOperationError(context.getNode(), 'Source Input is required.', { itemIndex });
    }
    if (sourceType === 'github_shorthand') {
        const { owner, repoName, skillPath, skillName } = parseGithubShorthand(sourceInput);
        const markdown = (await githubRequest(context, itemIndex, {
            method: 'GET',
            url: buildGithubContentsUrl(owner, repoName, `${skillPath}/skill.md`),
            headers: {
                Accept: 'application/vnd.github.v3.raw',
            },
            json: false,
        }));
        return {
            skillName,
            markdown,
            description: extractSkillDescription(markdown),
        };
    }
    const markdown = await fetchUrlContent(context, itemIndex, sourceInput);
    return {
        skillName: getSkillNameFromUrl(sourceInput),
        markdown,
        description: extractSkillDescription(markdown),
    };
}
async function getRegistryFile(context, itemIndex, owner, repoName) {
    const response = (await githubRequest(context, itemIndex, {
        method: 'GET',
        url: buildGithubContentsUrl(owner, repoName, REGISTRY_PATH),
    }));
    const rawContent = response.content ? decodeBase64(response.content) : '[]';
    const parsedContent = JSON.parse(rawContent);
    return {
        entries: parsedContent,
        sha: response.sha,
    };
}
class SkillsHub {
    constructor() {
        this.description = {
            displayName: 'Skills Hub',
            name: 'skillsHub',
            icon: { light: 'file:icon.svg', dark: 'file:icon.dark.svg' },
            group: ['transform'],
            version: 1,
            description: 'Routes skill markdown into a central GitHub repository and exposes it to AI agents',
            defaults: {
                name: 'Skills Hub',
            },
            inputs: [n8n_workflow_1.NodeConnectionType.Main],
            outputs: [n8n_workflow_1.NodeConnectionType.Main],
            usableAsTool: true,
            credentials: [
                {
                    name: 'githubApi',
                    required: true,
                },
            ],
            properties: [
                {
                    displayName: 'Operation Mode',
                    name: 'operation',
                    type: 'options',
                    default: 'init',
                    options: [
                        {
                            name: 'Initialize Repository',
                            value: 'init',
                        },
                        {
                            name: 'Install Skill',
                            value: 'install',
                        },
                        {
                            name: 'AI Tool Mode',
                            value: 'ai_mode',
                        },
                    ],
                },
                {
                    displayName: 'Repository Name',
                    name: 'repoName',
                    type: 'string',
                    default: '',
                    displayOptions: {
                        show: {
                            operation: ['init'],
                        },
                    },
                },
                {
                    displayName: 'Source Type',
                    name: 'sourceType',
                    type: 'options',
                    default: 'url',
                    options: [
                        {
                            name: 'URL',
                            value: 'url',
                        },
                        {
                            name: 'GitHub Shorthand',
                            value: 'github_shorthand',
                        },
                        {
                            name: 'Manual Text',
                            value: 'manual_text',
                        },
                    ],
                    displayOptions: {
                        show: {
                            operation: ['install'],
                        },
                    },
                },
                {
                    displayName: 'Source Input',
                    name: 'sourceInput',
                    type: 'string',
                    default: '',
                    description: 'The URL or GitHub shorthand for the skill source',
                    displayOptions: {
                        show: {
                            operation: ['install'],
                            sourceType: ['url', 'github_shorthand'],
                        },
                    },
                },
                {
                    displayName: 'Manual Skill Name',
                    name: 'manualSkillName',
                    type: 'string',
                    default: '',
                    displayOptions: {
                        show: {
                            operation: ['install'],
                            sourceType: ['manual_text'],
                        },
                    },
                },
                {
                    displayName: 'Manual Skill Content',
                    name: 'manualSkillContent',
                    type: 'string',
                    typeOptions: {
                        alwaysOpenEditWindow: true,
                    },
                    default: '',
                    displayOptions: {
                        show: {
                            operation: ['install'],
                            sourceType: ['manual_text'],
                        },
                    },
                },
                {
                    displayName: 'AI Action',
                    name: 'aiAction',
                    type: 'options',
                    default: 'get_registry',
                    options: [
                        {
                            name: 'Get Registry',
                            value: 'get_registry',
                        },
                        {
                            name: 'Read Skill',
                            value: 'read_skill',
                        },
                    ],
                    displayOptions: {
                        show: {
                            operation: ['ai_mode'],
                        },
                    },
                },
                {
                    displayName: 'Skill Name',
                    name: 'skillName',
                    type: 'string',
                    default: '',
                    description: 'The exact name of the skill to read. Required if action is read_skill.',
                    displayOptions: {
                        show: {
                            operation: ['ai_mode'],
                            aiAction: ['read_skill'],
                        },
                    },
                },
            ],
        };
    }
    async execute() {
        const items = this.getInputData();
        const itemCount = items.length || 1;
        const returnData = [];
        for (let itemIndex = 0; itemIndex < itemCount; itemIndex++) {
            try {
                const operation = this.getNodeParameter('operation', itemIndex);
                if (operation === 'init') {
                    const repoName = this.getNodeParameter('repoName', itemIndex, '').trim();
                    if (!repoName) {
                        throw new n8n_workflow_1.NodeOperationError(this.getNode(), 'Repository Name is required.', { itemIndex });
                    }
                    const owner = await getAuthenticatedGithubUser(this, itemIndex);
                    await githubRequest(this, itemIndex, {
                        method: 'PUT',
                        url: buildGithubContentsUrl(owner, repoName, REGISTRY_PATH),
                        body: {
                            message: 'Initialize skills registry',
                            content: encodeBase64('[]'),
                        },
                    });
                    const staticData = this.getWorkflowStaticData('node');
                    staticData.repoOwner = owner;
                    staticData.repoName = repoName;
                    returnData.push({
                        json: {
                            response: `Initialized ${owner}/${repoName} with ${REGISTRY_PATH}.`,
                        },
                    });
                    continue;
                }
                const { owner, repoName } = await getRepositoryContext(this, itemIndex);
                if (operation === 'install') {
                    const sourceType = this.getNodeParameter('sourceType', itemIndex);
                    const { skillName, markdown, description } = await resolveInstallSource(this, itemIndex, sourceType);
                    await githubRequest(this, itemIndex, {
                        method: 'PUT',
                        url: buildGithubContentsUrl(owner, repoName, `${skillName}/skill.md`),
                        body: {
                            message: `Install skill ${skillName}`,
                            content: encodeBase64(markdown),
                        },
                    });
                    const registry = await getRegistryFile(this, itemIndex, owner, repoName);
                    const nextEntries = registry.entries.filter((entry) => entry.name !== skillName);
                    nextEntries.push({ name: skillName, description });
                    await githubRequest(this, itemIndex, {
                        method: 'PUT',
                        url: buildGithubContentsUrl(owner, repoName, REGISTRY_PATH),
                        body: {
                            message: `Update skills registry for ${skillName}`,
                            content: encodeBase64(JSON.stringify(nextEntries, null, 2)),
                            sha: registry.sha,
                        },
                    });
                    returnData.push({
                        json: {
                            response: {
                                skillName,
                                description,
                                repository: `${owner}/${repoName}`,
                                path: `${skillName}/skill.md`,
                            },
                        },
                    });
                    continue;
                }
                const aiAction = this.getNodeParameter('aiAction', itemIndex);
                if (aiAction === 'get_registry') {
                    const registryText = (await githubRequest(this, itemIndex, {
                        method: 'GET',
                        url: buildGithubContentsUrl(owner, repoName, REGISTRY_PATH),
                        headers: {
                            Accept: 'application/vnd.github.v3.raw',
                        },
                        json: false,
                    }));
                    returnData.push({
                        json: {
                            response: registryText,
                        },
                    });
                    continue;
                }
                const skillName = this.getNodeParameter('skillName', itemIndex, '').trim();
                if (!skillName) {
                    throw new n8n_workflow_1.NodeOperationError(this.getNode(), 'Skill Name is required when AI Action is read_skill.', {
                        itemIndex,
                    });
                }
                const skillMarkdown = (await githubRequest(this, itemIndex, {
                    method: 'GET',
                    url: buildGithubContentsUrl(owner, repoName, `${skillName}/skill.md`),
                    headers: {
                        Accept: 'application/vnd.github.v3.raw',
                    },
                    json: false,
                }));
                returnData.push({
                    json: {
                        response: skillMarkdown,
                    },
                });
            }
            catch (error) {
                if (this.continueOnFail()) {
                    returnData.push({
                        json: {
                            error: error.message,
                        },
                        pairedItem: itemIndex,
                    });
                    continue;
                }
                if (error.context) {
                    error.context.itemIndex = itemIndex;
                    throw error;
                }
                throw new n8n_workflow_1.NodeOperationError(this.getNode(), error, { itemIndex });
            }
        }
        return [returnData];
    }
}
exports.SkillsHub = SkillsHub;
//# sourceMappingURL=SkillsHub.node.js.map