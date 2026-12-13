import { describe, expect, test } from 'bun:test';

import { preparePublicOpenApi, serviceCommand } from '../generation/public-openapi';

/** One published GET list of `things` under a service, as the Gateway writes it. */
function list(namespace: string) {
  return {
    get: {
      operationId: `${namespace}.things.list`,
      summary: 'List things',
      'x-arbol-api': { namespace, resource: 'things', verb: 'list', id: null, query: {} },
      'x-arbol-service-id': namespace,
      'x-arbol-publication': 'selected',
      'x-arbol-publish': { rest: true, mcp: false },
      'x-arbol-input-schema': { type: 'object', properties: {}, additionalProperties: false },
      'x-required-scopes': [`${namespace}:things:read`],
      'x-scope-match': 'any',
      'x-effect': 'read',
      'x-arbol-actor-kinds': ['user'],
      security: [{ arbolHuman: [`${namespace}:things:read`] }],
      responses: {
        200: {
          description: 'The things.',
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: { success: { const: true }, data: { type: 'array', items: { type: 'string' } } },
              },
            },
          },
        },
      },
    },
  };
}

function release(...namespaces: string[]) {
  return {
    openapi: '3.1.0',
    info: { title: 'Arbol API', version: '1.20261101.1' },
    paths: Object.fromEntries(namespaces.map((namespace) => [`/v1/${namespace}/things`, list(namespace)])),
  };
}

describe('a service is one word on the command line', () => {
  test('its published id loses its hyphens and nothing else', () => {
    expect(serviceCommand('salud-total')).toBe('saludtotal');
    expect(serviceCommand('policia-colombia')).toBe('policiacolombia');
    expect(serviceCommand('nueva-eps')).toBe('nuevaeps');
    expect(serviceCommand('sura')).toBe('sura');
  });

  test('commands use the word, and the operation keeps the published id', () => {
    const { operations } = preparePublicOpenApi(release('salud-total', 'sura'));
    const byId = new Map(operations.map((op) => [op.id, op]));
    expect(byId.get('salud-total.things.list')?.command).toEqual(['saludtotal', 'things', 'list']);
    expect(byId.get('salud-total.things.list')?.path).toBe('/v1/salud-total/things');
    expect(byId.get('sura.things.list')?.command).toEqual(['sura', 'things', 'list']);
  });

  test('two services that would share a word are refused', () => {
    expect(() => preparePublicOpenApi(release('salud-total', 'saludtotal'))).toThrow(
      'the services salud-total and saludtotal would both be arbol saludtotal'
    );
  });
});

test('generation refuses a release that would restore machine access', () => {
  const mixed = release('agenda');
  mixed.paths['/v1/agenda/things'].get['x-arbol-actor-kinds'].push('service');
  expect(() => preparePublicOpenApi(mixed)).toThrow('user-only');
  const unprotected = release('raiz');
  unprotected.paths['/v1/raiz/things'].get.security = [];
  expect(() => preparePublicOpenApi(unprotected)).toThrow('arbolHuman');
});
