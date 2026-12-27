import { describe, expect, test } from "bun:test";

import { commandOf, optionsOf, singular } from "../generation/names";
import { preparePublicOpenApi } from "../generation/public-openapi";

/** One published GET list of `things` under a service, as the API publishes it: standard OpenAPI only. */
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
  test("are named by the provider slug alone", () => {
    const { operations } = preparePublicOpenApi(release("demo-provider", "sanitas"));
    expect(operations.map((op) => op.command)).toEqual([
      ["demo-provider", "things", "list"],
      ["sanitas", "things", "list"],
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
    expect(preparePublicOpenApi(document).operations[0].command).toEqual(["caoba", "things", "list"]);
  });
  test("what is of every integration is integrations.<native id>, at the root of its paths", () => {
    const document: any = release("sura");
    const listing = structuredClone(document.paths["/v1/integrations/sura/things"]);
    listing.get.operationId = "integrations.listIntegrations";
    document.paths["/v1/integrations"] = listing;
    const { operations } = preparePublicOpenApi(document);
    expect(operations.map((operation) => operation.command.join(" ")).toSorted()).toEqual([
      "integrations list",
      "sura things list",
    ]);
    // A provider cannot be called as the whole is, nor can an operation be out of its path.
    listing.get.operationId = "integrations.integrations.listIntegrations";
    expect(() => preparePublicOpenApi(document)).toThrow("no valid public name");
    delete document.paths["/v1/integrations"];
    document.paths["/v1/integrationsx"] = listing;
    listing.get.operationId = "integrations.listIntegrations";
    expect(() => preparePublicOpenApi(document)).toThrow("no valid public name");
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
  // Names do not matter, types do: other names, with a key that lists no permission.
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
  expect(rename).toMatchObject({ method: "POST", effect: "write", pathFields: [{ name: "thingId", label: "thing" }], query: {}, body: "json", headers: { idempotencyKey: "Idempotency-Key" } });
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
test("every shape the API publishes has a command: several ids, PUT, a query beside a body, and files", () => {
  const document: any = release("manglar");
  const things = document.paths["/v1/manglar/things"].get;
  const text = { type: "string" };
  const path = (name: string) => ({ name, in: "path", required: true, schema: text });
  const bytes = { "application/octet-stream": { schema: { type: "string", format: "binary" } } };
  document.paths["/v1/manglar/catalogs/{country}/{source}/things"] = {
    get: { ...things, operationId: "manglar.listCatalogThings", parameters: [path("country"), path("source")] },
  };
  document.paths["/v1/manglar/things/{thingId}/members"] = {
    put: {
      ...things, operationId: "manglar.updateThing", parameters: [path("thingId")],
      requestBody: { required: false, content: { "application/json": { schema: { type: "object", properties: { version: text } } } } },
    },
  };
  document.paths["/v1/manglar/files"] = {
    post: {
      ...things, operationId: "manglar.submitFile",
      parameters: [{ name: "kind", in: "query", schema: text }, { name: "x-file-name", in: "header", schema: text }],
      requestBody: { required: true, content: bytes },
    },
    get: { ...things, operationId: "manglar.downloadFile", responses: { 200: { description: "The file.", content: bytes } } },
  };
  const operations = Object.fromEntries(preparePublicOpenApi(document).operations.map((op) => [op.verb, op]));
  expect(operations.listCatalogThings).toMatchObject({
    command: ["manglar", "catalogs", "things", "list"],
    pathFields: [{ name: "country", label: "country" }, { name: "source", label: "source" }],
    fields: [],
  });
  // An option every command takes keeps its meaning; the field is offered under another name.
  expect(operations.updateThing).toMatchObject({
    method: "PUT", body: "optional-json", outcome: "updated", fields: [{ name: "version", flag: "member-version" }],
  });
  expect(operations.submitFile).toMatchObject({
    body: "file", query: { kind: "string" }, headers: { fileName: "x-file-name" }, outcome: "submitted",
  });
  expect(operations.downloadFile).toMatchObject({ download: true, outcome: null });
});
test("a change names the command that shows it, and a list where its items are", () => {
  const document: any = release("agenda");
  const list = document.paths["/v1/agenda/things"].get;
  list.parameters = [{ name: "cursor", in: "query", schema: { type: "string" } }];
  list.responses[200].content["application/json"].schema = {
    type: "object",
    properties: { data: { type: "array", items: {} }, pageInfo: { type: "object" } },
  };
  const thing = { ...release("agenda").paths["/v1/agenda/things"].get, parameters: [{ name: "thingId", in: "path", required: true, schema: { type: "string" } }] };
  document.paths["/v1/agenda/things/{thingId}"] = {
    get: { ...thing, operationId: "agenda.getThing" },
    patch: { ...thing, operationId: "agenda.updateThingStatus" },
    delete: { ...thing, operationId: "agenda.deleteThing" },
  };
  const operations = Object.fromEntries(preparePublicOpenApi(document).operations.map((op) => [op.verb, op]));
  expect(operations.listThings.listing).toEqual({ items: "data", after: "cursor" });
  // A page may only say that there are more: the next one starts after its last item.
  list.parameters = [{ name: "startingAfter", in: "query", schema: { type: "string" } }];
  list.responses[200].content["application/json"].schema.properties = { data: { type: "array", items: {} }, hasMore: { type: "boolean" } };
  const [byItem] = preparePublicOpenApi(document).operations.filter((op) => op.verb === "listThings");
  expect(byItem.listing).toEqual({ items: "data", after: "startingAfter" });
  expect(byItem.fields).toMatchObject([{ name: "startingAfter", flag: "next" }]);
  expect(operations.updateThingStatus.inspect).toEqual({
    command: ["caoba", "things", "get"], pathFields: ["thingId"], options: [], resource: "thing", list: ["caoba", "things", "list"],
  });
  expect(operations.deleteThing).toMatchObject({ outcome: "deleted", inspect: { command: ["caoba", "things", "list"] } });
  expect(operations.getThing.inspect).toBeNull();
});
test("a command is where its resource is, and its action is the API's own word", () => {
  for (const [id, path, command] of [
    ["agenda.getAppointment", "/v1/agenda/appointments/{appointmentId}", "caoba appointments get"],
    ["raiz.publishAgent", "/v1/raiz/agents/{agentId}/publish", "saman agents publish"],
    ["agenda.changeAppointmentStatus", "/v1/agenda/appointments/{id}/change-status", "caoba appointments change-status"],
    ["manglar.runSql", "/v1/manglar/sql", "manglar sql run"],
    ["manglar.getMedicine", "/v1/manglar/catalogs/{country}/{source}/medicines/{code}", "manglar catalogs medicines get"],
    ["integrations.sura.lookupAuthorizations", "/v1/integrations/sura/authorizations/lookup", "sura authorizations lookup"],
    ["raiz.correctPatient", "/v1/raiz/patients/{patientId}/correct", "saman patients correct"],
  ]) {
    expect(commandOf(id, path).join(" ")).toBe(command);
  }
});
test("an option is what its field identifies, and one concept has one name", () => {
  const options = (command: string, ...fields: string[]) => [...optionsOf(command.split(" "), fields).values()];
  expect(options("caoba appointments list", "agentId", "resourceIds", "cursor", "q")).toEqual([
    "agent", "resources", "next", "query",
  ]);
  // Two fields that would share a name keep what tells them apart, and none takes an option of the CLI's.
  expect(options("saman agents list", "patient", "patientId")).toEqual(["patient", "patient-id"]);
  expect(options("saman templates update", "version", "json")).toEqual(["template-version", "template-json"]);
  expect(["agents", "queries", "eval-cases", "access"].map(singular)).toEqual([
    "agent", "query", "eval-case", "access",
  ]);
});
test("a field the API no longer wants is not offered, unless it is required", () => {
  const document: any = release("agenda");
  const text = (description: string) => ({ type: "string", description });
  document.paths["/v1/agenda/things"].get.parameters = [
    { name: "q", in: "query", schema: text("What to look for.") },
    { name: "query", in: "query", schema: text("Deprecated: use `q`.") },
    { name: "old", in: "query", schema: { type: "string", deprecated: true } },
    { name: "kind", in: "query", required: true, schema: text("Deprecated, and still required.") },
  ];
  const [list] = preparePublicOpenApi(document).operations;
  expect(list.fields.map(({ name, flag }) => [name, flag])).toEqual([["q", "query"], ["kind", "kind"]]);
  expect(Object.keys(list.inputSchema.properties as object)).toEqual(["q", "kind"]);
});
test("a description says things by their name here", () => {
  const document: any = release("agenda", "raiz");
  const list = document.paths["/v1/agenda/things"].get;
  document.paths["/v1/agenda/things/{thingId}"] = {
    patch: {
      ...list, operationId: "agenda.updateThing",
      description:
        "Change `thingId`. Pair startsAt with `endsAt`; see `list_things`, or listThings. A `status` is a word. `GET /v1/none` is not one.",
      parameters: [
        { name: "thingId", in: "path", required: true, schema: { type: "string" } },
        { name: "startsAt", in: "query", schema: { type: "string" } },
        { name: "endsAt", in: "query", schema: { type: "string" } },
        { name: "status", in: "query", schema: { type: "string" } },
        { name: "ownerId", in: "query", schema: { type: "string", description: "Whose it is, by its id in `GET /v1/raiz/things`." } },
      ],
    },
  };
  const update = preparePublicOpenApi(document).operations.find((op) => op.verb === "updateThing");
  expect(update?.description).toBe(
    "Change `<thing>`. Pair --starts-at with `--ends-at`; see `arbol caoba things list`, or `arbol caoba things list`. A `status` is a word. `GET /v1/none` is not one.",
  );
  expect(update?.pathFields[0].from).toEqual(["caoba", "things", "list"]);
  // An id of another service is where its description says, by the route of that list.
  const owner = update?.fields.find(({ name }) => name === "ownerId");
  expect(owner).toMatchObject({ description: "Whose it is, by its id in `arbol saman things list`.", from: ["saman", "things", "list"] });
});
describe("the options of an input", () => {
  const text = { type: "string" };
  const bytes = { type: "string", contentEncoding: "base64", maxLength: 400 };
  /** The options of an operation whose body is this schema: its flags with their kinds and places, and its needs. */
  const optionsOfBody = (schema: unknown, schemas: Record<string, unknown> = {}) => {
    const document: any = release("raiz");
    document.components.schemas = schemas;
    document.paths["/v1/raiz/things"].post = {
      ...document.paths["/v1/raiz/things"].get, operationId: "raiz.createThing",
      requestBody: { required: true, content: { "application/json": { schema } } },
    };
    const { fields, needs } = preparePublicOpenApi(document).operations.find((op) => op.verb === "createThing")!;
    return { fields: Object.fromEntries(fields.map((field) => [field.flag, field])), needs };
  };
  const body = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object", properties, required, additionalProperties: false });

  test("what an object holds, a map, a list of numbers and any value", () => {
    const { fields, needs } = optionsOfBody(
      body({
        patient: { anyOf: [body({ name: text, documentTypeId: { ...text, description: "Its kind." } }, ["name"]), { type: "null" }], description: "Whose it is. More." },
        patientId: text, days: { type: "array", items: { type: "integer" } }, value: { anyOf: [text, { type: "number" }] },
        labels: { type: "object", patternProperties: { ".*": text } }, rules: { type: "array", items: body({ id: text }) },
        settings: body({ a: text, deep: body({ b: body({ c: text }) }) }), apiKey: body({ header: text, value: text }),
        authentication: { anyOf: [body({ type: text }), body({ type: text, clientSecret: text })] },
      }, ["patient", "rules"]),
    );
    expect(Object.fromEntries(Object.values(fields).map(({ flag, kind, at }) => [flag, [kind, at]]))).toEqual({
      "patient-name": ["string", "/patient/name"], "patient-document-type": ["string", "/patient/documentTypeId"],
      "patient-id": ["string", "/patientId"], days: ["list", "/days"], value: ["any", "/value"], labels: ["map", "/labels"],
      "api-key-header": ["string", "/apiKey/header"], "api-key-value": ["string", "/apiKey/value"],
      // What is deeper is JSON, and says what it looks like.
      rules: ["json", "/rules"], settings: ["json", "/settings"], authentication: ["json", "/authentication"],
    });
    expect([fields.rules.shape, fields.settings.shape]).toEqual(["[{id?}]", "{a?, deep?: {b?: {c?}}}"]);
    expect(fields["patient-name"]).toMatchObject({ required: true, description: "The patient's name. Whose it is." });
    expect(fields["patient-document-type"]).toMatchObject({ required: false, description: "Its kind." });
    expect([fields.days.of, fields.labels.of]).toEqual(["integer", "string"]);
    expect([fields["api-key-value"].secret, fields["api-key-header"].secret]).toEqual([true, undefined]);
    // How something is called is a credential, whole.
    expect([fields.authentication.secret, fields.settings.secret]).toEqual([true, undefined]);
    expect(needs).toEqual([[{ flag: "patient-name" }, { flag: "rules" }]]);
  });
  test("a text that lists names with commas is a list of them", () => {
    const listed = (pattern: string) => ({ ...text, pattern });
    const { fields } = optionsOfBody(
      body({
        expand: listed("^(messages|recording)(,(messages|recording))*$"), language: listed("^[a-z]{2}(-([A-Z]{2}))?$"),
        groupBy: listed("^(outcome|fact:[a-z]+)$"), odd: listed("^(one|two)(,(one|other))*$"),
      }),
    );
    expect(fields.expand).toMatchObject({ kind: "list", of: "string", choices: ["messages", "recording"], joined: true });
    for (const flag of ["language", "group-by", "odd"]) {
      expect(fields[flag], flag).toMatchObject({ kind: "string" });
    }
  });
  test("a file is one option, whatever holds its bytes, and a message has one for each kind of part", () => {
    const file = body({ data: bytes, mediaType: { anyOf: [{ const: "application/pdf" }, { const: "image/png" }] }, name: text }, ["data", "mediaType", "name"]);
    const part = (type: string, more: Record<string, unknown>) => body({ type: { const: type }, ...more }, ["type", ...Object.keys(more)]);
    const { fields, needs } = optionsOfBody(
      body({ file: { $ref: "#/components/schemas/File" }, scan: { type: "string", description: "Base64 of a scan." }, parts: { type: "array", items: { anyOf: [part("text", { text }), part("photo", { data: bytes })] } } }),
      { File: file },
    );
    expect(fields.file).toMatchObject({ kind: "file", at: "/file/data", description: "PDF or PNG, up to 0 kB." });
    expect(fields.scan).toMatchObject({ kind: "file", at: "/scan" });
    expect(fields.text).toMatchObject({ kind: "string", at: "/parts/-/text", item: { type: "text" } });
    expect(fields.photo).toMatchObject({ kind: "file", at: "/parts/-/data", item: { type: "photo" } });
    expect(needs).toEqual([[{ flag: "text" }]]);
  });
  test("a range is an option for each of its bounds, and the time a question is about is always the same two", () => {
    const moment = (description: string) => ({ ...text, description, examples: ["2026-12-23", "2026-12-23T08:00:00Z"] });
    const range = (bound: (description: string) => object) => ({
      type: "object",
      properties: {
        gt: bound("Only what is above this value."), gte: bound("Only what is this value or above it."),
        lt: bound("Only what is below this value."), lte: bound("Only what is this value or below it."),
      },
      additionalProperties: false,
    });
    const asked = (ranges: Record<string, unknown>) => {
      const document: any = release("sura");
      const get = document.paths["/v1/integrations/sura/things"].get;
      get.description = "The things of the days from `issuedOn[gte]`.";
      get.parameters = Object.entries(ranges).map(([name, schema]) => ({
        name, in: "query", style: "deepObject", explode: true, schema,
      }));
      return preparePublicOpenApi(document).operations[0];
    };
    const count = range((description) => ({ type: "integer", description }));
    const { fields, query, description } = asked({ issuedOn: range(moment), thingCount: count });
    expect(description).toBe("The things of the days from `--since`.");
    expect(query).toEqual({ issuedOn: "deepObject", thingCount: "deepObject" });
    expect(fields.map(({ flag, at, kind, format }) => [flag, at, kind, format])).toEqual([
      ["issued-on-gt", "/issuedOn/gt", "string", "moment"], ["since", "/issuedOn/gte", "string", "moment"],
      ["issued-on-lt", "/issuedOn/lt", "string", "moment"], ["until", "/issuedOn/lte", "string", "moment"],
      ["thing-count-gt", "/thingCount/gt", "integer", undefined], ["thing-count-gte", "/thingCount/gte", "integer", undefined],
      ["thing-count-lt", "/thingCount/lt", "integer", undefined], ["thing-count-lte", "/thingCount/lte", "integer", undefined],
    ]);
    expect(fields[1].description).toBe("Issued on: only what is this value or above it.");
    // With two ranges of time nobody could tell which one those would be of.
    const flags = asked({ issuedOn: range(moment), endedAt: range(moment) }).fields.map(({ flag }) => flag);
    expect(flags).not.toContain("since");
    // An object that a query cannot say one by one has no command.
    expect(() => asked({ issuedOn: { type: "object", properties: { gte: body({ day: text }) } } })).toThrow("no operation");
  });
  test("a union offers the options of every branch, and says which ask for which", () => {
    const kind = (name: string) => ({ type: "string", const: name });
    const { fields, needs } = optionsOfBody({
      anyOf: [body({ kind: kind("phone"), phone: text, reason: text }, ["kind", "phone", "reason"]), body({ kind: kind("country"), country: text, reason: text }, ["kind", "country", "reason"])],
    });
    expect(fields.kind).toMatchObject({ choices: ["phone", "country"], required: true });
    expect([fields.phone.required, fields.reason.required]).toEqual([false, true]);
    expect([fields.phone.description, fields.reason.description]).toEqual(["Only with --kind phone.", ""]);
    expect(needs).toEqual([
      [{ flag: "kind", value: "phone" }, { flag: "phone" }, { flag: "reason" }],
      [{ flag: "kind", value: "country" }, { flag: "country" }, { flag: "reason" }],
    ]);
  });
});
test("what a change left is seen where its id leads, with what it changed", () => {
  const document: any = release("raiz");
  const things = document.paths["/v1/raiz/things"].get;
  const id = (prefix: string) => ({ type: "string", pattern: `^${prefix}_[a-z0-9]+$` });
  const answers = (schema: unknown) => ({ 200: { description: "It.", content: { "application/json": { schema } } } });
  const one = (name: string, prefix: string) => ({ name, in: "path", required: true, schema: id(prefix) });
  const add = (path: string, method: string, operationId: string, more: Record<string, unknown>) => {
    document.paths[`/v1/raiz/${path}`] = { ...document.paths[`/v1/raiz/${path}`], [method]: { ...things, operationId: `raiz.${operationId}`, ...more } };
  };
  const task = answers({ type: "object", properties: { id: id("job"), status: { type: "string" } } });
  add("tasks/{taskId}", "get", "getTask", { parameters: [one("taskId", "job")] });
  add("tasks", "get", "listTasks", {});
  add("contacts/{contactId}", "get", "getContact", { parameters: [one("contactId", "cnt")] });
  add("contacts/import", "post", "importContacts", { responses: task });
  const expand = { name: "expand", in: "query", schema: { type: "string", enum: ["messages", "facts"] } };
  add("conversations/{conversationId}", "get", "getConversation", { parameters: [one("conversationId", "cnv"), expand] });
  add("conversations/{conversationId}/send", "post", "sendMessage", { parameters: [one("conversationId", "cnv")], responses: answers({ type: "object", properties: { id: id("msg") } }) });
  const operations = Object.fromEntries(preparePublicOpenApi(document).operations.map((op) => [op.verb, op]));
  // A task does the import, so it is started, and the task says when it is done.
  expect(operations.importContacts).toMatchObject({ outcome: "started", inspect: { command: ["saman", "tasks", "get"], list: ["saman", "tasks", "list"] } });
  expect(operations.sendMessage).toMatchObject({ outcome: "sent", inspect: { command: ["saman", "conversations", "get"], options: ["--expand", "messages"] } });
});
