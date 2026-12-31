//! A command's input: read from its options, checked whole against the owner's schema, and never repeated.

use clap::ArgMatches;
use jiff::{Timestamp, tz::TimeZone};
use jsonschema::error::{TypeKind, ValidationErrorKind};
use serde_json::{Map, Value, json};

use super::{
    call::lister,
    catalog::{self, Body, Command, Field, Kind},
    files::{self, File},
    time,
};
use crate::{
    auth::store::random_name,
    cli::{self, field_id},
    failure::{Failure, Next, Reason, Result},
    terminal::context::Context,
};

pub type Input = Map<String, Value>;

/// The input as it was typed, with its days and hours in `zone`. A value of `-` is what stdin holds, without
/// its last line break.
pub fn read(cx: &Context, command: &Command, matches: &ArgMatches, zone: Option<&TimeZone>) -> Result<Input> {
    let (data, file) = (cli::text(matches, "data"), cli::text(matches, "input"));
    let named =
        data.as_deref().and_then(|data| data.strip_prefix('@').or(Some(data).filter(|data| *data == "-")));
    let given = match (named, data.as_deref(), file.as_deref()) {
        (Some(path), ..) => Some(("--data", files::read(cx, path)?)),
        (_, Some(json), _) => Some(("--data", json.as_bytes().to_vec())),
        (.., Some(path)) => Some(("--input", files::read(cx, path)?)),
        _ => None,
    };
    let mut input: Input = match given {
        None => Map::new(),
        Some((option, bytes)) => match parsed(option, &files::unmarked(bytes))? {
            Value::Object(fields) => fields,
            _ => return Err(Failure::wrong(option, "must hold one JSON object")),
        },
    };
    for field in &command.fields {
        let names: Vec<&str> = field.at.split('/').skip(1).collect();
        for value in values(cx, field, matches)? {
            place(&mut input, &names, field.item.as_ref(), moment(field, value, zone)?);
        }
    }
    for argument in &command.path_fields {
        input.extend(
            cli::text(matches, &field_id(&argument.name)).map(|value| (argument.name.clone(), json!(value))),
        );
    }
    Ok(input)
}

/// The JSON an option holds. What a parser says can quote the input, which is private: only where it stopped is said.
fn parsed(option: &str, bytes: &[u8]) -> Result<Value> {
    serde_json::from_slice(bytes).map_err(|error| {
        let place = format!("line {}, column {}", error.line(), error.column());
        Failure::wrong(option, &format!("must hold JSON. It stops being JSON at {place}"))
    })
}

/// Put a value where its field goes, making what holds it: an object, or a new item of a list.
fn place(holder: &mut Input, names: &[&str], item: Option<&Input>, value: Value) {
    match names {
        [list, "-", rest @ ..] => {
            let mut new = item.cloned().unwrap_or_default();
            place(&mut new, rest, None, value);
            match holder.entry(*list).or_insert_with(|| json!([])) {
                Value::Array(items) => items.push(Value::Object(new)),
                other => *other = json!([new]),
            }
        }
        [name, rest @ ..] if !rest.is_empty() => {
            let inner = holder.entry(*name).or_insert_with(|| json!({}));
            if !inner.is_object() {
                *inner = json!({});
            }
            place(inner.as_object_mut().expect("an object"), rest, item, value);
        }
        [name] => match (holder.get_mut(*name), value) {
            // The entries of a map join those that --data gave.
            (Some(Value::Object(entries)), Value::Object(more)) => entries.extend(more),
            (_, value) => drop(holder.insert(name.to_string(), value)),
        },
        _ => {}
    }
}

fn read_text(cx: &Context) -> Result<String> {
    let text = String::from_utf8(files::unmarked(files::read(cx, "-")?))
        .map_err(|_| Failure::usage("What is piped in is not text."))?;
    Ok(text.strip_suffix("\r\n").or(text.strip_suffix('\n')).unwrap_or(&text).to_string())
}

