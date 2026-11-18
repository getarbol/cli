/**
 * An organization's own servers (its `custom` connections in Arbol Account), through the Arbol API:
 *
 * - `POST /v1/connections/{connectionId}/mcp`: the connection's MCP endpoint, whose `tools/list` names
 *   the tools exactly as the API runs them;
 * - `POST /v1/connections/{connectionId}/tools/{tool}`: one tool over REST, its arguments as the JSON
 *   body, answered as MCP hands a result over (`content`, and `isError` for a refusal).
 *
 * Both routes admit a person's login only: the API refuses an API key there, so the CLI never sends
 * one (`src/index.ts`). Every request is sent once, never retried, with no redirect followed and a
 * bounded answer and time. No `@arbol-ai/sdk` method serves them: they are the API's own routes, not
 * a service's operations.
 */

/** The command word: `arbol connections tools list|run …`. */
export const CONNECTIONS = 'connections';

/** The flag only these commands take, for a tool's arguments written inline. */
export const CONNECTION_FLAGS = { arguments: { type: 'string' } } as const;

export const CONNECTIONS_HELP = `An organization's own servers: the custom connections in Arbol Account, through the Arbol API.

Usage
  arbol connections tools list <connectionId>
      The connection's tools: name, description, input schema and whether it only reads.
  arbol connections tools run <connectionId> <tool> [--arguments <json> | --input <file|->]
      Run one tool with a JSON object of arguments, and print the server's answer.

Flags
  --arguments <json>    The tool's arguments, inline: --arguments '{"documentNumber":"123"}'
  --input <file|->      The tool's arguments from a JSON file (- reads stdin)
  --profile <name>      The login profile to use (default: ARBOL_PROFILE, then the default)
  --dry-run             Show the request without sending it

These routes take a person's login (arbol auth login) with access to the organization's connections
(account:connections:read, write or operate). The API does not accept API keys here, so an API key
profile, --api-key-stdin and ARBOL_API_KEY are refused before anything is sent. A run is sent once and
never retried: a tool that changes something and gets no answer may still have run, so check before
repeating it. A server's refusal (isError) is printed and exits nonzero.

Examples
  arbol account connections list
  arbol connections tools list con_01jcz6k7m8n9p0q1r2s3t4v5w6
  arbol connections tools run con_01jcz6k7m8n9p0q1r2s3t4v5w6 buscar_citas --arguments '{"documento":"123"}'
  arbol connections tools run con_01jcz6k7m8n9p0q1r2s3t4v5w6 crear_cita --input cita.json
`;

/** The most of an answer read: a tools list carries every tool's input schema. */
const MAX_ANSWER_BYTES = 4 * 1024 * 1024;
const LIST_TIMEOUT_MS = 60_000;
/** A run waits as long as the API may take: an MCP server's `initialize` and `tools/call`, a minute each. */
const RUN_TIMEOUT_MS = 180_000;
/** The MCP revision the list is asked in: the API's connection endpoint serves it statelessly. */
const MCP_PROTOCOL_VERSION = '2025-11-25';
/** More pages than any connection lists (Account keeps at most 200 tools): a cursor that never ends. */
const MAX_PAGES = 20;

/** A request these commands send, as `--dry-run` prints it. */
export interface ConnectionRequest {
  operation: 'connections.tools.list' | 'connections.tools.run';
  method: 'POST';
  url: string;
  body: unknown;
}

