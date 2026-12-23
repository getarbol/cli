import { describe, expect, test } from "bun:test";

import { preparePublicOpenApi } from "../generation/public-openapi";

/** One published GET list of `things` under a service, as Uva publishes it: standard OpenAPI only. */
function list(namespace: string) {
  const product = ["raiz", "agenda", "manglar"].includes(namespace);
  const groups = product ? [namespace] : ["integrations", namespace];
  return {
    get: {
      operationId: [...groups, "listThings"].join("."),
      summary: "List things",
      security: [{ oauth2: [`${namespace}:things:read`] }, { apiKey: [`${namespace}:things:read`] }] as Record<string, string[]>[],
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
    components: {
      securitySchemes: {
        oauth2: { type: "oauth2", flows: {} },
        apiKey: { type: "http", scheme: "bearer" },
      },
    } as Record<string, unknown>,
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
      ["integrations", "demo-provider", "list-things"],
      ["integrations", "sanitas", "list-things"],
    ]);
    expect(operations[1].id).toBe("integrations.sanitas.listThings");
    expect(operations[1].path).toBe("/v1/integrations/sanitas/things");
  });
  test("a name is <namespace>.<native id>, under the namespace's path", () => {
    const document: any = release("agenda");
    document.paths["/v1/agenda/things"].get.operationId = "agenda.things.list";
    expect(() => preparePublicOpenApi(document)).toThrow("no valid public name");
    document.paths["/v1/agenda/things"].get.operationId = "raiz.listThings";
    expect(() => preparePublicOpenApi(document)).toThrow("no valid public name");
    document.paths["/v1/agenda/things"].get.operationId = "agenda.listThings";
    expect(preparePublicOpenApi(document).operations[0].command).toEqual(["agenda", "list-things"]);
  });
  test("reject normalized collisions", () => {
    expect(() => preparePublicOpenApi(release("demo-provider", "demoprovider"))).toThrow(
      "normalized SDK collision",
    );
  });
});
test("permissions come from security, each scheme known by its type", () => {
  const document = release("agenda");
  const get = document.paths["/v1/agenda/things"].get;
  get.security = [
    { oauth2: ["agenda:things:read"] }, { oauth2: ["agenda:things:write"] },
    { apiKey: ["agenda:things:read"] }, { apiKey: ["agenda:things:write"] },
  ];
  expect(preparePublicOpenApi(document).operations[0]).toMatchObject({
    allowUserSession: true,
    allowApiKey: true,
    scopes: ["agenda:things:read", "agenda:things:write"],
    scopeMatch: "any",
    effect: "read",
  });
  get.security = [{ oauth2: ["agenda:things:read", "agenda:things:write"] }];
  expect(preparePublicOpenApi(document).operations[0]).toMatchObject({ allowApiKey: false, scopeMatch: "all" });
  get.security = [{ apiKey: ["manglar:inbox:write"] }];
  expect(preparePublicOpenApi(document).operations[0]).toMatchObject({
    allowUserSession: false, scopes: ["manglar:inbox:write"], scopeMatch: "any",
  });
  // Names do not matter, types do: the previous names, with a key that lists no permission.
  const renamed = release("agenda");
  renamed.components = { securitySchemes: {
    arbolHuman: { type: "oauth2", flows: {} }, workosApiKey: { type: "http", scheme: "bearer" },
  } };
  renamed.paths["/v1/agenda/things"].get.security = [{ arbolHuman: ["a:b:c"] }, { workosApiKey: [] }];
  expect(preparePublicOpenApi(renamed).operations[0]).toMatchObject({ allowApiKey: true, scopes: ["a:b:c"] });
  get.security = [{ oauth2: ["a:b:c"] }, { apiKey: ["a:b:d"] }];
  expect(() => preparePublicOpenApi(document)).toThrow("different permissions");
  get.security = [{ oauth2: ["a:b:c", "a:b:d"] }, { oauth2: ["a:b:e"] }];
  expect(() => preparePublicOpenApi(document)).toThrow("mixes");
  get.security = [{ unknown: ["a:b:c"] }];
  expect(() => preparePublicOpenApi(document)).toThrow("OAuth 2 or API-key");
  get.security = [];
  expect(() => preparePublicOpenApi(document)).toThrow("OAuth 2 or API-key");
});
test("a POST that only asks is a read, and any other is a change", () => {
  const effect = (operationId: string, security: Record<string, string[]>[], method = "post") => {
    const document: any = release("agenda");
    const { get } = document.paths["/v1/agenda/things"];
    document.paths = { "/v1/agenda/things/lookup": { [method]: { ...get, operationId, security } } };
    return preparePublicOpenApi(document).operations[0].effect;
  };
  const read = { oauth2: ["agenda:things:read"] };
  const write = { oauth2: ["agenda:things:write"] };
  expect(effect("agenda.lookupThing", [read])).toBe("read");
  expect(effect("agenda.listThings", [read, write])).toBe("read");
  // The name asks, but a permission to read is not enough, or none is named.
  expect(effect("agenda.getOrCreateThing", [write])).toBe("write");
  expect(effect("agenda.findThing", [{ oauth2: ["agenda:things:read", "agenda:things:write"] }])).toBe("write");
  expect(effect("agenda.searchThings", [{ oauth2: [] }])).toBe("write");
  // A permission to read is enough, but the name does not ask.
  expect(effect("agenda.createThing", [read])).toBe("write");
  expect(effect("agenda.getaway", [read])).toBe("write");
  // Only a POST needs its name read.
  expect(effect("agenda.listThings", [read], "patch")).toBe("write");
  expect(effect("agenda.listThings", [read], "delete")).toBe("delete");
  // One checked by hand: whoever books may look up what is booked.
  expect(effect("agenda.listAgentPatientAppointments", [{ oauth2: ["caoba:appointments:book"] }])).toBe("read");
});
test("the input joins path and query parameters, the JSON body and the idempotency key", () => {
  const document: any = release("agenda");
  document.components = {
    ...document.components,
    schemas: {
      Body: { type: "object", properties: { name: { type: "string" } }, required: ["name"], additionalProperties: false },
    },
  };
  document.paths["/v1/agenda/things/{thingId}/rename"] = {
    post: {
      ...list("agenda").get,
      operationId: "agenda.renameThing",
      parameters: [
        { name: "thingId", in: "path", required: true, description: "The thing.", schema: { type: "string" } },
        { name: "Idempotency-Key", in: "header", required: true, schema: { type: "string" } },
      ],
      requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/Body" } } } },
    },
  };
  const rename = preparePublicOpenApi(document).operations.find((op) => op.verb === "renameThing");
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
