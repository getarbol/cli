//! Help for people and for programs, search and completion, all from the one description of the commands.
//! None of it reads a session, asks a question or connects.

use anstyle::Style;
use clap::{Arg, ArgAction, ArgMatches, Command};
use serde_json::{Map, Value, json};

use super::{Expand, HEADING, ROUTES, SERVICES, command, known_path, spelled, split, unknown};
use crate::{
    api::{
        catalog::{self, Effect, Kind, RELEASE},
        time,
    },
    failure::{Failure, Next, Reason, Result},
    terminal::{
        context::{Context, VARIABLES},
        output::{answer_fields, inner_fields, some, wrap},
    },
};

const DOCS: &str = "https://docs.getarbol.com/en/developers/cli/";
const NAME: Style = Style::new().bold();
const SUMMARY: Style = Style::new().dimmed();

/// The page of an operation in the API's reference: `agenda.listAppointments` is `agenda/list-appointments`, and
/// `saman.agents.versions.list` is `saman/agents/versions/list`. An integration's starts with its own name.
fn page(operation: &str) -> String {
    let own = catalog::provider(operation).and_then(|_| operation.strip_prefix("integrations."));
    let place = super::kebab(own.unwrap_or(operation)).replace('.', "/");
    format!("https://docs.getarbol.com/api/{place}/")
}

/// The page of what a group holds: its service's in the API's reference, or this CLI's.
fn about_group(path: &str) -> String {
    match split(path).as_slice() {
        [service, ..] if catalog::providers().contains(service) => {
            format!("https://docs.getarbol.com/api/{service}/")
        }
        [service, ..] if SERVICES.iter().any(|(known, _)| known == service) && *service != "integrations" => {
            // The reference is the API's, with the names of its routes.
            let route = ROUTES.iter().find(|(name, _)| name == service).map_or(*service, |(_, route)| route);
            format!("https://docs.getarbol.com/api/{route}/")
        }
        _ => DOCS.into(),
    }
}

// ------------------------------------------------------------------------------------------------- people

fn root_help() -> String {
    let rows = |rows: &[(&str, &str)]| {
        let row = |(name, about): &(&str, &str)| {
            format!("  {NAME}{name}{NAME:#}{}{about}\n", " ".repeat(33_usize.saturating_sub(name.len())))
        };
        rows.iter().map(row).collect::<String>()
    };
    let examples = [
        ("Find a command by what it does", "arbol help search \"list appointments\""),
        ("Read a list", "arbol caoba appointments list --limit 10"),
        (
            "Read a week of it, with the columns you need",
            "arbol caoba appointments list --since today --until +7d --all --fields id,startsAt,status",
        ),
        (
            "Send a file",
            "arbol saman conversations messages create <CONVERSATION> --text \"Your guide\" --file guide.pdf",
        ),
        ("See a change before it is made", "arbol saman agents create --input agent.json --dry-run"),
    ];
    let sections = [
        ("The Arbol API", rows(&SERVICES)),
        (
            "Your login",
            rows(&[
                ("login", "Log in, once for all your organizations"),
                ("logout", "Log out, and remove the profiles of that login"),
                ("whoami", "Show the login, organization and environment commands act in"),
                ("switch [organization]", "Change the organization commands act in"),
                ("profiles", "Your organizations, one profile each"),
                ("environments", "Where commands act"),
            ]),
        ),
        (
            "Tools",
            rows(&[
                ("api <endpoint>", "Send any request to the API and print its exact answer"),
                ("help [command]", "Show a command's help; help search finds one"),
                ("completion <shell>", "Print the completion script of a shell"),
                ("setup skills", "Teach your coding agents to use this CLI"),
                ("upgrade", "Install the latest Arbol CLI"),
            ]),
        ),
        (
            "Global Options",
            rows(&[
                ("--cwd <DIR>", "Run as if in this directory"),
                ("-d, --debug", "Say on stderr what is sent and answered, without data"),
                ("-e, --environment <ENVIRONMENT>", "Act in this environment (default: the profile's)"),
                ("-h, --help", "Show the help of any command"),
                ("--json", "Print the API's own answer as JSON, its hours usually in UTC"),
                ("--no-color", "Print without color"),
                ("--non-interactive", "Never ask; fail naming what is missing"),
                (
                    "--organization <ORGANIZATION>",
                    "Act in this one, by name or id (an agent with several must say it)",
                ),
                ("--profile <PROFILE>", "Act as this profile"),
                ("-v, --version", "Print the version"),
            ]),
        ),
        ("Environment Variables", rows(&VARIABLES)),
        ("Examples", examples.map(|(about, command)| format!("  {about}\n    {command}\n")).join("\n")),
    ];
    let sections = sections.map(|(name, body)| format!("\n{HEADING}{name}:{HEADING:#}\n{body}")).concat();
    format!(
        "{HEADING}Usage:{HEADING:#} {NAME}arbol{NAME:#} <command> [options]\n\
         {SUMMARY}The Arbol platform from your terminal{SUMMARY:#}\n{sections}\n\
         {HEADING}Learn more:{HEADING:#} {DOCS}"
    )
}

