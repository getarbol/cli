//! The commands Forge generated from the Arbol API's OpenAPI, carried in the binary.

use std::{collections::BTreeMap, io::Read, sync::LazyLock};

use serde::Deserialize;
use serde_json::{Map, Value, value::RawValue};

/// The API release the commands were generated from.
pub const RELEASE: &str = env!("ARBOL_RELEASE");

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Command {
    pub operation: String,
    pub title: String,
    pub description: String,
    pub method: String,
    pub path: String,
    /// The input fields the path carries, in its order: the command's arguments.
    pub path_fields: Vec<Argument>,
    pub query: Map<String, Value>,
    /// The input fields sent as headers, by the header's name.
    pub headers: Map<String, Value>,
    pub body: Option<Body>,
    /// The answer is a file's bytes.
    pub download: bool,
    pub effect: Effect,
    /// It only answers, whatever its method: a lost answer leaves nothing to check.
    pub question: bool,
    /// What a successful call did (`created`); none when it only answers a question.
    pub outcome: Option<String>,
    pub inspect: Option<Inspect>,
    /// The field of the answer that holds a list's items; empty when the answer is the list.
    pub items: Option<String>,
    /// The input field that says where a page starts, when each answer is one: `cursor` or `page`, which the page
    /// before gave, or `startingAfter`, the id of its last item.
    pub after: Option<String>,
    /// What a person reads before it goes ahead; none when it needs no approval.
    pub confirmation: Option<String>,
    pub deprecated: bool,
    pub authorization: Authorization,
    pub fields: Vec<Field>,
    /// The options it cannot do without: one list, or one for each branch when its input is a union.
    pub needs: Vec<Vec<Need>>,
    pub input_schema: Value,
    pub result_schema: Value,
}

impl Command {
    /// Whether the API refuses the change without a key that tells it apart from its repetition.
    pub fn needs_key(&self) -> bool {
        let branches =
            ["anyOf", "oneOf"].iter().filter_map(|key| self.input_schema[key].as_array()).flatten();
        let required = std::iter::once(&self.input_schema).chain(branches).map(|schema| &schema["required"]);
        required.filter_map(Value::as_array).flatten().any(|field| field == "idempotencyKey")
    }
}

/// An argument: the input field it fills, and what it is called (`appointment`).
#[derive(Debug, Deserialize)]
pub struct Argument {
    pub name: String,
    pub label: String,
    pub description: String,
    /// The command that lists what its id names.
    pub from: Option<Vec<String>>,
}

#[derive(Debug, Clone, Copy, PartialEq, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Body {
    Json,
    OptionalJson,
    File,
}

#[derive(Debug, Clone, Copy, PartialEq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Effect {
    Read,
    Write,
    Delete,
}

/// The command that shows what a change left behind.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Inspect {
    pub command: Vec<String>,
    pub path_fields: Vec<String>,
    /// Words after its arguments, when it shows the change only if it is asked to.
    pub options: Vec<String>,
    pub resource: String,
    /// The command that lists what there is, for a change whose id nobody knows.
    pub list: Option<Vec<String>>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Authorization {
    pub allow_user_session: bool,
    pub allow_api_key: bool,
    /// The permissions it needs: any of them, or every one.
    pub scopes: Vec<String>,
    pub scope_match: ScopeMatch,
}

#[derive(Debug, Clone, Copy, PartialEq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ScopeMatch {
    Any,
    All,
}

#[derive(Debug, Clone, Copy, PartialEq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    String,
    Integer,
    Number,
    Boolean,
    /// Any JSON value; what is not JSON is text.
    Any,
    List,
    /// `KEY=VALUE` pairs.
    Map,
    /// A file, whose bytes go in the input.
    File,
    /// What is too deep for options of its own.
    Json,
}

/// An option a command cannot do without, and its value when it can only be one.
#[derive(Debug, Clone, Deserialize)]
pub struct Need {
    pub flag: String,
    pub value: Option<Value>,
}

/// An input field a command takes as an option.
#[derive(Debug, Clone, Deserialize)]
pub struct Field {
    /// Its names in the input: `patient.documentNumber`.
    pub name: String,
    /// Where its value goes, as a JSON Pointer; a `-` is a new item of a list.
    pub at: String,
    /// What that new item holds besides.
    pub item: Option<Map<String, Value>>,
    pub flag: String,
    pub kind: Kind,
    /// What each item of a list, or each value of a map, is.
    pub of: Option<Kind>,
    /// What a JSON value looks like: `[{kind, from, to, date?}]`.
    pub shape: Option<String>,
    pub required: bool,
    pub description: String,
    pub format: Option<String>,
    /// A credential: read from a pipe, never typed in the command.
    #[serde(default)]
    pub secret: bool,
    /// It takes `null`, which only the JSON can say.
    #[serde(default)]
    pub nullable: bool,
    pub choices: Option<Vec<Value>>,
    /// The API takes its list as one text, with commas.
    #[serde(default)]
    pub joined: bool,
    pub default: Option<Value>,
    /// The command that lists what its id names.
    pub from: Option<Vec<String>>,
}