/// What is said of anything else in an option that takes a time.
const NO_TIME: &str = "must be a time, such as 2026-12-23T08:00:00-05:00, today or +7d";

/// A time as the API takes it, from any way people type one.
fn moment(field: &Field, value: Value, zone: Option<&TimeZone>) -> Result<Value> {
    let format = field.format.as_deref().filter(|format| time::FORMATS.contains(format));
    let (Some(format), Some(text)) = (format, value.as_str()) else { return Ok(value) };
    let whole_day = time::is_end(field.own_name(), &field.flag);
    let time = time::read(text, format, whole_day, zone, Timestamp::now());
    // Its schema is only a text, so nothing else would say it.
    if format == "moment" && time.as_ref().is_some_and(|time| !time::is_moment(time)) {
        return Err(Failure::wrong(&format!("--{}", field.flag), NO_TIME));
    }
    time.map(|time| json!(time)).ok_or_else(|| {
        let exact = if format == "date" { "2026-12-23" } else { "2026-12-23T00:00:00-05:00" };
        let message =
            format!("--{} needs the organization's time zone, which is not known here.", field.flag);
        // It is told apart by its reason: whoever knows the time zone tries again.
        Failure::new(Reason::MissingInput, message)
            .needs_action()
            .row("Fix", format!("Write it whole, such as {exact}."))
    })
}

/// Whether a time was typed that only the organization's time zone places.
pub fn needs_zone(command: &Command, matches: &ArgMatches) -> bool {
    command.fields.iter().any(|field| {
        let format = field.format.as_deref().filter(|format| time::FORMATS.contains(format));
        let typed = cli::text(matches, &field_id(&field.name));
        let read = |format, typed: String| time::read(&typed, format, false, None, Timestamp::now());
        format.zip(typed).is_some_and(|(format, typed)| read(format, typed).is_none())
    })
}

/// The times that were not typed whole, each by its option and as the API gets it: `today` is worth showing.
pub fn times(command: &Command, matches: &ArgMatches, input: &Input) -> Vec<(String, String)> {
    let fields = command.fields.iter().filter(|field| field.format.is_some());
    let resolved = fields.filter_map(|field| {
        let typed = cli::text(matches, &field_id(&field.name))?;
        let value = field.value(input)?.as_str()?;
        (typed != value).then(|| (field.flag.clone(), value.to_string()))
    });
    resolved.collect()
}

/// Refuse a range that has nothing in it, which would answer an empty list as if there were nothing.
pub fn check_range(command: &Command, input: &Input) -> Result<()> {
    let end = |flag: &str| {
        let field = command.fields.iter().find(|field| field.flag == flag && field.format.is_some())?;
        field.value(input)?.as_str()
    };
    match (end("since"), end("until")) {
        (Some(since), Some(until)) if time::is_empty_range(since, until) => {
            Err(Failure::wrong("--until", "comes before --since, or at the same time")
                .row("Since", since)
                .row("Until", until)
                .row("Fix", "A time to come has a +, such as +7d."))
        }
        _ => Ok(()),
    }
}

/// A key for a change that has to have one, when nobody gave it: 32 hexadecimal digits, which every
/// operation that takes a key accepts.
pub fn identify(command: &Command, input: &mut Input) {
    if command.needs_key() && !input.contains_key("idempotencyKey") {
        input.insert("idempotencyKey".into(), json!(random_name()));
    }
}

/// The items of a list as it was typed: separated by commas, or a JSON list, whose items may hold one.
fn items(text: &str) -> Vec<String> {
    let json = text.starts_with('[').then(|| serde_json::from_str::<Vec<Value>>(text).ok()).flatten();
    json.map_or_else(
        || text.split(',').map(String::from).collect(),
        |items| items.iter().map(cli::spelled).collect(),
    )
}

