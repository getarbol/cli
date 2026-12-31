import { describe, expect, test } from "bun:test";

import { commandOf, optionsOf, singular } from "../generation/names";
import { preparePublicOpenApi } from "../generation/public-openapi";

/** One published GET list of `things` under a service, as the API publishes it: standard OpenAPI only. */
function list(namespace: string) {
  const product = ["saman", "caoba", "manglar"].includes(namespace);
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
        `/v1/${["saman", "caoba", "manglar"].includes(namespace) ? "" : "integrations/"}${namespace}/things`,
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
  test("a name is <namespace>.<native id>, under the namespace's path and the path of its resource", () => {
    const document: any = release("caoba");
    const get = document.paths["/v1/caoba/things"].get;
    for (const wrong of ["saman.listThings", "saman.things.list", "caoba.others.list", "caoba.things.parts.list", "caoba.Things.list", "caoba..list", "listThings"]) {
      get.operationId = wrong;
      expect(() => preparePublicOpenApi(document), wrong).toThrow("no valid public name");
    }
    for (const id of ["caoba.listThings", "caoba.things.list"]) {
      get.operationId = id;
      expect(preparePublicOpenApi(document).operations[0].command, id).toEqual(["caoba", "things", "list"]);
    }
  });
  test("what is of every integration is integrations.<native id>, at the root of its paths", () => {
    const document: any = release("sura");
    const listing = structuredClone(document.paths["/v1/integrations/sura/things"]);
    listing.get.operationId = "integrations.list";
    document.paths["/v1/integrations"] = listing;
    const { operations } = preparePublicOpenApi(document);
    expect(operations.map((operation) => operation.command.join(" ")).toSorted()).toEqual([
      "integrations list",
      "sura things list",
    ]);
    // A provider cannot be called as the whole is, nor can an operation be out of its path.
    listing.get.operationId = "integrations.integrations.list";
    expect(() => preparePublicOpenApi(document)).toThrow("no valid public name");
    delete document.paths["/v1/integrations"];
    document.paths["/v1/integrationsx"] = listing;
    listing.get.operationId = "integrations.list";
    expect(() => preparePublicOpenApi(document)).toThrow("no valid public name");
  });
  test("reject normalized collisions", () => {
    expect(() => preparePublicOpenApi(release("demo-provider", "demoprovider"))).toThrow(
      "normalized SDK collision",
    );
  });
});
test("permissions come from security, each scheme known by its type", () => {
  const document = release("caoba");
  const get = document.paths["/v1/caoba/things"].get;
  get.security = [
    { oauth2: ["caoba:things:read"] }, { oauth2: ["caoba:things:write"] },
    { apiKey: ["caoba:things:read"] }, { apiKey: ["caoba:things:write"] },
  ];
  expect(preparePublicOpenApi(document).operations[0]).toMatchObject({
    allowUserSession: true,
    allowApiKey: true,
    scopes: ["caoba:things:read", "caoba:things:write"],
    scopeMatch: "any",
    effect: "read",
  });
  get.security = [{ oauth2: ["caoba:things:read", "caoba:things:write"] }];
  expect(preparePublicOpenApi(document).operations[0]).toMatchObject({ allowApiKey: false, scopeMatch: "all" });
  get.security = [{ apiKey: ["manglar:inbox:write"] }];
  expect(preparePublicOpenApi(document).operations[0]).toMatchObject({
    allowUserSession: false, scopes: ["manglar:inbox:write"], scopeMatch: "any",
  });
  // Names do not matter, types do: other names, with a key that lists no permission.
  const renamed = release("caoba");
  renamed.components = { securitySchemes: {
    arbolHuman: { type: "oauth2", flows: {} }, workosApiKey: { type: "http", scheme: "bearer" },
  } };
  renamed.paths["/v1/caoba/things"].get.security = [{ arbolHuman: ["a:b:c"] }, { workosApiKey: [] }];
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
  const document: any = release("caoba");
  document.components = {
    ...document.components,
    schemas: {
      Body: { type: "object", properties: { name: { type: "string" } }, required: ["name"], additionalProperties: false },
    },
  };
  document.paths["/v1/caoba/things/{thingId}/rename"] = {
    post: {
      ...list("caoba").get,
      operationId: "caoba.renameThing",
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
  const document: any = release("caoba");
  const list = document.paths["/v1/caoba/things"].get;
  list.parameters = [{ name: "cursor", in: "query", schema: { type: "string" } }];
  list.responses[200].content["application/json"].schema = {
    type: "object",
    properties: { data: { type: "array", items: {} }, pageInfo: { type: "object" } },
  };
  const thing = { ...release("caoba").paths["/v1/caoba/things"].get, parameters: [{ name: "thingId", in: "path", required: true, schema: { type: "string" } }] };
  document.paths["/v1/caoba/things/{thingId}"] = {
    get: { ...thing, operationId: "caoba.getThing" },
    patch: { ...thing, operationId: "caoba.updateThingStatus" },
    delete: { ...thing, operationId: "caoba.deleteThing" },
  };
  const operations = Object.fromEntries(preparePublicOpenApi(document).operations.map((op) => [op.verb, op]));
  expect(operations.listThings.listing).toEqual({ items: "data", after: "cursor" });
  // A page may only say that there are more: the next one starts after its last item.
  list.parameters = [{ name: "startingAfter", in: "query", schema: { type: "string" } }];
  list.responses[200].content["application/json"].schema.properties = { data: { type: "array", items: {} }, hasMore: { type: "boolean" } };
  const [byItem] = preparePublicOpenApi(document).operations.filter((op) => op.verb === "listThings");
  expect(byItem.listing).toEqual({ items: "data", after: "startingAfter" });
  expect(byItem.fields).toMatchObject([{ name: "startingAfter", flag: "next" }]);
  // Or give the next page, whether there is more now or not.
  list.parameters = [{ name: "page", in: "query", schema: { type: "string" } }];
  list.responses[200].content["application/json"].schema.properties.nextPage = { type: ["string", "null"] };
  const [byPage] = preparePublicOpenApi(document).operations.filter((op) => op.verb === "listThings");
  expect(byPage.listing).toEqual({ items: "data", after: "page" });
  expect(byPage.fields).toMatchObject([{ name: "page", flag: "next" }]);
  expect(operations.updateThingStatus.inspect).toEqual({
    command: ["caoba", "things", "get"], pathFields: ["thingId"], options: [], resource: "thing", list: ["caoba", "things", "list"],
  });
  expect(operations.deleteThing).toMatchObject({ outcome: "deleted", inspect: { command: ["caoba", "things", "list"] } });
  expect(operations.getThing.inspect).toBeNull();
});
test("a question changes nothing, also when its word changes anything else", () => {
  const document: any = release("caoba", "manglar");
  const post = (operationId: string, path: string, summary: string) => {
    const [service] = operationId.split(".");
    document.paths[path] = { post: { ...list(service).get, operationId, summary } };
  };
  post("manglar.queries.complete", "/v1/manglar/queries/complete", "Ask which attentions are incomplete");
  post("manglar.codes.translate", "/v1/manglar/codes/translate", "Get the translations of codes");
  post("caoba.encounters.complete", "/v1/caoba/encounters/complete", "Complete an encounter");
  post("caoba.documents.read", "/v1/caoba/documents/read", "Read a document");
  const operations = Object.fromEntries(preparePublicOpenApi(document).operations.map((op) => [op.id, op]));
  expect(operations["manglar.queries.complete"]).toMatchObject({ question: true, outcome: null });
  expect(operations["caoba.encounters.complete"]).toMatchObject({ question: false, outcome: "completed" });
  expect(operations["caoba.documents.read"]).toMatchObject({ question: true, outcome: null });
  // A POST that gets something is titled by somebody, and not from its method.
  expect(operations["manglar.codes.translate"]).toMatchObject({ question: true, title: "Get the translations of codes" });
});
test("a command is where its resource is, and its action is the API's own word", () => {
  for (const [id, path, command] of [
    ["caoba.getAppointment", "/v1/caoba/appointments/{appointmentId}", "caoba appointments get"],
    // One that says its resource is the command, however deep the resource is and whatever its route ends in.
    ["saman.agents.publish", "/v1/saman/agents/{agentId}/publish", "saman agents publish"],
    ["saman.agents.versions.restore", "/v1/saman/agents/{agentId}/versions/{agentVersionId}/restore", "saman agents versions restore"],
    ["saman.conversations.messages.list", "/v1/saman/conversations/{conversationId}/messages", "saman conversations messages list"],
    ["saman.reports.sendDaily", "/v1/saman/reports/send-daily", "saman reports send-daily"],
    ["saman.testSessions.create", "/v1/saman/test-sessions", "saman test-sessions create"],
    // What it reads is a word of its own, and never fused to the action.
    ["amate.embed.getDraft", "/v1/amate/embed/encounters/{encounterId}/draft", "amate embed draft get"],
    ["caoba.changeAppointmentStatus", "/v1/caoba/appointments/{id}/change-status", "caoba appointments change-status"],
    ["manglar.runSql", "/v1/manglar/sql", "manglar sql run"],
    ["manglar.getMedicine", "/v1/manglar/catalogs/{country}/{source}/medicines/{code}", "manglar catalogs medicines get"],
    ["integrations.sura.lookupAuthorizations", "/v1/integrations/sura/authorizations/lookup", "sura authorizations lookup"],
    // Nothing can be called inside a command, so an action inside another is beside it.
    ["caoba.importPatients", "/v1/caoba/patients/import", "caoba patients import"],
    ["caoba.previewPatientImport", "/v1/caoba/patients/import/preview", "caoba patients preview-import"],
    ["caoba.correctPatient", "/v1/caoba/patients/{patientId}/correct", "caoba patients correct"],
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
  const document: any = release("caoba");
  const text = (description: string) => ({ type: "string", description });
  document.paths["/v1/caoba/things"].get.parameters = [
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
  const document: any = release("caoba", "saman");
  const list = document.paths["/v1/caoba/things"].get;
  document.paths["/v1/caoba/things/{thingId}"] = {
    patch: {
      ...list, operationId: "caoba.updateThing",
      description:
        "Change `thingId`. Pair startsAt with `endsAt`; see `list_things`, or listThings. A `status` is a word. `GET /v1/none` is not one.",
      parameters: [
        { name: "thingId", in: "path", required: true, schema: { type: "string" } },
        { name: "startsAt", in: "query", schema: { type: "string" } },
        { name: "endsAt", in: "query", schema: { type: "string" } },
        { name: "status", in: "query", schema: { type: "string" } },
        { name: "ownerId", in: "query", schema: { type: "string", description: "Whose it is, by its id in `GET /v1/saman/things`." } },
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
test("what is spoken of by its resource is a command, and a bound or a page is its option", () => {
  const document: any = release("saman");
  const text = { type: "string" };
  const list = { ...document.paths["/v1/saman/things"].get, operationId: "saman.things.list" };
  const id = { type: "string", pattern: "^thg_[a-z0-9]+$" };
  const thing = { name: "thingId", in: "path", required: true, schema: id };
  const partId = { name: "thingPartId", in: "path", required: true, schema: text };
  document.paths["/v1/saman/things"].get = {
    ...list,
    description: "By `startedAt[gte]`; bring more with `expand=data.owner`. See `things.parts.list`, or `things.parts` and `data.owner`. Ask again with `page`: a page is a page.",
    parameters: [
      { name: "page", in: "query", schema: text },
      { name: "startedAt", in: "query", style: "deepObject", schema: { type: "object", properties: { gte: text, lt: text } } },
    ],
  };
  document.paths["/v1/saman/things/{thingId}"] = { get: { ...list, operationId: "saman.things.get", parameters: [thing] } };
  document.paths["/v1/saman/things/{thingId}/parts"] = {
    get: { ...list, operationId: "saman.things.parts.list", parameters: [thing, { name: "madeFor", in: "query", schema: id }] },
  };
  document.paths["/v1/saman/owners"] = {
    get: {
      ...list, operationId: "saman.owners.list",
      parameters: [
        { name: "thing", in: "query", schema: id },
        { name: "things", in: "query", explode: false, schema: { type: "array", items: id } },
      ],
    },
  };
  document.paths["/v1/saman/things/{thingId}/parts/{thingPartId}"] = {
    get: { ...list, operationId: "saman.things.parts.get", parameters: [thing, partId] },
  };
  const operations = Object.fromEntries(preparePublicOpenApi(document).operations.map((op) => [op.id, op]));
  expect(operations["saman.things.list"].description).toBe(
    "By `--started-at-gte`; bring more with `--expand data.owner`. See `arbol saman things parts list`, or `things.parts` and `data.owner`. Ask again with `--next`: a page is a page.",
  );
  // What takes an id says where it is, also when its name does not say that it is one, and one inside another too.
  expect(operations["saman.things.parts.list"].fields).toMatchObject([{ flag: "made-for", from: ["saman", "things", "list"] }]);
  expect(operations["saman.owners.list"].fields).toMatchObject(
    ["thing", "things"].map((flag) => ({ flag, from: ["saman", "things", "list"] })),
  );
  expect(operations["saman.things.parts.get"].pathFields.map(({ label, from }) => [label, from?.join(" ")])).toEqual([
    ["thing", "saman things list"], ["thing-part", "saman things parts list"],
  ]);
});
describe("the options of an input", () => {
  const text = { type: "string" };
  const bytes = { type: "string", contentEncoding: "base64", maxLength: 400 };
  /** The options of an operation whose body is this schema: its flags with their kinds and places, and its needs. */
  const optionsOfBody = (schema: unknown, schemas: Record<string, unknown> = {}) => {
    const document: any = release("saman");
    document.components.schemas = schemas;
    document.paths["/v1/saman/things"].post = {
      ...document.paths["/v1/saman/things"].get, operationId: "saman.createThing",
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
      const document: any = release("saman");
      document.paths["/v1/saman/things"].get.parameters = Object.entries(ranges).map(([name, schema]) => ({
        name, in: "query", style: "deepObject", explode: true, schema,
      }));
      return preparePublicOpenApi(document).operations[0];
    };
    const count = range((description) => ({ type: "integer", description }));
    const { fields, query } = asked({ startedAt: range(moment), messageCount: count });
    expect(query).toEqual({ startedAt: "deepObject", messageCount: "deepObject" });
    expect(fields.map(({ flag, at, kind, format }) => [flag, at, kind, format])).toEqual([
      ["started-at-gt", "/startedAt/gt", "string", "moment"], ["since", "/startedAt/gte", "string", "moment"],
      ["started-at-lt", "/startedAt/lt", "string", "moment"], ["until", "/startedAt/lte", "string", "moment"],
      ["message-count-gt", "/messageCount/gt", "integer", undefined], ["message-count-gte", "/messageCount/gte", "integer", undefined],
      ["message-count-lt", "/messageCount/lt", "integer", undefined], ["message-count-lte", "/messageCount/lte", "integer", undefined],
    ]);
    expect([fields[1].description, fields[4].description]).toEqual([
      "Started at: only what is this value or above it.", "Message count: only what is above this value.",
    ]);
    // A bound may be a day or an instant, and the first says what the range is of. Of when a thing happens and when it
    // was written down, a question is about the first.
    const either = (description: string) => ({ description, anyOf: [{ ...text, format: "date" }, { ...text, format: "date-time" }] });
    const both = asked({ createdAt: range(either), startsAt: { ...range(either), description: "At most 93 days." } }).fields;
    expect(both.map(({ flag, format }) => [flag, format])).toEqual(
      ["created-at-gt", "created-at-gte", "created-at-lt", "created-at-lte", "starts-at-gt", "since", "starts-at-lt", "until"]
        .map((flag) => [flag, "moment"]),
    );
    expect(both.slice(5, 7).map(({ description }) => description)).toEqual([
      "Starts at: only what is this value or above it. At most 93 days.", "Starts at: only what is below this value.",
    ]);
    // With two ranges of time nobody could tell which one those would be of.
    expect(asked({ startedAt: range(moment), endedAt: range(moment) }).fields.map(({ flag }) => flag)).toEqual([
      "started-at-gt", "started-at-gte", "started-at-lt", "started-at-lte", "ended-at-gt", "ended-at-gte", "ended-at-lt", "ended-at-lte",
    ]);
    // An object that a query cannot say one by one has no command.
    expect(() => asked({ startedAt: { type: "object", properties: { gte: body({ day: text }) } } })).toThrow("no operation");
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
  const document: any = release("saman");
  const things = document.paths["/v1/saman/things"].get;
  const id = (prefix: string) => ({ type: "string", pattern: `^${prefix}_[a-z0-9]+$` });
  const answers = (schema: unknown) => ({ 200: { description: "It.", content: { "application/json": { schema } } } });
  const one = (name: string, prefix: string) => ({ name, in: "path", required: true, schema: id(prefix) });
  const add = (path: string, method: string, operationId: string, more: Record<string, unknown>) => {
    document.paths[`/v1/saman/${path}`] = { ...document.paths[`/v1/saman/${path}`], [method]: { ...things, operationId: `saman.${operationId}`, ...more } };
  };
  const task = answers({ type: "object", properties: { id: id("job"), status: { type: "string" } } });
  add("tasks/{taskId}", "get", "tasks.get", { parameters: [one("taskId", "job")] });
  add("tasks", "get", "tasks.list", {});
  add("contacts/{contactId}", "get", "contacts.get", { parameters: [one("contactId", "cnt")] });
  add("contacts/import", "post", "contacts.import", { responses: task });
  const expand = { name: "expand", in: "query", schema: { type: "string", enum: ["messages", "facts"] } };
  add("conversations/{conversationId}", "get", "conversations.get", { parameters: [one("conversationId", "cnv"), expand] });
  add("conversations/{conversationId}/send", "post", "sendMessage", { parameters: [one("conversationId", "cnv")], responses: answers({ type: "object", properties: { id: id("msg") } }) });
  add("agents/{agentId}", "get", "agents.get", { parameters: [one("agentId", "agt")] });
  const version = { responses: answers({ type: "object", properties: { id: id("agt") } }), parameters: [one("agentId", "agt"), one("agentVersionId", "agv")] };
  add("agents/{agentId}/versions/{agentVersionId}/restore", "post", "agents.versions.restore", version);
  add("reports", "get", "reports.get", { parameters: [{ name: "name", in: "query", required: true, schema: { type: "string" } }] });
  add("reports/send-daily", "post", "reports.sendDaily", { responses: answers({ type: "object", properties: { queued: { type: "boolean" } } }) });
  const operations = Object.fromEntries(preparePublicOpenApi(document).operations.map((op) => [op.id.replace("saman.", ""), op]));
  // A task does the import, so it is started, and the task says when it is done.
  expect(operations["contacts.import"]).toMatchObject({ outcome: "started", inspect: { command: ["saman", "tasks", "get"], list: ["saman", "tasks", "list"] } });
  // The Agent has another content, and it is the Agent that shows it.
  expect(operations["agents.versions.restore"]).toMatchObject({ outcome: "restored", inspect: { command: ["saman", "agents", "get"], pathFields: ["agentId"] } });
  // One that needs an option of its own shows nothing by itself.
  expect(operations["reports.sendDaily"]).toMatchObject({ outcome: "sent", inspect: null });
  expect(operations.sendMessage).toMatchObject({ outcome: "sent", inspect: { command: ["saman", "conversations", "get"], options: ["--expand", "messages"] } });
});