/// A blank to fill in: `<KNOWLEDGE_DOCUMENT>`.
pub fn upper(name: &str) -> String {
    format!("<{}>", name.to_uppercase().replace('-', "_"))
}

/// The shortest ways to run a command: with all it cannot do without, one for each branch of a union.
fn examples(name: &str, api: &catalog::Command) -> Vec<String> {
    let arguments: String =
        api.path_fields.iter().map(|argument| format!(" {}", upper(&argument.label))).collect();
    let option = |need: &catalog::Need| {
        let field = api.fields.iter().find(|field| field.flag == need.flag);
        let first = field.and_then(|field| field.choices.as_ref()?.first());
        let value = match (need.value.as_ref().or(first), field.map(|field| field.kind)) {
            _ if field.is_some_and(|field| field.secret) => "-".into(),
            (Some(value), _) => spelled(value),
            (None, Some(Kind::Map)) => "<KEY=VALUE>".into(),
            (None, Some(Kind::Json)) => "<JSON>".into(),
            // The files of the CLI's own options are not fields.
            (None, Some(Kind::File) | None) => "<FILE>".into(),
            (None, Some(_)) => upper(&need.flag),
        };
        format!(" --{} {value}", need.flag)
    };
    let mut examples: Vec<String> = api
        .needs
        .iter()
        .map(|needs| format!("arbol {name}{arguments}{}", needs.iter().map(option).collect::<String>()))
        .collect();
    examples.dedup();
    examples
}

/// How to use a command, apart from what `clap` wraps: a command is copied as it is, so it is never broken.
fn notes(name: &str, api: &catalog::Command, width: usize) -> String {
    let takes_json = api.fields.iter().any(|field| field.kind == Kind::Json);
    let schemas = json!([api.input_schema, catalog::reached(&api.input_schema)]).to_string();
    let holds_files = takes_json && schemas.contains("\"base64\"");
    let scopes = &api.authorization.scopes;
    let (fields, inner) = match api.download {
        true => (vec![], vec![]),
        false => (answer_fields(api), inner_fields(api)),
    };
    let notes = [
        takes_json.then(|| {
            "A <JSON> value may be @<FILE>, which holds it, or - for a pipe. Its whole schema is in --help --json."
                .into()
        }),
        holds_files.then(|| "In it, \"@<FILE>\" where the API takes a file's bytes is that file.".into()),
        api.fields
            .iter()
            .any(|field| matches!(field.format.as_deref(), Some("date" | "date-time" | "moment")))
            .then(|| format!("{}.", time::FORMS)),
        api.fields.iter().any(|field| field.kind == Kind::List).then(|| {
            "A list is separated by commas, or JSON when a value holds one: '[\"a, b\",\"c\"]'.".into()
        }),
        (!api.authorization.allow_api_key)
            .then(|| "It is for a person: their sign-in, or their own API key where the service takes it.".into()),
        (!api.authorization.allow_user_session).then(|| "It needs an API key.".into()),
        api.confirmation.as_ref().map(|_| {
            "A person approves it first. Where nobody can be asked, --yes says that somebody already did."
                .into()
        }),
        api.fields.iter().find(|field| field.nullable).map(|field| {
            format!("null, which clears a field, goes in --data: '{{\"{}\": null}}'.", field.name)
        }),
        (!fields.is_empty()).then(|| format!("Fields for --fields: {}.", some(&fields, 24))),
        (!inner.is_empty()).then(|| format!("And inside them: {}.", some(&inner, 16))),
        (!scopes.is_empty()).then(|| format!("Permission: {}.", scopes.join(" or "))),
        Some(format!("Operation: {} ({} {}).", api.operation, api.method, api.path)),
    ];
    let notes = notes.into_iter().flatten().map(|note: String| format!("  {}\n", wrap(&note, width, 2)));
    let notes: String = notes.collect();
    let heading = |text: &str| format!("{HEADING}{text}:{HEADING:#}");
    let examples: String = examples(name, api).iter().map(|example| format!("  {example}\n")).collect();
    format!("{}\n{examples}\n{}\n{notes}", heading("Examples"), heading("Notes"))
}

