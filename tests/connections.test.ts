import { afterEach, describe, expect, spyOn, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  listConnectionTools,
  runConnectionTool,
  toolRunRequest,
  toolsListRequest,
  validSegment,
} from '../src/connections';
import { Profiles } from '../src/profiles';
import type { KeyStore } from '../src/storage';

const { main } = await import('../src/index');

const API = 'https://api.getarbol.com';
const CONNECTION = 'con_01jcz6k7m8n9p0q1r2s3t4v5w6';
const environment = { ...process.env };
const originalFetch = globalThis.fetch;
const temporary: string[] = [];

afterEach(async () => {
  process.env = { ...environment };
  globalThis.fetch = originalFetch;
  await Promise.all(temporary.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

/** A machine of its own: the CLI's directory, and the OS key kept in memory. */
async function machine() {
  const root = await mkdtemp(join(tmpdir(), 'arbol-cli-connections-'));
  temporary.push(root);
  let hex: string | null = null;
  const keys: KeyStore = {
    read: async () => hex,
    create: async (value) => {
      hex ??= value;
    },
  };
  return { root, keys, profiles: new Profiles({ root, keys }) };
}

/** Run the CLI with no credential in the environment, returning what it printed. */
async function run(argv: string[], on?: Awaited<ReturnType<typeof machine>>): Promise<string> {
  const { root, keys } = on ?? (await machine());
  delete process.env.ARBOL_API_KEY;
  delete process.env.ARBOL_PROFILE;
  delete process.env.ARBOL_API_URL;
  let out = '';
  const write = spyOn(process.stdout, 'write').mockImplementation((chunk: string | Uint8Array) => {
    out += String(chunk);
    return true;
  });
  try {
    await main(argv, { root, keys });
  } finally {
    write.mockRestore();
  }
  return out;
}

/** The API, answering every request with `answer` and recording what reached it. */
function serve(answer: () => Response) {
  const received: Request[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    received.push(input instanceof Request ? input : new Request(String(input), init));
    return answer();
  }) as typeof fetch;
  return received;
}

describe('arbol connections', () => {
  test('builds the API routes with each segment encoded, and refuses a segment that would leave its place', () => {
    expect(toolsListRequest(API, CONNECTION)).toEqual({
      operation: 'connections.tools.list',
      method: 'POST',
      url: `${API}/v1/connections/${CONNECTION}/mcp`,
      body: { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} },
    });
    expect(toolRunRequest(API, CONNECTION, 'crear_cita', { sede: 'norte' }).url).toBe(
      `${API}/v1/connections/${CONNECTION}/tools/crear_cita`
    );
    for (const segment of ['', '.', '..', 'a/b', 'a b', 'a?b', 'a#b', 'a\\b']) {
      expect(validSegment(segment)).toBe(false);
    }
    expect(validSegment('buscar_citas.v2')).toBe(true);
  });

  test('shows a run without reading a credential or sending anything', async () => {
    const received = serve(() => new Response(null, { status: 500 }));
    const out = await run([
      'connections',
      'tools',
      'run',
      CONNECTION,
      'buscar_citas',
      '--arguments',
      '{"documento":"123"}',
      '--dry-run',
    ]);
    expect(JSON.parse(out)).toEqual({
      operation: 'connections.tools.run',
      method: 'POST',
      url: `${API}/v1/connections/${CONNECTION}/tools/buscar_citas`,
      body: { documento: '123' },
      organization: { id: null, source: 'unavailable' },
    });
    expect(received).toHaveLength(0);
  });

  test('refuses an API key, given to the command or saved in the profile, before sending anything', async () => {
    const received = serve(() => new Response(null, { status: 500 }));
    const on = await machine();
    process.env.ARBOL_API_KEY = `arb_live_${'a'.repeat(20)}_${'b'.repeat(40)}`;
    await expect(main(['connections', 'tools', 'list', CONNECTION], on)).rejects.toThrow("a person's login");
    delete process.env.ARBOL_API_KEY;
    await on.profiles.saveApiKey('ci', `arb_live_${'a'.repeat(20)}_${'b'.repeat(40)}`);
    await on.profiles.save('ci', {
      kind: 'api-key',
      api: API,
      keyId: 'a'.repeat(20),
      organizationId: null,
      organizationName: null,
    });
    await expect(main(['connections', 'tools', 'list', CONNECTION], on)).rejects.toThrow('holds an API key');
    expect(received).toHaveLength(0);
  });

  test('refuses arguments that are not one JSON object, and a list given arguments', async () => {
    await expect(run(['connections', 'tools', 'run', CONNECTION, 'crear_cita', '--arguments', '[1]'])).rejects.toThrow(
      'one JSON object'
    );
    await expect(run(['connections', 'tools', 'list', CONNECTION, '--arguments', '{}'])).rejects.toThrow(
      'takes no arguments'
    );
  });

  test('lists the tools from the MCP endpoint, as a stream of events, following the cursor', async () => {
    const pages = [
      { tools: [{ name: 'buscar_citas' }], nextCursor: 'page-2' },
      { tools: [{ name: 'crear_cita' }] },
    ];
    const received = serve(() => {
      const result = pages.shift();
      return new Response(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: 1, result })}\n\n`, {
        headers: { 'content-type': 'text/event-stream' },
      });
    });
    expect(await listConnectionTools(API, 'token', CONNECTION)).toEqual([
      { name: 'buscar_citas' },
      { name: 'crear_cita' },
    ]);
    expect(received.map((request) => request.headers.get('authorization'))).toEqual(['Bearer token', 'Bearer token']);
    expect(received[0]?.headers.get('accept')).toBe('application/json, text/event-stream');
    expect(await received[1]?.json()).toMatchObject({ params: { cursor: 'page-2' } });
  });

  test("runs a tool and hands back the server's result, and says when a run's outcome is unknown", async () => {
    serve(() =>
      Response.json(
        { success: true, data: { content: [{ type: 'text', text: 'ok' }], isError: false }, error: null },
        { headers: { 'x-request-id': 'req-1' } }
      )
    );
    expect(await runConnectionTool(API, 'token', CONNECTION, 'crear_cita', {})).toEqual({
      data: { content: [{ type: 'text', text: 'ok' }], isError: false },
      requestId: 'req-1',
    });
    serve(() =>
      Response.json({ success: false, error: { code: 'OUTCOME_UNKNOWN', message: 'Not confirmed' } }, { status: 502 })
    );
    await expect(runConnectionTool(API, 'token', CONNECTION, 'crear_cita', {})).rejects.toThrow(
      'the outcome is unknown'
    );
    serve(() =>
      Response.json({ success: false, error: { code: 'UPSTREAM_UNAVAILABLE', message: 'Down' } }, { status: 503 })
    );
    await expect(runConnectionTool(API, 'token', CONNECTION, 'crear_cita', {})).rejects.toThrow(
      'UPSTREAM_UNAVAILABLE: Down'
    );
  });
});