/// What an option says, as the type its field has: nothing, one value, or several when each adds an item.
fn values(cx: &Context, field: &Field, matches: &ArgMatches) -> Result<Vec<Value>> {
    let typed: Vec<&String> =
        matches.try_get_many::<String>(&field_id(&field.name)).ok().flatten().into_iter().flatten().collect();
    let refuse = |kind: &str| Failure::wrong(&format!("--{}", field.flag), &format!("must be {kind}"));
    let one = |kind: Kind, text: &str| -> Result<Value> {
        Ok(match kind {
            Kind::Integer => json!(text.parse::<i64>().map_err(|_| refuse("a whole number"))?),
            Kind::Number => {
                let number = text.parse::<f64>().ok().filter(|number| number.is_finite());
                json!(number.ok_or_else(|| refuse("a number"))?)
            }
            Kind::Any => serde_json::from_str(text).unwrap_or_else(|_| json!(text)),
            _ => json!(text),
        })
    };
    if field.kind == Kind::Boolean {
        let denied = cli::flag(matches, &format!("no:{}", field.name));
        let said = typed.first().map(|text| text.as_str() == "true");
        return match (said, denied) {
            (Some(_), true) => Err(Failure::usage(format!("Use --{0} or --no-{0}, not both.", field.flag))),
            (said, denied) => {
                Ok(said.or(denied.then_some(false)).map(|value| json!(value)).into_iter().collect())
            }
        };
    }
    let Some(first) = typed.first() else { return Ok(vec![]) };
    if field.secret && first.as_str() != "-" {
        let option = format!("--{}", field.flag);
        let pipe = format!("Pipe it in with {option} -, so that it stays out of the shell's history");
        return Err(Failure::wrong(&option, &format!("is a credential. {pipe}")));
    }
    let of = field.of.unwrap_or(Kind::String);
    let values = match field.kind {
        Kind::List => {
            let items = typed.iter().flat_map(|text| items(text)).filter(|item| !item.is_empty());
            return Ok(vec![match field.joined {
                true => json!(items.collect::<Vec<_>>().join(",")),
                false => Value::Array(items.map(|item| one(of, &item)).collect::<Result<_>>()?),
            }]);
        }
        Kind::Map => {
            let pair = |text: &&String| {
                let pair = text.split_once('=').filter(|(key, _)| !key.is_empty());
                let (key, value) = pair.ok_or_else(|| refuse("KEY=VALUE"))?;
                Ok((key.to_string(), one(of, value)?))
            };
            return Ok(vec![Value::Object(typed.iter().map(pair).collect::<Result<_>>()?)]);
        }
        Kind::File => typed.iter().map(|path| Ok(json!(format!("@{path}")))).collect(),
        Kind::Json => {
            let path = first.strip_prefix('@').or(Some(first.as_str()).filter(|text| *text == "-"));
            let text = path.map_or_else(|| Ok(first.as_bytes().to_vec()), |path| files::read(cx, path))?;
            parsed(&format!("--{}", field.flag), &files::unmarked(text)).map(|value| vec![value])
        }
        Kind::String if first.as_str() == "-" => read_text(cx).map(|text| vec![json!(text)]),
        kind => typed.iter().map(|text| one(kind, text)).collect::<Result<Vec<_>>>(),
    }?;
    let choices = field.choices.iter().flatten().map(cli::spelled).collect::<Vec<_>>();
    match choices.is_empty() || values.iter().all(|value| choices.contains(&cli::spelled(value))) {
        true => Ok(values),
        false => Err(refuse(&format!("one of {}", choices.join(", ")))),
    }
}

/// The options that read stdin. Only one may.
pub fn stdin_owners(command: &Command, matches: &ArgMatches) -> Vec<String> {
    let is_dash = |id: &str| cli::text(matches, id).as_deref() == Some("-");
    let own = ["data", "input", "file"].iter().filter(|id| is_dash(id)).map(|id| format!("--{id}"));
    let key = cli::flag(matches, "api-key-stdin").then(|| "--api-key-stdin".to_string());
    let reads = |field: &&Field| {
        [Kind::String, Kind::File, Kind::Json].contains(&field.kind) && is_dash(&field_id(&field.name))
    };
    let fields = command.fields.iter().filter(reads);
    own.chain(key).chain(fields.map(|field| format!("--{}", field.flag))).collect()
}