/// The first sentences of a long description, and the rest of them: whoever reads help looks for an option, and
/// finds the rules of the API after them.
fn opening(description: &str) -> (String, &str) {
    const MOST: usize = 400;
    let description = description.trim();
    if description.chars().count() <= MOST + 200 {
        return (format!("\n{description}"), "");
    }
    let ends = description.match_indices(". ").map(|(at, _)| at + 1);
    let end = ends.clone().take_while(|at| *at <= MOST).last().or(ends.clone().next());
    match end {
        None => (format!("\n{description}"), ""),
        Some(end) => {
            (format!("\n{} (More in Details, below.)", &description[..end]), description[end..].trim())
        }
    }
}

/// The help of what the words name. With `exact`, every word must name a command; otherwise what follows the
/// command is ignored. `whole` is for programs: a command's JSON help with the schemas of its answer too.
pub fn show(cx: &Context, words: &[String], exact: bool, whole: bool) -> Result<()> {
    let (path, is_group) = known_path(words);
    let count = split(&path).len();
    if count < words.len() && (exact || is_group) {
        return Err(unknown(words));
    }
    if cx.json() {
        return cx.print_json(&document(Some(&path), whole));
    }
    let text = match path.is_empty() {
        true => root_help(),
        false => {
            let mut root = command(Expand::One(Some(&path)));
            root.build();
            let found = split(&path)
                .into_iter()
                .fold(&root, |command, word| command.find_subcommand(word).expect("a known command"));
            // Among others a group says what it holds; in its own help, the list right below says it.
            let is_service = SERVICES.iter().any(|(service, _)| *service == path);
            let holds = |entry: &catalog::Entry| entry.name.starts_with(&format!("{path} "));
            // Two columns need room: a narrow terminal gets each description under its option.
            let found = found.clone().term_width(cx.width.clamp(40, 100)).next_line_help(cx.width < 72);
            let about = found.get_about().map(|about| about.to_string()).unwrap_or_default();
            let (summary, rest) = about.split_once('\n').unwrap_or((&about, ""));
            let (start, details) = opening(rest);
            let about = format!("{SUMMARY}{summary}{SUMMARY:#}\n{start}");
            let found = found.about(about.trim_end().to_string());
            let mut found = match !is_service && catalog::index().iter().any(holds) {
                true => found.about(format!("{SUMMARY}Commands for {path}{SUMMARY:#}")),
                false => found,
            };
            let help = found.render_help().ansi().to_string();
            let api = catalog::command(&path);
            let notes =
                api.as_ref().map(|api| notes(&path, api, cx.width.clamp(40, 100)) + "\n").unwrap_or_default();
            let more = api.map_or_else(|| about_group(&path), |api| page(&api.operation));
            let details = match details {
                "" => String::new(),
                text => {
                    let text = wrap(text, cx.width.clamp(40, 100), 2);
                    format!("{HEADING}Details:{HEADING:#}\n  {text}\n\n")
                }
            };
            format!(
                "{}\n\n{HEADING}Global Options:{HEADING:#} See arbol --help\n\n{notes}{details}{HEADING}Learn more:{HEADING:#} {more}",
                help.trim_end()
            )
        }
    };
    let text = if cx.styled_help() { text } else { plain(&text) };
    cx.print(format!("{}\n", text.trim_end()).as_bytes())
}

/// Text without its ANSI styles.
fn plain(text: &str) -> String {
    let mut parts = text.split('\u{1b}');
    let first = parts.next().unwrap_or_default().to_string();
    parts.fold(first, |plain, part| plain + part.split_once('m').map_or("", |(_, text)| text))
}

pub fn version(cx: &Context) -> Result<()> {
    match cx.json() {
        true => cx.print_json(&json!({ "version": cx.version, "api": RELEASE })),
        false => cx.print(format!("{}\n", cx.version).as_bytes()),
    }
}

// ----------------------------------------------------------------------------------------------- programs

pub fn every_path() -> Vec<String> {
    fn leaves(command: &Command, prefix: &str, found: &mut Vec<String>) {
        for sub in command.get_subcommands().filter(|sub| !sub.is_hide_set()) {
            let path = format!("{prefix}{}", sub.get_name());
            match sub.has_subcommands() {
                true => leaves(sub, &format!("{path} "), found),
                false => found.push(path),
            }
        }
    }
    let mut found = Vec::new();
    leaves(&command(Expand::One(None)), "", &mut found);
    found.sort_unstable();
    found
}

