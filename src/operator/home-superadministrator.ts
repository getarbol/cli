import { DEFAULT_API } from '../config';
import { OperatorRefusal } from './account-connections';

export const GRANT_HOME_SUPERADMINISTRATOR = 'staff.superadministrators.grant';

export const homeSuperadministratorCommands = {
  'staff superadministrators grant': {
    operation: GRANT_HOME_SUPERADMINISTRATOR,
    sdkPath: [] as string[],
    pathField: 'userId',
    fields: [] as { name: string; flag: string; kind: 'string'; required: boolean; description: string }[],
    inputSchema: {
      type: 'object',
      properties: { userId: { type: 'string', pattern: '^[\\w.-]+\\|[\\w.@|-]{1,200}$' } },
      required: ['userId'],
      additionalProperties: false,
    },
    title: 'Grant Arbol AI superadministrator access',
    description: 'Give a verified Arbol employee superadministrator access through the internal operator tools.',
    effect: 'write' as const,
    confirmation: null,
    hidden: true,
  },
};

const TOOL = 'internal_grant_home_superadministrator';

export function homeSuperadministratorRequest(api: string, input: Record<string, unknown>, useRunner = false) {
  return {
    operation: GRANT_HOME_SUPERADMINISTRATOR,
    method: 'POST',
    url: new URL('/', api === DEFAULT_API ? 'https://mcp.getarbol.com' : api).href,
    body: {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: useRunner ? {
        name: 'run_write_tool',
        arguments: { name: TOOL, arguments: input },
      } : { name: TOOL, arguments: input },
    },
  };
}

async function rpc(url: string, token: string, body: object) {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      accept: 'application/json, text/event-stream',
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
    redirect: 'manual',
    signal: AbortSignal.timeout(45_000),
  });
  if (!response.ok) {
    await response.body?.cancel();
    const code = response.status === 401 || response.status === 403 ? 'FORBIDDEN' : 'OUTCOME_UNKNOWN';
    throw new OperatorRefusal(code, response.headers.get('x-request-id'));
  }
  const raw = await response.text();
  const json = response.headers.get('content-type')?.includes('text/event-stream')
    ? raw.split('\n').find((line) => line.startsWith('data: '))?.slice(6)
    : raw;
  return { answer: JSON.parse(json ?? 'null'), requestId: response.headers.get('x-request-id') };
}

export async function callHomeSuperadministrator(api: string, token: string, input: Record<string, unknown>) {
  const { url } = homeSuperadministratorRequest(api, input);
  const listing = await rpc(url, token, { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
  const tools = listing.answer?.result?.tools;
  if (!Array.isArray(tools)) throw new Error('Unable to read the staff tool catalog');
  const useRunner = tools.some((tool: { name: string }) => tool.name === 'run_write_tool');
  const request = homeSuperadministratorRequest(api, input, useRunner);
  const { answer, requestId } = await rpc(url, token, request.body);
  if (answer?.error?.code === -32602) throw new OperatorRefusal('TOOL_UNAVAILABLE', requestId);
  if (!answer?.result?.content?.[0]?.text) throw new Error('Invalid staff tool response');
  const value = JSON.parse(answer.result.content[0].text);
  if (answer.result.isError) {
    const code = typeof value?.code === 'string' && /^[A-Z_]{1,80}$/.test(value.code)
      ? value.code
      : 'OUTCOME_UNKNOWN';
    throw new OperatorRefusal(code, requestId);
  }
  if (value?.userId !== input.userId || value?.staffLevel !== 'superadmin' || !Array.isArray(value.roles)) {
    throw new Error('Invalid Identity receipt');
  }
  return value;
}
