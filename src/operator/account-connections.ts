import contract from './account-connections.json';

/** Owner-authored REST-only contracts, intentionally absent from public SDK and MCP discovery. */
export const accountOperatorCommands = Object.fromEntries(
  contract.operations.map((operation) => [
    operation.command,
    {
      operation: operation.name,
      sdkPath: [] as string[],
      pathField: /\{([^}]+)\}/.exec(operation.http.path)?.[1] ?? null,
      fields: [] as { name: string; flag: string; kind: 'string'; required: boolean; description: string }[],
      inputSchema: operation.input,
      title: operation.title,
      description: operation.description,
      effect: operation.effect,
      confirmation:
        operation.effect === 'delete' ? 'Remove this connection and its sealed credentials?' : null,
      hidden: true,
    },
  ])
);

export class OperatorRefusal extends Error {
  constructor(
    readonly code: string,
    readonly requestId: string | null
  ) {
    super(`${code}${requestId ? ` (request ${requestId})` : ''}`);
  }
}

export function isAccountOperator(name: string): boolean {
  return contract.operations.some((operation) => operation.name === name);
}

/** Build from the captured owner contract; only the resource ID may fill a URL segment. */
export function accountOperatorRequest(api: string, name: string, input: Record<string, unknown>) {
  const operation = contract.operations.find((candidate) => candidate.name === name);
  if (!operation) throw new Error('Unknown Account operator operation');
  const body = { ...input };
  const path = operation.http.path.replace(/\{([^}]+)\}/g, (_match, field: string) => {
    const value = body[field];
    if (typeof value !== 'string') throw new Error('Missing connection ID');
    delete body[field];
    return encodeURIComponent(value);
  });
  return {
    operation: name,
    method: operation.http.method,
    url: `${api}/v1/account${path.slice('/v1'.length)}`,
    body,
  };
}

/** One real-user request, never retried; the API still enforces its actor kind and staff permission. */
export async function callAccountOperator(
  api: string,
  token: string,
  name: string,
  input: Record<string, unknown>
) {
  const request = accountOperatorRequest(api, name, input);
  const response = await fetch(request.url, {
    method: request.method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(request.body),
    redirect: 'manual',
    signal: AbortSignal.timeout(180_000),
  });
  if (response.status >= 300 && response.status < 400) {
    await response.body?.cancel();
    throw new Error('Account returned an unexpected redirect');
  }
  const reader = response.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (reader) {
    try {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        size += chunk.value.byteLength;
        if (size > 1024 * 1024) {
          await reader.cancel();
          throw new Error('Account response exceeded its bound');
        }
        chunks.push(chunk.value);
      }
    } finally {
      reader.releaseLock();
    }
  }
  const answer: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (!answer || typeof answer !== 'object' || !('success' in answer))
    throw new Error('Invalid Account response');
  if (!response.ok || answer.success !== true) {
    const error = 'error' in answer ? answer.error : null;
    const code =
      error &&
      typeof error === 'object' &&
      'code' in error &&
      typeof error.code === 'string' &&
      /^[A-Z_]{1,80}$/.test(error.code)
        ? error.code
        : 'UPSTREAM_UNAVAILABLE';
    throw new OperatorRefusal(code, response.headers.get('x-request-id'));
  }
  if (!('data' in answer)) throw new Error('Invalid Account response');
  return answer.data;
}