/// `arbol <command> --help --json`, or every command with `arbol help --all --json`. The schemas of an answer are
/// most of a command's help, so they are there only when it is `whole`.
fn document(one: Option<&str>, whole: bool) -> Value {
    let mut root = command(one.map_or(Expand::All, |path| Expand::One(Some(path))));
    root.build();
    let mut schemas = Map::new();
    let mut commands: Vec<Value> = Vec::new();
    for path in one.map_or_else(every_path, |path| vec![path.into()]) {
        let found = split(&path)
            .into_iter()
            .fold(&root, |command, word| command.find_subcommand(word).expect("a known command"));
        let api = catalog::command(&path);
        let described = describe(&path, found, api.as_ref(), whole);
        let used = ["resultSchema", "inputSchema"].into_iter().filter_map(|name| described.get(name));
        schemas.extend(used.flat_map(catalog::reached));
        commands.push(described);
    }
    if one.is_some() {
        let mut document = commands.swap_remove(0);
        if !schemas.is_empty() {
            document["components"] = json!({ "schemas": schemas });
        }
        return document;
    }
    let reasons = Reason::ALL.iter().map(
        |reason| json!({ "reason": reason.code(), "exitCode": reason.exit(), "meaning": reason.meaning() }),
    );
    let variables = VARIABLES.iter().map(|(name, about)| json!({ "name": name, "description": about }));
    json!({
        "commands": commands,
        "reasons": reasons.collect::<Vec<_>>(),
        "environmentVariables": variables.collect::<Vec<_>>(),
        "components": { "schemas": schemas },
    })
}

fn option(arg: &Arg, api: Option<&catalog::Command>) -> Option<Value> {
    let id = arg.get_id().as_str();
    let field = id.strip_prefix("field:").and_then(|id| api?.fields.iter().find(|field| field.name == id));
    let takes_value = arg.get_action().takes_values();
    let kind = match field.map(|field| field.kind) {
        Some(Kind::Integer) => "integer",
        Some(Kind::Number) => "number",
        Some(Kind::Boolean) => "boolean",
        Some(Kind::List) => "list",
        Some(Kind::Map) => "map",
        Some(Kind::File) => "file",
        Some(Kind::Any) => "any",
        Some(Kind::Json) => "json",
        None if !takes_value || id == "non-interactive" => "boolean",
        _ => "string",
    };
    let about = field.map(|field| field.description.clone()).or(arg.get_help().map(|help| help.to_string()));
    let hint =
        arg.get_value_names().and_then(|names| names.first()).filter(|_| takes_value && kind != "boolean");
    let details = [
        ("short", arg.get_short().map(|short| json!(format!("-{short}")))),
        ("description", about.filter(|text| !text.is_empty()).map(|text| json!(text))),
        ("valueHint", hint.map(|hint| json!(hint.as_str()))),
        (
            "from",
            field
                .and_then(|field| field.from.as_ref())
                .map(|list| json!(format!("arbol {}", list.join(" ")))),
        ),
        ("field", field.map(|field| json!(field.name))),
        ("nullable", field.filter(|field| field.nullable).map(|_| json!(true))),
        ("shape", field.and_then(|field| field.shape.as_ref()).map(|shape| json!(shape))),
        ("required", field.map(|field| json!(field.required))),
        ("format", field.and_then(|field| field.format.as_ref()).map(|format| json!(format))),
        ("default", field.and_then(|field| field.default.clone())),
        ("acceptedValues", field.and_then(|field| field.choices.as_ref()).map(|choices| json!(choices))),
        ("secret", field.filter(|field| field.secret).map(|_| json!(true))),
        ("repeatable", matches!(arg.get_action(), ArgAction::Append).then(|| json!(true))),
    ];
    let mut value = json!({ "name": format!("--{}", arg.get_long()?), "type": kind });
    for (key, detail) in details {
        if let Some(detail) = detail {
            value[key] = detail;
        }
    }
    Some(value)
}