impl Field {
    /// Its own name, without those of what holds it.
    pub fn own_name(&self) -> &str {
        self.name.rsplit('.').next().unwrap_or(&self.name)
    }

    /// The value it has in an input.
    pub fn value<'a>(&self, input: &'a Map<String, Value>) -> Option<&'a Value> {
        let mut names = self.at.split('/').skip(1);
        let first = input.get(names.next()?)?;
        names.try_fold(first, |value, name| value.get(name))
    }
}

type Packed = BTreeMap<String, Box<RawValue>>;

fn unpack(bytes: &[u8]) -> Packed {
    let mut text = String::new();
    flate2::read::DeflateDecoder::new(bytes).read_to_string(&mut text).expect("the binary's own data");
    serde_json::from_str(&text).expect("the binary's own data")
}

/// A command, as every run knows it.
#[derive(Debug, Deserialize)]
pub struct Entry {
    pub name: String,
    pub title: String,
    pub operation: String,
}

/// The insurer or system an operation asks: `integrations.sura.listServices` asks `sura`.
/// `integrations.listIntegrations` asks none.
pub fn provider(operation: &str) -> Option<&str> {
    operation.strip_prefix("integrations.")?.split_once('.').map(|(provider, _)| provider)
}

/// Every integration that has commands, by name.
pub fn providers() -> Vec<&'static str> {
    let mut names: Vec<&str> = index().iter().filter_map(|entry| provider(&entry.operation)).collect();
    names.sort_unstable();
    names.dedup();
    names
}

static INDEX: LazyLock<Vec<Entry>> = LazyLock::new(|| {
    serde_json::from_str(include_str!(concat!(env!("OUT_DIR"), "/index.json")))
        .expect("the binary's own data")
});
static COMMANDS: LazyLock<Packed> =
    LazyLock::new(|| unpack(include_bytes!(concat!(env!("OUT_DIR"), "/commands.deflate"))));
static SCHEMAS: LazyLock<Packed> =
    LazyLock::new(|| unpack(include_bytes!(concat!(env!("OUT_DIR"), "/schemas.deflate"))));

pub fn index() -> &'static [Entry] {
    &INDEX
}

/// A command by name. What it needs to know of a file it sends is read from the file itself.
pub fn command(name: &str) -> Option<Command> {
    let text = COMMANDS.get(name)?;
    let mut command: Command = serde_json::from_str(text.get()).expect("the binary's own data");
    if command.after.is_some() {
        for field in &mut command.fields {
            field.description = match field.name.as_str() {
                "limit" => "How many to get in all, whatever pages it takes".into(),
                "cursor" => "Start after this cursor, which the page before gave".into(),
                "startingAfter" => "Start after this one, the last of the page before".into(),
                "endingBefore" => "End before this one, the first of the page after".into(),
                _ => continue,
            };
        }
    }
    // What a change must be told apart by is made when nobody gives it.
    let mut made = Vec::new();
    if command.needs_key() {
        for field in command.fields.iter_mut().filter(|field| field.name == "idempotencyKey") {
            made.push(field.flag.clone());
            field.required = false;
            field.description =
                "What tells this change apart: repeating it with the same key does it once (default: a new one)".into();
        }
    }
    if command.body == Some(Body::File) {
        for field in &mut command.fields {
            let read = match field.name.as_str() {
                "contentType" => "The file's media type (default: by its extension)",
                "fileName" => "The name to keep it under (default: the file's own)",
                _ => continue,
            };
            made.push(field.flag.clone());
            field.required = false;
            field.description = read.into();
        }
    }
    let file = (command.body == Some(Body::File)).then(|| Need { flag: "file".into(), value: None });
    for needs in &mut command.needs {
        needs.retain(|need| !made.contains(&need.flag));
        needs.extend(file.clone());
    }
    Some(command)
}

/// What a command says of itself, without its schemas: what a search goes through.
#[derive(Debug, Deserialize)]
pub struct Texts {
    pub operation: String,
    pub description: String,
    pub effect: Effect,
    pub question: bool,
    pub fields: Vec<Named>,
}

#[derive(Debug, Deserialize)]
pub struct Named {
    pub flag: String,
    pub choices: Option<Vec<Value>>,
}

pub fn texts(name: &str) -> Option<Texts> {
    Some(serde_json::from_str(COMMANDS.get(name)?.get()).expect("the binary's own data"))
}

/// Whether a request is one of a command that needs a person's approval.
pub fn needs_approval(method: &str, path: &str) -> bool {
    #[derive(Deserialize)]
    struct Route {
        method: String,
        path: String,
        confirmation: Option<String>,
    }
    let given: Vec<&str> = path.split('/').collect();
    COMMANDS.values().any(|text| {
        let route: Route = serde_json::from_str(text.get()).expect("the binary's own data");
        let own: Vec<&str> = route.path.split('/').collect();
        route.confirmation.is_some()
            && route.method == method
            && own.len() == given.len()
            && own.iter().zip(&given).all(|(own, given)| own == given || own.starts_with('{'))
    })
}