/// The file a command sends as it is, with its type and name read from it unless an option says them.
pub fn upload(
    cx: &Context,
    command: &Command,
    matches: &ArgMatches,
    input: &mut Input,
) -> Result<Option<Vec<u8>>> {
    if command.body != Some(Body::File) {
        return Ok(None);
    }
    let Some(path) = cli::text(matches, "file") else {
        return Err(
            Failure::new(Reason::MissingInput, "Name the file to send with --file <FILE>.").needs_action()
        );
    };
    let File { bytes, kind, name } = File::read(cx, &path)?;
    for (field, said) in [("contentType", kind.map(String::from)), ("fileName", name)] {
        if command.headers.contains_key(field) && !input.contains_key(field) {
            input.extend(said.map(|said| (field.to_string(), json!(said))));
        }
    }
    Ok(Some(bytes))
}

// -------------------------------------------------------------------------------------------------- check

/// One reason an input is refused: where, by which rule, and what the rule asks for, never the value.
struct Issue {
    path: String,
    /// The field that is missing, when that is the reason.
    missing: Option<String>,
    rule: String,
    message: String,
}

type Branch<'a> = &'a [jsonschema::ValidationError<'a>];

/// The branches of a union, with those of the unions they are.
fn branches<'a>(context: &'a [Vec<jsonschema::ValidationError<'a>>], path: &str) -> Vec<Branch<'a>> {
    let inner = |branch: &'a Vec<jsonschema::ValidationError<'a>>| match branch.as_slice() {
        [only] if only.instance_path().as_str() == path => match only.kind() {
            ValidationErrorKind::AnyOf { context } | ValidationErrorKind::OneOfNotValid { context } => {
                branches(context, path)
            }
            _ => vec![branch.as_slice()],
        },
        branch => vec![branch],
    };
    context.iter().flat_map(inner).collect()
}

fn spelled(options: &Value) -> String {
    options.as_array().into_iter().flatten().map(cli::spelled).collect::<Vec<_>>().join(", ")
}

/// What is wrong with a value that fits no branch of a union: what the branch it was meant for says. That is one of
/// its type, with the constant it gives (`type: text`). When no branch has that constant, it is one of theirs.
fn meant(branches: &[Branch], path: &str) -> Vec<Issue> {
    let constant = |branch: &Branch| {
        branch.iter().find_map(|error| {
            let accepted = match error.kind() {
                ValidationErrorKind::Constant { expected_value } => cli::spelled(expected_value),
                ValidationErrorKind::Enum { options } => spelled(options),
                _ => return None,
            };
            Some((error.instance_path().to_string(), accepted))
        })
    };
    let is_other_type = |branch: &Branch| {
        branch.iter().any(|error| {
            matches!(error.kind(), ValidationErrorKind::Type { .. }) && error.instance_path().as_str() == path
        })
    };
    let same: Vec<&Branch> = branches.iter().filter(|branch| !is_other_type(branch)).collect();
    let same = if same.is_empty() { branches.iter().collect() } else { same };
    let constants: Vec<Option<(String, String)>> = same.iter().map(|branch| constant(branch)).collect();
    if let Some(all) = constants.iter().cloned().collect::<Option<Vec<(String, String)>>>()
        && let Some((place, _)) = all.first()
        && all.iter().all(|(other, _)| other == place)
    {
        let mut accepted: Vec<&str> = all.iter().map(|(_, value)| value.as_str()).collect();
        accepted.dedup();
        return vec![Issue {
            path: place.clone(),
            missing: None,
            rule: "const".into(),
            message: format!("must be one of {}", accepted.join(", ")),
        }];
    }
    let closest =
        same.iter().zip(&constants).min_by_key(|(branch, constant)| (constant.is_some(), branch.len()));
    closest.into_iter().flat_map(|(branch, _)| branch.iter()).flat_map(issues).collect()
}

/// What a pattern asks for. An id's (`^agt_(?:…)$`) and a phone's are said in words.
fn pattern_words(pattern: &str) -> String {
    let prefix = pattern.trim_start_matches(['^', '(', '?', ':']).split_once('_').map(|(prefix, _)| prefix);
    match prefix.filter(|prefix| !prefix.is_empty() && prefix.chars().all(|c| c.is_ascii_lowercase())) {
        Some(prefix) => format!("must be a complete id, which starts with {prefix}_"),
        None if [r"^\+[1-9][0-9]{1,14}$", r"^\+[1-9][0-9]{7,14}$"].contains(&pattern) => {
            "must be a phone number with its country code, such as +573001112233".into()
        }
        None => format!("must match {pattern}"),
    }
}

fn issues(error: &jsonschema::ValidationError) -> Vec<Issue> {
    let path = error.instance_path().to_string();
    let issue = |message: String| Issue {
        path: path.clone(),
        missing: None,
        rule: error.kind().keyword().into(),
        message,
    };
    let one = |message: String| vec![issue(message)];
    match error.kind() {
        // A union refuses for every branch; the one that was meant says what to fix.
        ValidationErrorKind::AnyOf { context } | ValidationErrorKind::OneOfNotValid { context } => {
            meant(&branches(context, &path), &path)
        }
        ValidationErrorKind::Required { property } => {
            vec![Issue { missing: property.as_str().map(String::from), ..issue("is required".into()) }]
        }
        ValidationErrorKind::AdditionalProperties { unexpected } => {
            one(format!("does not take {}", unexpected.join(", ")))
        }
        ValidationErrorKind::Enum { options } => one(format!("must be one of {}", spelled(options))),
        ValidationErrorKind::Maximum { limit } => one(format!("must be at most {limit}")),
        ValidationErrorKind::Minimum { limit } => one(format!("must be at least {limit}")),
        ValidationErrorKind::MaxLength { limit } => one(format!("must have at most {limit} characters")),
        ValidationErrorKind::MinLength { limit } => one(format!("must have at least {limit} characters")),
        ValidationErrorKind::MaxItems { limit } => one(format!("must have at most {limit} items")),
        ValidationErrorKind::MinItems { limit } => one(format!("must have at least {limit} items")),
        ValidationErrorKind::Pattern { pattern } => one(pattern_words(pattern)),
        ValidationErrorKind::Format { format } => one(match format.as_str() {
            "date-time" => NO_TIME.into(),
            "date" => "must be a day, such as 2026-12-23, today or +7d".into(),
            format => format!("must be a valid {format}"),
        }),
        ValidationErrorKind::Type { kind: TypeKind::Single(kind) } => one(format!("must be of type {kind}")),
        _ => one(error.masked().to_string()),
    }
}

/// An object that is missing, by the options that say what it needs: without `patientIdentity`, `--patient-identity-name`.
fn by_option(command: &Command, schemas: &Map<String, Value>, issue: Issue) -> Vec<Issue> {
    let missing = issue.missing.as_deref().unwrap_or_default();
    let within = format!("{}/{missing}/", issue.path);
    let properties = catalog::properties(&command.input_schema, schemas);
    let object = properties.iter().filter(|(name, _)| name == missing).map(|(_, schema)| schema);
    let object: Vec<&Value> = object.flat_map(|schema| catalog::ways(schema, schemas)).collect();
    let needs = |name: &str| object.iter().any(|way| contains(&way["required"], name));
    let inner = command.fields.iter().filter_map(|field| field.at.strip_prefix(&within));
    let inner: Vec<&str> = inner.filter(|name| needs(name)).collect();
    match issue.path.is_empty() && !inner.is_empty() {
        false => vec![issue],
        true => inner
            .into_iter()
            .map(|name| Issue {
                path: format!("/{missing}"),
                missing: Some(name.into()),
                rule: issue.rule.clone(),
                message: issue.message.clone(),
            })
            .collect(),
    }
}

fn contains(list: &Value, name: &str) -> bool {
    list.as_array().is_some_and(|list| list.iter().any(|item| item == name))
}

/// The option that gives what is at a place of the input, a JSON Pointer, and where in it.
pub fn option(command: &Command, at: &str) -> Option<(String, String)> {
    let argument = command.path_fields.iter().find(|argument| format!("/{}", argument.name) == at);
    let argument = argument.map(|argument| (format!("<{}>", argument.label), String::new()));
    let within = |field: &Field| Some(at.strip_prefix(&field.at)?.to_string());
    let own = |rest: &String| rest.is_empty() || rest.starts_with('/');
    let mut fields = command.fields.iter().filter_map(|field| Some((field, within(field).filter(own)?)));
    argument.or_else(|| fields.next().map(|(field, rest)| (format!("--{}", field.flag), rest)))
}

/// That place as a person reads it: the option they type. A program gets the field too.
pub fn label(command: &Command, at: &str) -> String {
    let dotted = |path: &str| path.trim_start_matches('/').replace('/', ".");
    match option(command, at) {
        Some((option, rest)) if rest.is_empty() => option,
        Some((option, rest)) => format!("{option} ({})", dotted(&rest)),
        None if at.is_empty() => "The input".into(),
        None => dotted(at),
    }
}

/// Check the whole input before anything is sent, and say everything that is wrong at once.
pub fn check(cx: &Context, name: &str, command: &Command, input: &Input) -> Result<()> {
    let schemas = catalog::reached(&command.input_schema);
    let mut schema = command.input_schema.clone();
    schema["components"] = json!({ "schemas": schemas });
    let validator =
        jsonschema::draft202012::options().should_validate_formats(true).offline().build(&schema).map_err(
            |error| Failure::new(Reason::Failed, format!("Couldn't read the schema of {name}. {error}.")),
        )?;
    let instance = Value::Object(input.clone());
    let found = validator.iter_errors(&instance).flat_map(|error| issues(&error));
    let found: Vec<Issue> = found.flat_map(|issue| by_option(command, &schemas, issue)).collect();
    let Some(first) = found.first() else { return Ok(()) };
    let place = |issue: &Issue| match &issue.missing {
        Some(missing) => format!("{}/{missing}", issue.path),
        None => issue.path.clone(),
    };
    let label = |issue: &Issue| label(command, &place(issue));
    let message = match found.len() {
        1 => format!("{} {}.", label(first), first.message),
        count => format!("Can't run arbol {name}. {count} inputs are invalid."),
    };
    let listed = found.iter().map(|issue| {
        let mut said = json!({ "field": place(issue), "reason": issue.rule, "message": issue.message });
        if let Some((option, _)) = option(command, &place(issue)) {
            said["option"] = json!(option);
        }
        said
    });
    let failure = Failure::usage(message).data("issues", listed.collect());
    let shown = found.iter().take(if found.len() > 1 { 5 } else { 0 });
    let failure = shown.fold(failure, |failure, issue| failure.row(label(issue), &issue.message));
    let failure = match found.len() {
        count @ 6.. => failure.row("", format!("and {} more", count - 5)),
        _ => failure,
    };
    // Whoever typed a name for an id finds the id in its list.
    let list = |issue: &Issue| {
        let (wrong, _) = option(command, &place(issue))?;
        let arguments = command.path_fields.iter().map(|it| (format!("<{}>", it.label), &it.from));
        let fields = command.fields.iter().map(|it| (format!("--{}", it.flag), &it.from));
        arguments.chain(fields).find(|(name, _)| *name == wrong)?.1.as_ref()
    };
    // A list inside a resource takes its id, unless that one was refused too: then it is a blank.
    let mut known = input.clone();
    known.retain(|name, _| !found.iter().any(|issue| place(issue) == format!("/{name}")));
    let failure = match found.iter().find_map(list) {
        Some(list) => failure.next(Next::new("Find it", lister(list, &known)).with(cx.place())),
        None => failure,
    };
    Err(failure.next(Next::new("See what it takes", name.split(' ').chain(["--help"]))))
}
