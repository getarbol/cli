import { describe, expect, test } from "bun:test";

import { preparePublicOpenApi } from "../generation/public-openapi";

/** One published GET list of `things` under a service, as the Gateway writes it: standard OpenAPI only. */
function list(namespace: string) {
  const product = ["raiz", "agenda", "manglar"].includes(namespace);
  const groups = product ? [namespace, "things"] : ["integrations", namespace, "things"];
  return {
    get: {
      operationId: [...groups, "list"].join("."),
      "x-fern-sdk-group-name": groups,
      "x-fern-sdk-method-name": "list",
      summary: "List things",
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
        `/v1/${["raiz", "agenda", "manglar"].includes(namespace) ? "" : "integrations/"}${namespace}/things`,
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
test("permissions come from security: any of several requirements, all of one", () => {
  const document = release("agenda");
  const get = document.paths["/v1/agenda/things"].get;
  get.security = [{ arbolHuman: ["agenda:things:read"] }, { arbolHuman: ["agenda:things:write"] }, { workosApiKey: [] }];
  expect(preparePublicOpenApi(document).operations[0]).toMatchObject({
    allowUserSession: true,
    allowApiKey: true,
    scopes: ["agenda:things:read", "agenda:things:write"],
    scopeMatch: "any",
    effect: "read",
  });
  get.security = [{ arbolHuman: ["agenda:things:read", "agenda:things:write"] }];
  expect(preparePublicOpenApi(document).operations[0]).toMatchObject({ allowApiKey: false, scopeMatch: "all" });
  get.security = [{ workosApiKey: [] }];
  expect(preparePublicOpenApi(document).operations[0]).toMatchObject({ allowUserSession: false, scopes: [] });
  get.security = [{ arbolHuman: ["a:b:c", "a:b:d"] }, { arbolHuman: ["a:b:e"] }];
  expect(() => preparePublicOpenApi(document)).toThrow("mixes");
  get.security = [];
  expect(() => preparePublicOpenApi(document)).toThrow("arbolHuman");
});
test("the input joins path and query parameters, the JSON body and the idempotency key", () => {
  const document: any = release("agenda");
  document.components = {
    schemas: {
      Body: { type: "object", properties: { name: { type: "string" } }, required: ["name"], additionalProperties: false },
    },
  };
  document.paths["/v1/agenda/things/{thingId}/rename"] = {
    post: {
      ...list("agenda").get,
      operationId: "agenda.things.rename",
      "x-fern-sdk-method-name": "rename",
      parameters: [
        { name: "thingId", in: "path", required: true, description: "The thing.", schema: { type: "string" } },
        { name: "Idempotency-Key", in: "header", required: true, schema: { type: "string" } },
      ],
      requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/Body" } } } },
    },
  };
  const rename = preparePublicOpenApi(document).operations.find((op) => op.verb === "rename");
  expect(rename).toMatchObject({ method: "POST", effect: "write", pathField: "thingId", query: null });
  expect(rename?.inputSchema).toEqual({
    type: "object",
    properties: {
      name: { type: "string" },
      thingId: { type: "string", description: "The thing." },
      idempotencyKey: { type: "string" },
    },
    required: ["name", "thingId", "idempotencyKey"],
    additionalProperties: false,
  });
});
test("a success response without the envelope is a bare response", () => {
  const document = release("manglar");
  const get = document.paths["/v1/manglar/things"].get;
  expect(preparePublicOpenApi(document).operations[0].bareResponse).toBe(false);
  get.responses[200].content["application/json"].schema = {
    type: "object",
    properties: { received: { type: "boolean" } },
  } as any;
  expect(preparePublicOpenApi(document).operations[0].bareResponse).toBe(true);
});
