import * as fs from 'fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { createHash } from 'node:crypto';
import { getHudPluginDir } from './claude-config-dir.js';
const TRANSCRIPT_CACHE_VERSION = 9;
// Hard cap on the advisor model ID captured from the transcript. Real Claude
// model IDs (e.g. "claude-haiku-4-5-20251001") fit comfortably under this; the
// cap exists to prevent a malformed transcript from persisting an oversized
// string through the JSON cache and onto every statusline refresh.
const ADVISOR_MODEL_MAX_LEN = 64;
// volchan-code: a session closed under a background agent records no end. One that wrote nothing for this long is gone.
const AGENT_SILENCE_MS = 2 * 60 * 60 * 1000;
let createReadStreamImpl = fs.createReadStream;
// volchan-code: only \n ends a line. readline of a recent Node also ends one at U+2028 and U+2029, which JSON leaves as they are.
async function* linesOf(stream) {
    let rest = '';
    for await (const chunk of stream.setEncoding('utf8')) {
        if (!chunk.includes('\n')) {
            rest += chunk;
            continue;
        }
        const lines = (rest + chunk).split('\n');
        rest = lines.pop();
        yield* lines;
    }
    if (rest)
        yield rest;
}
function normalizeTokenCount(value) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        return 0;
    }
    return Math.max(0, Math.trunc(value));
}
function normalizeSessionTokens(tokens) {
    if (!tokens || typeof tokens !== 'object') {
        return undefined;
    }
    const raw = tokens;
    return {
        inputTokens: normalizeTokenCount(raw.inputTokens),
        outputTokens: normalizeTokenCount(raw.outputTokens),
        cacheCreationTokens: normalizeTokenCount(raw.cacheCreationTokens),
        cacheReadTokens: normalizeTokenCount(raw.cacheReadTokens),
    };
}
function getTranscriptCachePath(transcriptPath, homeDir) {
    const hash = createHash('sha256').update(path.resolve(transcriptPath)).digest('hex');
    return path.join(getHudPluginDir(homeDir), 'transcript-cache', `${hash}.json`);
}
function canonicalizeTranscriptPath(transcriptPath) {
    try {
        return fs.realpathSync(transcriptPath);
    }
    catch {
        return null;
    }
}
function readTranscriptFileState(transcriptPath) {
    try {
        const stat = fs.statSync(transcriptPath);
        if (!stat.isFile()) {
            return null;
        }
        return {
            mtimeMs: stat.mtimeMs,
            size: stat.size,
        };
    }
    catch {
        return null;
    }
}
function serializeTranscriptData(data) {
    return {
        tools: data.tools.map((tool) => ({
            ...tool,
            startTime: tool.startTime.toISOString(),
            endTime: tool.endTime?.toISOString(),
        })),
        agents: data.agents.map((agent) => ({
            ...agent,
            startTime: agent.startTime.toISOString(),
            endTime: agent.endTime?.toISOString(),
        })),
        todos: data.todos.map((todo) => ({ ...todo })),
        sessionStart: data.sessionStart?.toISOString(),
        sessionName: data.sessionName,
        lastAssistantResponseAt: data.lastAssistantResponseAt?.toISOString(),
        sessionTokens: data.sessionTokens,
        lastCompactBoundaryAt: data.lastCompactBoundaryAt?.toISOString(),
        lastCompactPostTokens: data.lastCompactPostTokens,
        advisorModel: data.advisorModel,
    };
}
function deserializeTranscriptData(data) {
    return {
        tools: data.tools.map((tool) => ({
            ...tool,
            startTime: new Date(tool.startTime),
            endTime: tool.endTime ? new Date(tool.endTime) : undefined,
        })),
        agents: data.agents.map((agent) => ({
            ...agent,
            startTime: new Date(agent.startTime),
            endTime: agent.endTime ? new Date(agent.endTime) : undefined,
        })),
        todos: data.todos.map((todo) => ({ ...todo })),
        sessionStart: data.sessionStart ? new Date(data.sessionStart) : undefined,
        sessionName: data.sessionName,
        lastAssistantResponseAt: data.lastAssistantResponseAt ? new Date(data.lastAssistantResponseAt) : undefined,
        sessionTokens: normalizeSessionTokens(data.sessionTokens),
        lastCompactBoundaryAt: data.lastCompactBoundaryAt ? new Date(data.lastCompactBoundaryAt) : undefined,
        lastCompactPostTokens: typeof data.lastCompactPostTokens === 'number' ? data.lastCompactPostTokens : undefined,
        advisorModel: typeof data.advisorModel === 'string' && data.advisorModel.length > 0
            ? data.advisorModel.slice(0, ADVISOR_MODEL_MAX_LEN)
            : undefined,
    };
}
function readTranscriptCache(transcriptPath, state) {
    try {
        const cachePath = getTranscriptCachePath(transcriptPath, os.homedir());
        const raw = fs.readFileSync(cachePath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed.version !== TRANSCRIPT_CACHE_VERSION
            || !parsed.data
            || !parsed.transcriptPath
            || parsed.transcriptPath !== path.resolve(transcriptPath)
            || parsed.transcriptState?.mtimeMs !== state.mtimeMs
            || parsed.transcriptState?.size !== state.size) {
            return null;
        }
        return deserializeTranscriptData(parsed.data);
    }
    catch {
        return null;
    }
}
function writeTranscriptCache(transcriptPath, state, data) {
    try {
        const cachePath = getTranscriptCachePath(transcriptPath, os.homedir());
        fs.mkdirSync(path.dirname(cachePath), { recursive: true });
        const payload = {
            version: TRANSCRIPT_CACHE_VERSION,
            transcriptPath: path.resolve(transcriptPath),
            transcriptState: state,
            data: serializeTranscriptData(data),
        };
        fs.writeFileSync(cachePath, JSON.stringify(payload), { encoding: 'utf8', mode: 0o600 });
        fs.chmodSync(cachePath, 0o600); // volchan-code: an older cache becomes private too
    }
    catch {
        // Cache failures are non-fatal; fall back to fresh parsing next time.
    }
}
export async function parseTranscript(transcriptPath) {
    const result = {
        tools: [],
        agents: [],
        todos: [],
    };
    if (!transcriptPath || !fs.existsSync(transcriptPath)) {
        return result;
    }
    const canonicalTranscriptPath = canonicalizeTranscriptPath(transcriptPath);
    if (!canonicalTranscriptPath) {
        return result;
    }
    const transcriptState = readTranscriptFileState(canonicalTranscriptPath);
    if (!transcriptState) {
        return result;
    }
    const cached = readTranscriptCache(canonicalTranscriptPath, transcriptState);
    if (cached) {
        return dropSilentAgents(cached, canonicalTranscriptPath);
    }
    const toolMap = new Map();
    const agentMap = new Map();
    let latestTodos = [];
    const taskIdToIndex = new Map();
    let latestSlug;
    let customTitle;
    let latestAdvisorModel;
    let lastCompactBoundaryAt;
    let lastCompactPostTokens;
    const sessionTokens = {
        inputTokens: 0,
        outputTokens: 0,
        cacheCreationTokens: 0,
        cacheReadTokens: 0,
    };
    let lastUsageKey;
    let parsedCleanly = false;
    try {
        const fileStream = createReadStreamImpl(canonicalTranscriptPath);
        for await (const line of linesOf(fileStream)) {
            if (!line.trim()) {
                lastUsageKey = undefined;
                continue;
            }
            try {
                const entry = JSON.parse(line);
                if (entry.type === 'custom-title' && typeof entry.customTitle === 'string') {
                    customTitle = entry.customTitle;
                }
                else if (typeof entry.slug === 'string') {
                    latestSlug = entry.slug;
                }
                // Capture the advisor model from the top-level `advisorModel` field.
                // Claude Code stamps this onto every *assistant* record after `/advisor`
                // is set, so we restrict to that record type (matching the documented
                // source) and the most recent occurrence reflects the current choice.
                // Length is hard-capped so a malformed transcript cannot persist an
                // unbounded value through the cache layer.
                if (entry.type === 'assistant'
                    && typeof entry.advisorModel === 'string'
                    && entry.advisorModel.length > 0) {
                    latestAdvisorModel = entry.advisorModel.slice(0, ADVISOR_MODEL_MAX_LEN);
                }
                // Accumulate token usage from assistant messages.
                // Claude Code can write the same API response to the transcript 2-3 times
                // consecutively (dual-logging). Skip consecutive duplicates to avoid inflating counts.
                if (entry.type === 'assistant' && entry.message?.usage) {
                    const usage = entry.message.usage;
                    const key = `${usage.input_tokens}|${usage.output_tokens}|${usage.cache_creation_input_tokens}|${usage.cache_read_input_tokens}`;
                    if (key !== lastUsageKey) {
                        sessionTokens.inputTokens += normalizeTokenCount(usage.input_tokens);
                        sessionTokens.outputTokens += normalizeTokenCount(usage.output_tokens);
                        sessionTokens.cacheCreationTokens += normalizeTokenCount(usage.cache_creation_input_tokens);
                        sessionTokens.cacheReadTokens += normalizeTokenCount(usage.cache_read_input_tokens);
                    }
                    lastUsageKey = key;
                }
                else {
                    lastUsageKey = undefined;
                }
                // Track Claude Code's compact_boundary marker. Both manual (/compact)
                // and auto compaction emit this system entry with compactMetadata; we
                // take the most recent one's timestamp so callers can distinguish a
                // legitimate post-compact zero frame from a transient stdin glitch.
                if (entry.type === 'system' && entry.subtype === 'compact_boundary') {
                    const ts = entry.timestamp ? new Date(entry.timestamp) : null;
                    if (ts && !Number.isNaN(ts.getTime())) {
                        if (!lastCompactBoundaryAt || ts.getTime() > lastCompactBoundaryAt.getTime()) {
                            lastCompactBoundaryAt = ts;
                            const post = entry.compactMetadata?.postTokens;
                            lastCompactPostTokens = typeof post === 'number' && Number.isFinite(post) && post >= 0
                                ? Math.trunc(post)
                                : undefined;
                        }
                    }
                }
                processEntry(entry, toolMap, agentMap, taskIdToIndex, latestTodos, result);
            }
            catch {
                lastUsageKey = undefined;
                // Skip malformed lines
            }
        }
        parsedCleanly = true;
    }
    catch {
        // Return partial results on error
    }
    for (const agent of agentMap.values()) {
        if (agent.status === 'running' && agent.endTime) {
            agent.status = 'completed';
        }
    }
    result.tools = Array.from(toolMap.values()).slice(-20);
    result.agents = Array.from(agentMap.values()).slice(-10);
    result.todos = latestTodos;
    result.sessionName = customTitle ?? latestSlug;
    result.sessionTokens = sessionTokens;
    result.lastCompactBoundaryAt = lastCompactBoundaryAt;
    result.lastCompactPostTokens = lastCompactPostTokens;
    result.advisorModel = latestAdvisorModel;
    if (parsedCleanly) {
        writeTranscriptCache(canonicalTranscriptPath, transcriptState, result);
    }
    return dropSilentAgents(result, canonicalTranscriptPath);
}
// volchan-code: depends on the clock, so it is applied to what is returned, never to what is cached.
function dropSilentAgents(data, transcriptPath) {
    const subagents = path.join(transcriptPath.replace(/\.jsonl$/, ''), 'subagents');
    data.agents = data.agents.filter((agent) => {
        if (agent.status !== 'running' || !agent.background) {
            return true;
        }
        let lastSign = agent.startTime.getTime();
        if (/^[\w-]+$/.test(agent.agentId ?? '')) {
            const written = readTranscriptFileState(path.join(subagents, `agent-${agent.agentId}.jsonl`));
            lastSign = Math.max(lastSign, written?.mtimeMs ?? 0);
        }
        return Date.now() - lastSign < AGENT_SILENCE_MS;
    });
    return data;
}
export function _setCreateReadStreamForTests(impl) {
    createReadStreamImpl = impl ?? fs.createReadStream;
}
// volchan-code: the end of a background agent, its own or of the run a SendMessage started again. A later copy of the
// notification of an earlier run carries the id of an earlier call.
function endNotifiedAgent(entry, timestamp, agentMap) {
    let text;
    if (entry.type === 'queue-operation' && entry.operation === 'enqueue') {
        text = entry.content;
    }
    else if (entry.attachment?.commandMode === 'task-notification') {
        text = entry.attachment.prompt;
    }
    else if (entry.origin?.kind === 'task-notification') {
        text = entry.message?.content;
    }
    if (typeof text !== 'string')
        return;
    // Only the head: the rest is the agent's own text, which can quote these tags.
    const [, taskId, toolUseId] = text.match(/^<task-notification>\s*<task-id>([^<]+)<\/task-id>(?:\s*<tool-use-id>([^<]+)<\/tool-use-id>)?/) ?? [];
    const agent = findAgent(agentMap, taskId) ?? agentMap.get(toolUseId);
    if (agent && (!toolUseId || toolUseId === (agent.runId ?? agent.id))) {
        agent.endTime ?? (agent.endTime = timestamp);
    }
}
function findAgent(agentMap, agentId) {
    return agentId ? Array.from(agentMap.values()).find((agent) => agent.agentId === agentId) : undefined;
}
// volchan-code: what a result says about agents, whether the call was Agent, SendMessage or TaskStop.
function trackAgents(block, outcome, timestamp, agentMap) {
    const called = agentMap.get(block.tool_use_id);
    if (called) {
        called.agentId = outcome?.agentId;
        if (outcome?.status === 'async_launched') {
            called.background = true;
        }
        else if (!called.background || block.is_error) {
            called.endTime = timestamp;
        }
    }
    const resumed = findAgent(agentMap, outcome?.resumedAgentId);
    if (resumed) {
        // Last again: only the most recent agents are kept.
        agentMap.delete(resumed.id);
        agentMap.set(resumed.id, {
            ...resumed, background: true, runId: block.tool_use_id, startTime: timestamp, endTime: undefined,
        });
    }
    const stopped = findAgent(agentMap, outcome?.task_id);
    if (stopped) {
        stopped.endTime ?? (stopped.endTime = timestamp);
    }
}
function processEntry(entry, toolMap, agentMap, taskIdToIndex, latestTodos, result) {
    const timestamp = entry.timestamp ? new Date(entry.timestamp) : new Date();
    const hasValidTimestamp = !Number.isNaN(timestamp.getTime());
    if (!result.sessionStart && entry.timestamp && hasValidTimestamp) {
        result.sessionStart = timestamp;
    }
    if (entry.type === 'assistant' && entry.timestamp && hasValidTimestamp) {
        result.lastAssistantResponseAt = timestamp;
    }
    endNotifiedAgent(entry, timestamp, agentMap);
    // volchan-code: an api-request-blob entry repeats earlier calls and results, without their time.
    if (entry.type !== 'assistant' && entry.type !== 'user')
        return;
    const content = entry.message?.content;
    if (!content || !Array.isArray(content))
        return;
    for (const block of content) {
        if (block.type === 'tool_use' && block.id && block.name) {
            const toolEntry = {
                id: block.id,
                name: block.name,
                target: extractTarget(block.name, block.input),
                status: 'running',
                startTime: timestamp,
            };
            if (block.name === 'Task' || block.name === 'Agent') {
                const input = block.input;
                const agentEntry = {
                    id: block.id,
                    type: input?.subagent_type ?? 'agent',
                    model: input?.model ?? undefined,
                    description: input?.description ?? undefined,
                    status: 'running',
                    startTime: timestamp,
                    background: input?.run_in_background === true,
                };
                agentMap.set(block.id, agentEntry);
            }
            else if (block.name === 'TodoWrite') {
                const input = block.input;
                if (input?.todos && Array.isArray(input.todos)) {
                    // Build a FIFO queue of taskIds per content string, ordered by the
                    // old array position. Two todos that share the same content must
                    // each get their own taskId back after the rebuild, so we cannot
                    // collapse duplicates to one index.
                    const contentToTaskIds = new Map();
                    const taskIdsByOldIndex = [];
                    for (const [taskId, idx] of taskIdToIndex) {
                        if (idx < latestTodos.length) {
                            taskIdsByOldIndex.push([idx, taskId]);
                        }
                    }
                    taskIdsByOldIndex.sort((a, b) => a[0] - b[0]);
                    for (const [idx, taskId] of taskIdsByOldIndex) {
                        const content = latestTodos[idx].content;
                        const ids = contentToTaskIds.get(content) ?? [];
                        ids.push(taskId);
                        contentToTaskIds.set(content, ids);
                    }
                    latestTodos.length = 0;
                    taskIdToIndex.clear();
                    latestTodos.push(...input.todos);
                    // Consume one queued taskId per new todo that matches by content,
                    // so duplicate-content items still each get their own taskId.
                    for (let i = 0; i < latestTodos.length; i++) {
                        const ids = contentToTaskIds.get(latestTodos[i].content);
                        if (ids && ids.length > 0) {
                            const taskId = ids.shift();
                            taskIdToIndex.set(taskId, i);
                            if (ids.length === 0) {
                                contentToTaskIds.delete(latestTodos[i].content);
                            }
                        }
                    }
                }
            }
            else if (block.name === 'TaskCreate') {
                const input = block.input;
                const subject = typeof input?.subject === 'string' ? input.subject : '';
                const description = typeof input?.description === 'string' ? input.description : '';
                const content = subject || description || 'Untitled task';
                const status = normalizeTaskStatus(input?.status) ?? 'pending';
                latestTodos.push({ content, status });
                const rawTaskId = input?.taskId;
                const taskId = typeof rawTaskId === 'string' || typeof rawTaskId === 'number'
                    ? String(rawTaskId)
                    : block.id;
                if (taskId) {
                    taskIdToIndex.set(taskId, latestTodos.length - 1);
                }
            }
            else if (block.name === 'TaskUpdate') {
                const input = block.input;
                const index = resolveTaskIndex(input?.taskId, taskIdToIndex, latestTodos);
                if (index !== null) {
                    const status = normalizeTaskStatus(input?.status);
                    if (status) {
                        latestTodos[index].status = status;
                    }
                    const subject = typeof input?.subject === 'string' ? input.subject : '';
                    const description = typeof input?.description === 'string' ? input.description : '';
                    const content = subject || description;
                    if (content) {
                        latestTodos[index].content = content;
                    }
                }
            }
            else {
                toolMap.set(block.id, toolEntry);
            }
        }
        if (block.type === 'tool_result' && block.tool_use_id) {
            const tool = toolMap.get(block.tool_use_id);
            if (tool) {
                tool.status = block.is_error ? 'error' : 'completed';
                tool.endTime = timestamp;
            }
            trackAgents(block, entry.toolUseResult, timestamp, agentMap);
        }
    }
}
function extractTarget(toolName, input) {
    if (!input)
        return undefined;
    switch (toolName) {
        case 'Read':
        case 'Write':
        case 'Edit':
            return input.file_path ?? input.path;
        case 'Glob':
            return input.pattern;
        case 'Grep':
            return input.pattern;
        case 'Skill':
            return typeof input.skill === 'string' && input.skill.trim().length > 0
                ? input.skill
                : undefined;
        case 'Bash':
            const cmd = input.command;
            return cmd?.slice(0, 30) + (cmd?.length > 30 ? '...' : '');
    }
    return undefined;
}
function resolveTaskIndex(taskId, taskIdToIndex, latestTodos) {
    if (typeof taskId === 'string' || typeof taskId === 'number') {
        const key = String(taskId);
        const mapped = taskIdToIndex.get(key);
        if (typeof mapped === 'number') {
            return mapped;
        }
        if (/^\d+$/.test(key)) {
            const numericIndex = Number.parseInt(key, 10) - 1;
            if (numericIndex >= 0 && numericIndex < latestTodos.length) {
                return numericIndex;
            }
        }
    }
    return null;
}
function normalizeTaskStatus(status) {
    if (typeof status !== 'string')
        return null;
    switch (status) {
        case 'pending':
        case 'not_started':
            return 'pending';
        case 'in_progress':
        case 'running':
            return 'in_progress';
        case 'completed':
        case 'complete':
        case 'done':
            return 'completed';
        default:
            return null;
    }
}
//# sourceMappingURL=transcript.js.map