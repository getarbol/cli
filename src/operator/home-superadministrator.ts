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

export function homeSuperadministratorRequest(api: string, input: Record<string, unknown>) {
  return {
    operation: GRANT_HOME_SUPERADMINISTRATOR,
    method: 'POST',
    url: new URL('/mcp', api).href,
    body: {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'run_write_tool',
        arguments: { name: 'internal_grant_home_superadministrator', arguments: input },
      },
    },
  };
}

export async function callHomeSuperadministrator(api: string, token: string, input: Record<string, unknown>) {
  const request = homeSuperadministratorRequest(api, input);
  const response = await fetch(request.url, {
    method: request.method,
    headers: {
      accept: 'application/json, text/event-stream',
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(request.body),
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
  const answer: { result?: { isError?: boolean; content?: { text: string }[] } } = JSON.parse(json ?? 'null');
  if (!answer?.result?.content?.[0]?.text) throw new Error('Invalid staff tool response');
  const value = JSON.parse(answer.result.content[0].text);
  if (answer.result.isError) {
    const code = typeof value?.code === 'string' && /^[A-Z_]{1,80}$/.test(value.code)
      ? value.code
      : 'OUTCOME_UNKNOWN';
    throw new OperatorRefusal(code, response.headers.get('x-request-id'));
  }
  if (value?.userId !== input.userId || value?.staffLevel !== 'superadmin' || !Array.isArray(value.roles)) {
    throw new Error('Invalid Identity receipt');
  }
  return value;
}