/// Every command, in order.
pub fn commands() -> impl Iterator<Item = (&'static str, Command)> {
    INDEX.iter().map(|entry| (entry.name.as_str(), command(&entry.name).expect("a command of the index")))
}

/// The route of the operation a request calls, `/v1/amate/patients/{patientId}`: its path without the ids in it.
pub fn route(method: &str, path: &str) -> Option<String> {
    let calls = |route: &str| {
        route.split('/').count() == path.split('/').count()
            && route
                .split('/')
                .zip(path.split('/'))
                .all(|(name, value)| name.starts_with('{') || name == value)
    };
    commands()
        .filter(|(_, command)| command.method == method && calls(&command.path))
        .map(|(_, command)| command.path)
        // `/contacts/count` is also `/contacts/{contactId}`.
        .min_by_key(|route| route.matches('{').count())
}

/// The component schemas a schema reaches through its references, so that each one resolves beside it.
pub fn reached(schema: &Value) -> Map<String, Value> {
    fn references<'a>(value: &'a Value, found: &mut Vec<&'a str>) {
        match value {
            Value::Array(items) => items.iter().for_each(|item| references(item, found)),
            Value::Object(fields) => fields.iter().for_each(|(key, child)| match child {
                Value::String(name) if key == "$ref" => {
                    found.extend(name.strip_prefix("#/components/schemas/"));
                }
                child => references(child, found),
            }),
            _ => {}
        }
    }
    let mut reached = Map::new();
    let mut found = Vec::new();
    references(schema, &mut found);
    let mut pending: Vec<String> = found.into_iter().map(String::from).collect();
    while let Some(name) = pending.pop() {
        if reached.contains_key(&name) {
            continue;
        }
        let Some(text) = SCHEMAS.get(&name) else { continue };
        let component: Value = serde_json::from_str(text.get()).expect("the binary's own data");
        let mut found = Vec::new();
        references(&component, &mut found);
        pending.extend(found.into_iter().map(String::from));
        reached.insert(name, component);
    }
    reached
}

/// Every way a value may be: its schema through references and unions.
pub fn ways<'a>(schema: &'a Value, schemas: &'a Map<String, Value>) -> Vec<&'a Value> {
    fn walk<'a>(schema: &'a Value, schemas: &'a Map<String, Value>, depth: u8, found: &mut Vec<&'a Value>) {
        let target = schema["$ref"].as_str().and_then(|name| schemas.get(name.rsplit('/').next()?));
        let branches = ["anyOf", "oneOf"].into_iter().filter_map(|key| schema[key].as_array()).flatten();
        let inner: Vec<&Value> = target.into_iter().chain(branches).collect();
        match inner.is_empty() || depth > 16 {
            true => found.push(schema),
            false => inner.into_iter().for_each(|schema| walk(schema, schemas, depth + 1, found)),
        }
    }
    let mut found = Vec::new();
    walk(schema, schemas, 0, &mut found);
    found
}

/// Whether every answer of a command holds its list. An insurer's may ask something back instead.
pub fn always_lists(command: &Command, items: &str) -> bool {
    let schemas = reached(&command.result_schema);
    ways(&command.result_schema, &schemas).iter().all(|way| {
        way["required"].as_array().is_some_and(|names| names.iter().any(|name| name == items))
            && ways(&way["properties"][items], &schemas).iter().all(|list| list["type"] == "array")
    })
}

/// The values a schema lists, when it takes no other.
pub fn listed(schema: &Value) -> impl Iterator<Item = &Value> {
    schema["enum"].as_array().into_iter().flatten().chain(schema.get("const"))
}

/// The properties an object schema declares, through references and unions; empty when it declares none.
pub fn properties(schema: &Value, schemas: &Map<String, Value>) -> Vec<(String, Value)> {
    fn walk(schema: &Value, schemas: &Map<String, Value>, depth: u8, found: &mut Vec<(String, Value)>) {
        if depth > 16 {
            return;
        }
        if let Some(target) =
            schema["$ref"].as_str().and_then(|name| schemas.get(name.strip_prefix("#/components/schemas/")?))
        {
            walk(target, schemas, depth + 1, found);
        }
        for (name, property) in schema["properties"].as_object().into_iter().flatten() {
            if !found.iter().any(|(known, _)| known == name) {
                found.push((name.clone(), property.clone()));
            }
        }
        for branch in ["allOf", "anyOf", "oneOf"].iter().filter_map(|key| schema[key].as_array()).flatten() {
            walk(branch, schemas, depth + 1, found);
        }
    }
    let mut found = Vec::new();
    walk(schema, schemas, 0, &mut found);
    found
}