/** A refusal or a failure the API answered, or one the CLI decided: its code and request id. */
export class ConnectionRefusal extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly requestId: string | null,
    /** A run that may have happened: the person checks before repeating it. */
    readonly outcomeUnknown = false
  ) {
    super(
      `${code}: ${message}${outcomeUnknown ? ' (the outcome is unknown; check before repeating it)' : ''}${requestId ? ` [request ${requestId}]` : ''}`
    );
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Whether a value may fill one segment of the URL, as the SDK checks a path field: no control
 * character, space, `/`, `\`, `?` or `#`, and never `.` or `..`, which a URL resolves away.
 */
export function validSegment(value: string): boolean {
  if (!value || value === '.' || value === '..') {
    return false;
  }
  for (const character of value) {
    if ((character.codePointAt(0) ?? 0) <= 0x20 || character === '\u007f' || '/\\?#'.includes(character)) {
      return false;
    }
  }
  return true;
}

function connectionUrl(api: string, connectionId: string): string {
  return `${api}/v1/connections/${encodeURIComponent(connectionId)}`;
}

/** The MCP `tools/list` request for one page of a connection's tools. */
export function toolsListRequest(api: string, connectionId: string, cursor?: string): ConnectionRequest {
  return {
    operation: 'connections.tools.list',
    method: 'POST',
    url: `${connectionUrl(api, connectionId)}/mcp`,
    body: { jsonrpc: '2.0', id: 1, method: 'tools/list', params: cursor ? { cursor } : {} },
  };
}

/** The REST request that runs one tool with its arguments. */
export function toolRunRequest(
  api: string,
  connectionId: string,
  tool: string,
  args: Record<string, unknown>
): ConnectionRequest {
  return {
    operation: 'connections.tools.run',
    method: 'POST',
    url: `${connectionUrl(api, connectionId)}/tools/${encodeURIComponent(tool)}`,
    body: args,
  };
}

interface Answer {
  status: number;
  /** The media type, without parameters. */
  type: string;
  text: string;
  requestId: string | null;
}

/** The answer's body, read whole up to the bound. */
async function boundedText(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) {
    return '';
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) {
        break;
      }
      size += chunk.value.byteLength;
      if (size > MAX_ANSWER_BYTES) {
        await reader.cancel();
        throw new Error('The answer exceeded its bound');
      }
      chunks.push(chunk.value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** Send one request with the person's token. A lost answer throws; nothing is retried. */
async function send(
  request: ConnectionRequest,
  token: string,
  headers: Record<string, string>,
  timeoutMs: number
): Promise<Answer> {
  const response = await fetch(request.url, {
    method: request.method,
    headers: { ...headers, authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(request.body),
    redirect: 'manual',
    signal: AbortSignal.timeout(timeoutMs),
  });
  const requestId = response.headers.get('x-request-id');
  if (response.status >= 300 && response.status < 400) {
    await response.body?.cancel();
    throw new ConnectionRefusal('REDIRECT_REFUSED', 'The API answered with a redirect', requestId);
  }
  const type = (response.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  return { requestId, status: response.status, text: await boundedText(response), type };
}

/**
 * Codes after which a run may have happened on the server: the API says it did not learn the
 * outcome, or failed itself. Its other failures (`UPSTREAM_UNAVAILABLE` among them) mean nothing ran.
 */
const UNKNOWN_CODES = new Set(['OUTCOME_UNKNOWN', 'INTERNAL_ERROR']);

/**
 * The API's own failure, from its envelope's code and message, as a refusal. A run (`mayHaveRun`)
 * says its outcome is unknown after one of `UNKNOWN_CODES`, or after a 5xx that carries no code.
 */
function refusalOf(answer: Answer, mayHaveRun: boolean): ConnectionRefusal {
  let envelope: unknown;
  try {
    envelope = JSON.parse(answer.text);
  } catch {
    envelope = null;
  }
  const error = isRecord(envelope) && isRecord(envelope.error) ? envelope.error : {};
  const message = typeof error.message === 'string' ? error.message : 'The request was refused';
  if (typeof error.code === 'string' && /^[A-Z][A-Z0-9_]{0,79}$/.test(error.code)) {
    return new ConnectionRefusal(error.code, message, answer.requestId, mayHaveRun && UNKNOWN_CODES.has(error.code));
  }
  return new ConnectionRefusal(`HTTP_${answer.status}`, message, answer.requestId, mayHaveRun && answer.status >= 500);
}

/** The JSON-RPC messages of an MCP answer: one JSON body, or the `data` of each server-sent event. */
function rpcMessages(answer: Answer): unknown[] {
  if (answer.type !== 'text/event-stream') {
    const value: unknown = JSON.parse(answer.text);
    return Array.isArray(value) ? value : [value];
  }
  const messages: unknown[] = [];
  for (const event of answer.text.split(/\r?\n\r?\n/)) {
    const data = event
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice('data:'.length).replace(/^ /, ''))
      .join('\n');
    if (data) {
      messages.push(JSON.parse(data));
    }
  }
  return messages;
}

/** One page of `tools/list`: its tools, and the cursor of the next page, if any. */
async function toolsPage(
  api: string,
  token: string,
  connectionId: string,
  cursor: string | undefined
): Promise<{ tools: unknown[]; nextCursor: string | null }> {
  const answer = await send(
    toolsListRequest(api, connectionId, cursor),
    token,
    { accept: 'application/json, text/event-stream', 'mcp-protocol-version': MCP_PROTOCOL_VERSION },
    LIST_TIMEOUT_MS
  );
  if (answer.status < 200 || answer.status >= 300) {
    throw refusalOf(answer, false);
  }
  let messages: unknown[];
  try {
    messages = rpcMessages(answer);
  } catch {
    throw new ConnectionRefusal('INVALID_RESPONSE', 'The answer was not MCP', answer.requestId);
  }
  const reply = messages.find((message) => isRecord(message) && message.id === 1);
  if (isRecord(reply) && isRecord(reply.error)) {
    const message = typeof reply.error.message === 'string' ? reply.error.message : 'The request was refused';
    throw new ConnectionRefusal('MCP_ERROR', message, answer.requestId);
  }
  const result = isRecord(reply) && isRecord(reply.result) ? reply.result : null;
  if (!(result && Array.isArray(result.tools))) {
    throw new ConnectionRefusal('INVALID_RESPONSE', 'The answer listed no tools', answer.requestId);
  }
  const next = typeof result.nextCursor === 'string' && result.nextCursor ? result.nextCursor : null;
  return { nextCursor: next, tools: result.tools };
}

/** Every tool of the connection, as its MCP endpoint lists them, following each page's cursor. */
export async function listConnectionTools(api: string, token: string, connectionId: string): Promise<unknown[]> {
  const tools: unknown[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const listed = await toolsPage(api, token, connectionId, cursor);
    tools.push(...listed.tools);
    if (!listed.nextCursor) {
      return tools;
    }
    if (seen.has(listed.nextCursor)) {
      break;
    }
    seen.add(listed.nextCursor);
    cursor = listed.nextCursor;
  }
  throw new ConnectionRefusal('INVALID_RESPONSE', 'The tools list did not end', null);
}

/**
 * Run one tool: its answer's data, the server's result or refusal as MCP hands it over, and the
 * request id the API answered it with. A request that got no answer may still have run on the
 * server, so it says the outcome is unknown.
 */
export async function runConnectionTool(
  api: string,
  token: string,
  connectionId: string,
  tool: string,
  args: Record<string, unknown>
): Promise<{ data: unknown; requestId: string | null }> {
  let answer: Answer;
  try {
    answer = await send(toolRunRequest(api, connectionId, tool, args), token, { accept: 'application/json' }, RUN_TIMEOUT_MS);
  } catch (error) {
    if (error instanceof ConnectionRefusal) {
      throw new ConnectionRefusal(error.code, 'The API answered with a redirect', error.requestId, true);
    }
    throw new ConnectionRefusal('NETWORK_ERROR', 'The request got no complete answer and was not retried', null, true);
  }
  let envelope: unknown;
  try {
    envelope = JSON.parse(answer.text);
  } catch {
    envelope = null;
  }
  if (answer.status >= 200 && answer.status < 300 && isRecord(envelope) && envelope.success === true) {
    return { data: envelope.data, requestId: answer.requestId };
  }
  if (answer.status >= 200 && answer.status < 300) {
    throw new ConnectionRefusal('INVALID_RESPONSE', 'The answer was not the API\'s', answer.requestId, true);
  }
  throw refusalOf(answer, true);
}
