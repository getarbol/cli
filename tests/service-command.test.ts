import { describe, expect, test } from "bun:test";

import { preparePublicOpenApi } from "../generation/public-openapi";

/** One published GET list of `things` under a service, as the Gateway writes it. */
function list(namespace: string) {
  const product = namespace === "raiz" || namespace === "agenda";
  const groups = product ? [namespace, "things"] : ["integrations", namespace, "things"];
  return {
    get: {
      operationId: [...groups, "list"].join("."),
      "x-fern-sdk-group-name": groups,
      "x-fern-sdk-method-name": "list",
      summary: "List things",
      "x-arbol-api": {
        kind: product ? "product" : "integration",
        namespace,
        resource: "things",
        verb: "list",
        id: null,
        query: {},
      },
      "x-arbol-service-id": namespace,
      "x-arbol-publication": "selected",
      "x-arbol-publish": { rest: true, mcp: false },
      "x-arbol-input-schema": { type: "object", properties: {}, additionalProperties: false },
      "x-required-scopes": [`${namespace}:things:read`],
      "x-scope-match": "any",
      "x-effect": "read",
      "x-arbol-actor-kinds": ["user"],
      security: [{ arbolHuman: [`${namespace}:things:read`] }, { workosApiKey: [] }],
      responses: {
        200: {
          description: "The things.",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  success: { const: true },
                  data: { type: "array", items: { type: "string" } },
                },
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
    openapi: "3.1.0",
    info: { title: "Arbol API", version: "1.20261101.1" },
    paths: Object.fromEntries(
      namespaces.map((namespace) => [
        `/v1/${namespace === "raiz" || namespace === "agenda" ? "" : "integrations/"}${namespace}/things`,
        list(namespace),
      ]),
    ),
  };
}

describe("integration commands", () => {
  test("retain the provider slug and nest below integrations", () => {
    const { operations } = preparePublicOpenApi(release("demo-provider", "sanitas"));
    expect(operations.map((op) => op.command)).toEqual([
      ["integrations", "demo-provider", "things", "list"],
      ["integrations", "sanitas", "things", "list"],
    ]);
    expect(operations[1].id).toBe("integrations.sanitas.things.list");
    expect(operations[1].path).toBe("/v1/integrations/sanitas/things");
  });
  test("reject normalized collisions", () => {
    expect(() => preparePublicOpenApi(release("demo-provider", "demoprovider"))).toThrow(
      "normalized SDK collision",
    );
  });
});
test("generation accepts explicit organization key access and rejects unknown actors or missing credentials", () => {
  const mixed = release("agenda");
  mixed.paths["/v1/agenda/things"].get["x-arbol-actor-kinds"].push("service");
  expect(preparePublicOpenApi(mixed).operations).toHaveLength(1);
  mixed.paths["/v1/agenda/things"].get["x-arbol-actor-kinds"].push("unknown");
  expect(() => preparePublicOpenApi(mixed)).toThrow("explicit actors");
  const unprotected = release("raiz");
  unprotected.paths["/v1/raiz/things"].get.security = [];
  expect(() => preparePublicOpenApi(unprotected)).toThrow("arbolHuman");
});