fn describe(path: &str, command: &Command, api: Option<&catalog::Command>, whole: bool) -> Value {
    let mut options: Vec<Value> = command.get_arguments().filter_map(|arg| option(arg, api)).collect();
    options.push(json!({ "name": "--help", "type": "boolean", "short": "-h" }));
    options.push(json!({ "name": "--version", "type": "boolean", "short": "-v" }));
    options.sort_by(|a, b| a["name"].as_str().cmp(&b["name"].as_str()));
    let arguments = command.get_positionals().map(|arg| {
        let label = arg.get_value_names().and_then(|names| names.first()).map(|name| name.as_str());
        json!({
            "name": label,
            "required": arg.is_required_set(),
            "description": arg.get_help().map(|help| help.to_string()),
        })
    });
    let subcommands = command.get_subcommands().filter(|sub| !sub.is_hide_set()).map(|sub| {
        let path: Vec<&str> = split(path).into_iter().chain([sub.get_name()]).collect();
        json!({ "path": path, "summary": summary(&path.join(" "), sub) })
    });
    let mut value = json!({
        "path": split(path),
        "summary": summary(path, command),
        "subcommands": subcommands.collect::<Vec<_>>(),
        "arguments": arguments.collect::<Vec<_>>(),
        "options": options,
    });
    if let Some(api) = api {
        let effect = match api.effect {
            _ if api.question => "read",
            Effect::Delete => "delete",
            _ => "write",
        };
        let authorization = &api.authorization;
        let more = json!({
            "description": api.description,
            "examples": examples(path, api),
            "operation": api.operation,
            "documentation": page(&api.operation),
            "effect": effect,
            "outcome": api.outcome,
            "confirmation": api.confirmation,
            "deprecated": api.deprecated,
            "paged": api.after.is_some(),
            "authorization": {
                "person": authorization.allow_user_session,
                "apiKey": authorization.allow_api_key,
                "personApiKey": authorization.allow_user_session,
                "permissions": authorization.scopes,
            },
            "inputSchema": api.input_schema,
        });
        let fields = value.as_object_mut().expect("an object");
        fields.extend(more.as_object().cloned().unwrap_or_default());
        let names = [answer_fields(api), inner_fields(api)].concat();
        // An answer without fields to name, such as a file, has only its schema to say what it is.
        if whole || names.is_empty() {
            fields.insert("resultSchema".into(), api.result_schema.clone());
        } else {
            let words = ["help"].into_iter().chain(split(path)).chain(["--all", "--json"]);
            let next = Next::new("See the schemas of its answer", words);
            fields.insert("resultItems".into(), json!(api.items));
            fields.insert("resultFields".into(), json!(names));
            fields.insert("next".into(), json!([next.when("You need the schemas of its answer").json()]));
        }
    }
    value
}

pub fn summary(path: &str, command: &Command) -> String {
    let about = command.get_about().map(|about| about.to_string()).unwrap_or_default();
    match path {
        "" => "The Arbol platform from your terminal".into(),
        _ => about.lines().next().unwrap_or_default().to_string(),
    }
}

// ------------------------------------------------------------------------------------------------ the command

pub fn help(cx: &Context, matches: &ArgMatches) -> Result<()> {
    let words = super::many(matches, "words");
    match words.split_first() {
        Some((first, query)) if first == "search" => super::search::search(cx, &query.join(" ")),
        None if super::flag(matches, "all") && cx.json() => cx.print_json(&document(None, true)),
        None if super::flag(matches, "all") => Err(Failure::usage("The complete catalog is for programs.")
            .next(Next::new("Print it", ["help", "--all", "--json"]))),
        _ => show(cx, &words, true, super::flag(matches, "all")),
    }
}

// --------------------------------------------------------------------------------------------- completion

const COMPLETE: &str = "ARBOL_COMPLETE";

/// The script a shell loads, which asks this same binary what may follow what was typed.
pub fn completion(cx: &Context, shell: &str) -> Result<()> {
    let shells = clap_complete::env::Shells::builtins();
    let mut script = Vec::new();
    let completer = shells.completer(shell).expect("a shell the option accepts");
    completer.write_registration(COMPLETE, "arbol", "arbol", "arbol", &mut script)?;
    let script = String::from_utf8_lossy(&script);
    match shell {
        // A zsh nobody configured has not loaded its completions.
        "zsh" => {
            let (first, rest) = script.split_once('\n').unwrap_or_default();
            let load = "(( $+functions[compdef] )) || { autoload -Uz compinit && compinit; }";
            cx.print(format!("{first}\n{load}\n{rest}").as_bytes())
        }
        _ => cx.print(script.as_bytes()),
    }
}

/// Answer a shell that asks for completions. Whether it was one.
pub fn completed() -> bool {
    let here = std::env::current_dir().ok();
    let completer =
        clap_complete::CompleteEnv::with_factory(|| command(Expand::All)).var(COMPLETE).bin("arbol");
    std::env::var_os(COMPLETE).is_some()
        && completer.try_complete(std::env::args_os(), here.as_deref()).unwrap_or_default()
}
