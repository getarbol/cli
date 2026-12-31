//! The command line, as `clap` parses it. The API's commands come from its OpenAPI; the few of the CLI's own
//! are written here. Help, search and completion read this same description.

pub mod help;
pub mod search;

use anstyle::{AnsiColor, Style};
use clap::{
    Arg, ArgAction, ArgMatches, Command, ValueHint,
    builder::{PossibleValuesParser, Styles},
    error::{ContextKind, ContextValue, ErrorKind},
};
use clap_complete::engine::{ArgValueCandidates, CompletionCandidate};
use serde_json::{Value, json};

use crate::{
    api::{
        call::lister,
        catalog::{self, Body, Field, Kind},
        input::Input,
        time,
    },
    auth::store::Config,
    failure::{Failure, Next, Reason, Result},
    terminal::output::singular,
};

/// Which API commands carry their own options: building all of them is only for completion and the catalog.
#[derive(Clone, Copy, PartialEq)]
pub enum Expand<'a> {
    One(Option<&'a str>),
    All,
}

pub const HEADING: Style = AnsiColor::Magenta.on_default().bold();
const STYLES: Styles =
    Styles::styled().header(HEADING).usage(HEADING).literal(Style::new().bold()).placeholder(Style::new());
const TEMPLATE: &str = "{usage-heading} {usage}\n{about}\n\n{all-args}";

const SWITCH: &str = "Change the organization commands act in\n\n\
     It takes no new login: one reaches every organization you belong to. Only a person changes it; an agent \
     names one on each command with --organization or --profile.";
const LOGIN: &str = "Log in, once for all your organizations\n\n\
     You approve it in a browser. A server or an agent on its own logs in as an application with --client-id \
     (machine to machine), or with an API key, and nobody is asked. Any of them is kept encrypted, under a \
     profile, and renews itself.";

const COMPLETION: &str = "Print the completion script of a shell\n\n\
     Load it from the shell's startup file. In zsh or bash: source <(arbol completion zsh). In fish: arbol \
     completion fish | source. In PowerShell: arbol completion powershell | Out-String | Invoke-Expression.";

/// The API's services, as root help presents them.
pub const SERVICES: [(&str, &str); 5] = [
    ("amate", "Consultations, clinical notes, patients and documents"),
    ("caoba", "The schedule: appointments, availability and patients"),
    ("integrations", "Insurers and other systems, each with its own command: arbol sura"),
    ("manglar", "Clinical data as FHIR, catalogs, questions and SQL"),
    ("saman", "Conversations, contacts, agents and campaigns"),
];

// ------------------------------------------------------------------------------------------------- options

fn switch(name: &'static str, help: &'static str) -> Arg {
    Arg::new(name).long(name).help(help).action(ArgAction::SetTrue)
}

fn option(name: &'static str, value: &'static str, help: &'static str) -> Arg {
    // A shell completes what is on this machine.
    let hint = match value {
        "FILE" => ValueHint::FilePath,
        "DIR" => ValueHint::DirPath,
        _ => ValueHint::Unknown,
    };
    Arg::new(name).long(name).value_name(value).value_hint(hint).help(help)
}

/// Values this machine knows, for a shell that completes a word: no network, no question.
fn known(values: impl Fn(&Config) -> Vec<(String, String)> + Send + Sync + 'static) -> ArgValueCandidates {
    ArgValueCandidates::new(move || {
        let found = Config::here().map(|config| values(&config)).unwrap_or_default();
        found
            .into_iter()
            .map(|(value, help)| CompletionCandidate::new(value).help(Some(help.into())))
            .collect()
    })
}

fn known_profiles() -> ArgValueCandidates {
    known(|config| {
        let line = |(name, profile): (&String, &crate::auth::store::Profile)| {
            let place = format!("{} ({})", profile.organization.label(), profile.environment);
            (name.clone(), format!("{place}, {}", profile.identity.label()))
        };
        config.profiles.iter().map(line).collect()
    })
}

fn known_environments() -> ArgValueCandidates {
    known(|config| {
        let (production, api) = crate::auth::store::PRODUCTION;
        let added = config.environments.iter().map(|(name, api)| (name.clone(), api.clone()));
        std::iter::once((production.into(), api.into())).chain(added).collect()
    })
}

fn known_organizations() -> ArgValueCandidates {
    known(|config| {
        let organizations = config.profiles.values().map(|profile| &profile.organization);
        organizations.map(|organization| (organization.slug(), organization.label().into())).collect()
    })
}

/// The options every command takes, before or after its name. Root help lists them.
fn globals() -> Vec<Arg> {
    let globals = [
        switch("json", "Print the API's own answer as JSON, its hours usually in UTC"),
        option("profile", "PROFILE", "Act as this profile").add(known_profiles()),
        option("organization", "ORGANIZATION", "Act in this organization, by name or id")
            .add(known_organizations()),
        option("environment", "ENVIRONMENT", "Act in this environment").short('e').add(known_environments()),
        option("cwd", "DIR", "Run as if in this directory"),
        Arg::new("non-interactive")
            .long("non-interactive")
            .num_args(0..=1)
            .require_equals(true)
            .default_missing_value("true")
            .value_parser(clap::value_parser!(bool)),
        switch("no-color", "Print without color"),
        switch("debug", "Say on stderr what is sent and answered, without data").short('d'),
    ];
    globals.into_iter().map(|arg| arg.global(true).hide(true)).collect()
}

/// How a field's argument is called, apart from the options of the CLI.
pub fn field_id(name: &str) -> String {
    format!("field:{name}")
}

/// `knowledge-document` as `KNOWLEDGE_DOCUMENT`.
fn placeholder(name: &str) -> String {
    name.to_uppercase().replace('-', "_")
}

pub fn spelled(value: &Value) -> String {
    match value {
        Value::String(text) => text.clone(),
        Value::Array(items) => items.iter().map(spelled).collect::<Vec<_>>().join(","),
        value => value.to_string(),
    }
}

/// What a value looks like, for a person: `<TIME>`, `<NUMBER>`, or the thing it names.
fn hint(field: &Field) -> String {
    match (field.kind, field.format.as_deref()) {
        (Kind::File, _) => "FILE".into(),
        (Kind::Map, _) => "KEY=VALUE".into(),
        (Kind::Json, _) => "JSON".into(),
        (Kind::Integer | Kind::Number, _) => "NUMBER".into(),
        (_, Some("date-time" | "moment")) => "TIME".into(),
        (_, Some("date")) => "DATE".into(),
        _ => match field.flag.as_str() {
            "next" => "CURSOR".into(),
            "query" => "TEXT".into(),
            flag => placeholder(flag),
        },
    }
}

fn field_options(field: &Field) -> Vec<Arg> {
    let notes = [
        field.shape.as_ref().map(|shape| format!("as {shape}")),
        // Said once: a description may already name the command.
        field
            .from
            .as_ref()
            .map(|list| format!("arbol {}", list.join(" ")))
            .filter(|list| !field.description.contains(list.as_str()))
            .map(|list| format!("from {list}")),
        field.required.then(|| "required".to_string()),
        (field.kind == Kind::List && !field.description.contains("omma-separated"))
            .then(|| "comma-separated".to_string()),
        (field.kind == Kind::Map || field.item.is_some()).then(|| "repeatable".to_string()),
        field.secret.then(|| "- reads it from a pipe".to_string()),
        field.default.as_ref().map(|value| format!("default: {}", spelled(value))),
    ];
    let notes: Vec<String> = notes.into_iter().flatten().collect();
    let help = match notes.is_empty() {
        true => field.description.clone(),
        false => format!("{} ({})", field.description, notes.join("; ")).trim_start().to_string(),
    };
    let arg = Arg::new(field_id(&field.name)).long(field.flag.clone()).help(help).value_name(hint(field));
    let arg = match field.flag.as_str() {
        "limit" => arg.short('n'),
        "query" => arg.short('q'),
        "since" => arg.short('s'),
        "until" => arg.short('u'),
        _ => arg,
    };
    let choices =
        || PossibleValuesParser::new(field.choices.iter().flatten().map(spelled).collect::<Vec<_>>());
    // Said once: some descriptions already name each.
    let told = |choice: &Value| field.description.contains(&format!("`{}`", spelled(choice)));
    let arg = arg.hide_possible_values(field.choices.iter().flatten().all(told));
    let arg = if field.item.is_some() { arg.action(ArgAction::Append) } else { arg };
    match field.kind {
        Kind::Boolean => {
            let arg = arg
                .value_name("BOOLEAN")
                .num_args(0..=1)
                .require_equals(true)
                .default_missing_value("true")
                .hide_possible_values(true)
                .value_parser(PossibleValuesParser::new(["true", "false"]));
            let denied = Arg::new(format!("no:{}", field.name)).long(format!("no-{}", field.flag));
            vec![arg, denied.action(ArgAction::SetTrue).help(format!("The opposite of --{}", field.flag))]
        }
        Kind::Integer | Kind::Number => vec![arg.allow_negative_numbers(true)],
        Kind::List if field.choices.is_some() => {
            vec![arg.action(ArgAction::Append).value_delimiter(',').value_parser(choices())]
        }
        // Its items are told apart when it is read: one may hold a comma.
        Kind::List => vec![arg.action(ArgAction::Append)],
        Kind::File => vec![arg.value_hint(ValueHint::FilePath)],
        Kind::Map => vec![arg.action(ArgAction::Append)],
        Kind::Json => vec![arg.allow_hyphen_values(true)],
        Kind::String | Kind::Any if field.choices.is_some() => vec![arg.value_parser(choices())],
        Kind::String | Kind::Any => vec![arg],
    }
}

fn timeout() -> Arg {
    option("timeout", "DURATION", "How long to wait for the answer, such as 30s or 5m (default: 2m)")
        .value_parser(time::duration)
}

fn key_from_pipe() -> Arg {
    switch("api-key-stdin", "Read the API key from a pipe, instead of ARBOL_API_KEY")
}

// ------------------------------------------------------------------------------------------- API commands

/// A command of the API with its arguments and options.
fn operation(name: &str, command: &catalog::Command) -> Command {
    let arguments = command.path_fields.iter().map(|argument| {
        let about = if argument.description.is_empty() { "Its id" } else { &argument.description };
        let from = argument.from.as_ref().map(|list| format!(" (from arbol {})", list.join(" ")));
        Arg::new(field_id(&argument.name))
            .value_name(argument.label.clone())
            .required(true)
            .help(format!("{about}{}", from.unwrap_or_default()))
    });
    let sends_file = command.body == Some(Body::File);
    // What only its arguments say has no other input.
    let known = |name: &String| command.path_fields.iter().any(|argument| argument.name == *name);
    let properties = command.input_schema["properties"].as_object();
    let takes_input = !sends_file && properties.is_none_or(|fields| !fields.keys().all(known));
    let own = [
        sends_file.then(|| option("file", "FILE", "The file to send; - reads a pipe (required)")),
        takes_input.then(|| {
            option(
                "input",
                "FILE",
                "Read the input from a JSON file; - reads a pipe, and options replace its fields",
            )
        }),
        takes_input.then(|| {
            option("data", "JSON", "The input as one JSON object; options replace its fields")
                .allow_hyphen_values(true)
                .conflicts_with("input")
        }),
        command.download.then(|| {
            option(
                "output",
                "FILE",
                "Where to save it: a file, a folder where it keeps its name, or - for stdout",
            )
            .short('o')
        }),
        command.download.then(|| switch("force", "Replace the file if it exists")),
        (!command.download).then(|| {
            option(
                "fields",
                "FIELDS",
                "Keep only these fields, of a list's items or of the answer (comma-separated)",
            )
            .value_delimiter(',')
        }),
        command.after.is_some().then(|| switch("all", "Get every page").short('a')),
        Some(switch(
            "dry-run",
            "Check the input against the API's schema, and show the request without sending it",
        )),
        command
            .confirmation
            .as_ref()
            .map(|_| switch("yes", "Go ahead, because a person approved it").short('y')),
        Some(key_from_pipe()),
        Some(timeout()),
    ];
    let mut options: Vec<Arg> =
        command.fields.iter().flat_map(field_options).chain(own.into_iter().flatten()).collect();
    options.sort_by(|a, b| a.get_long().cmp(&b.get_long()));
    let positionals: String =
        command.path_fields.iter().map(|argument| format!(" <{}>", argument.label)).collect();
    let about = match command.description.is_empty() {
        true => command.title.clone(),
        false => format!("{}\n\n{}", command.title, command.description),
    };
    let action = name.rsplit(' ').next().unwrap_or(name).to_string();
    let aliases: &[&str] = match action.as_str() {
        "list" => &["ls"],
        "delete" => &["rm", "del"],
        _ => &[],
    };
    Command::new(action.clone())
        .about(about)
        .aliases(aliases.iter().map(|alias| alias.to_string()).collect::<Vec<_>>())
        .override_usage(format!("arbol {name}{positionals} [options]"))
        .hide(command.deprecated)
        .args(arguments)
        .args(options.into_iter().enumerate().map(|(at, option)| option.display_order(at)))
}

/// The API's commands under `prefix`: groups, and the actions of each.
fn operations(parent: Command, prefix: &str, expand: Expand) -> Command {
    let under = |prefix: &str| -> Vec<&'static str> {
        let words =
            catalog::index().iter().filter_map(|entry| entry.name.strip_prefix(prefix)?.split(' ').next());
        let mut words: Vec<&str> = words.collect();
        words.sort_unstable();
        words.dedup();
        words
    };
    let words = under(prefix);
    words.iter().fold(parent, |parent, word| {
        let name = format!("{prefix}{word}");
        let command = match catalog::index().iter().find(|entry| entry.name == name) {
            Some(_) if expand == Expand::All || expand == Expand::One(Some(&name)) => {
                operation(&name, &catalog::command(&name).expect("a command of the index"))
            }
            Some(entry) => {
                let aliases: Vec<String> = match *word {
                    "list" => vec!["ls".into()],
                    "delete" => vec!["rm".into(), "del".into()],
                    _ => vec![],
                };
                Command::new(*word).about(entry.title.clone()).aliases(aliases)
            }
            None => {
                let inner = format!("{name} ");
                let service =
                    SERVICES.iter().find(|(service, _)| *service == name).map(|(_, about)| about.to_string());
                let service = service.map(|about| match name == "integrations" {
                    true => format!(
                        "{about}\n\nEach integration is a command, arbol <integration>: {}.",
                        catalog::providers().join(", ")
                    ),
                    false => about,
                });
                let about = service.unwrap_or_else(|| under(&inner).join(", "));
                let one = singular(word);
                let alias = Some(one).filter(|one| one != word && !words.contains(&one.as_str()));
                operations(group(word.to_string(), about, &name).aliases(alias), &inner, expand)
            }
        };
        parent.subcommand(command)
    })
}

// ---------------------------------------------------------------------------------------------- own commands

fn group(word: String, about: String, path: &str) -> Command {
    Command::new(word)
        .about(about)
        .override_usage(format!("arbol {path} <command> [options]"))
        .subcommand_required(true)
        .subcommand_help_heading("Commands")
}

fn own(path: &'static str, about: &'static str, usage: &str) -> Command {
    let word = path.rsplit(' ').next().unwrap_or(path);
    Command::new(word).about(about).override_usage(format!("arbol {path}{usage} [options]"))
}

fn argument(name: &'static str, help: &'static str) -> Arg {
    Arg::new(name).value_name(name).help(help)
}

/// The organization `switch` goes to.
fn chosen() -> Arg {
    argument("organization", "The organization by name or id, or a profile; without it, choose from a list")
        .id("name")
        .add(known_profiles())
}

fn profiles() -> Command {
    group("profiles".into(), "Your organizations, one profile each".into(), "profiles")
        .alias("profile")
        .subcommands([
            own("profiles list", "List your profiles and mark the current one (default)", "").alias("ls"),
            own("profiles switch", SWITCH, " [organization]").arg(chosen()),
            own("profiles rename", "Change a profile's name", " <profile> <name>")
                .arg(argument("profile", "The profile").id("name").required(true).add(known_profiles()))
                .arg(argument("name", "Its new name").id("to").required(true)),
        ])
}

fn environments() -> Command {
    group("environments".into(), "Where commands act".into(), "environments")
        .alias("environment")
        .subcommands([
            own("environments list", "List the environments and mark the current one (default)", "")
                .alias("ls"),
            own("environments add", "Add an environment by its API's address", " <name> <url>")
                .arg(argument("name", "What to call it, such as staging").required(true))
                .arg(argument("url", "Its API's address, such as https://api.example.com").required(true)),
            own("environments remove", "Remove an environment you added", " <environment>").alias("rm").arg(
                argument("environment", "The environment")
                    .id("name")
                    .required(true)
                    .add(known_environments()),
            ),
        ])
}

fn api() -> Command {
    let repeated = |arg: Arg| arg.action(ArgAction::Append);
    own("api", "Send any request to the API and print its exact answer", " <endpoint>")
        .arg(argument("endpoint", "A path such as /v1/caoba/appointments; list shows them all"))
        .arg(key_from_pipe())
        .arg(repeated(
            option("field", "KEY=VALUE", "A field; numbers, true, false and JSON keep their type").short('F'),
        ))
        .arg(repeated(option("header", "NAME: VALUE", "A header").short('H')))
        .arg(switch("include", "Print the answer's status and headers too").short('i'))
        .arg(option("input", "FILE", "The body; - reads stdin"))
        .arg(
            option("method", "METHOD", "The HTTP method (default: GET, or POST with fields or a body)")
                .short('X'),
        )
        .arg(repeated(option("raw-field", "KEY=VALUE", "A field that is always text").short('f')))
        .arg(timeout())
        .arg(switch("yes", "Go ahead, because a person approved it").short('y'))
}

pub fn command(expand: Expand) -> Command {
    let own_commands = [
        own("login", LOGIN, "")
            .arg(
                switch("api-key-stdin", "Log in with an API key, read from a pipe")
                    .conflicts_with("client-id"),
            )
            .arg(
                option("client-id", "CLIENT_ID", "Log in as this application, machine to machine")
                    .requires("client-secret-stdin"),
            )
            .arg(
                switch("client-secret-stdin", "Read the application's secret from a pipe")
                    .requires("client-id"),
            )
            .arg(switch(
                "insecure-storage",
                "Keep the key of the logins in a file, on a machine with no credential store",
            ))
            .arg(switch("no-open", "Show the address without opening a browser")),
        own("logout", "Log out, and remove the profiles of that login", "")
            .arg(switch("all", "End every login")),
        own("whoami", "Show the login, organization and environment commands act in", "")
            .arg(key_from_pipe())
            .arg(switch("check", "Ask Arbol whether the login goes on, and what it may do")),
        own("switch", SWITCH, " [organization]").arg(chosen()),
        profiles(),
        environments(),
        api(),
        own("completion", COMPLETION, " <shell>").arg(
            argument("shell", "The shell").required(true).value_parser(PossibleValuesParser::new([
                "bash",
                "elvish",
                "fish",
                "powershell",
                "zsh",
            ])),
        ),
        group("setup".into(), "Prepare your tools for Arbol".into(), "setup").subcommands([own(
            "setup skills",
            "Teach your coding agents to use this CLI",
            "",
        )
        .arg(switch("force", "Replace another skill of the same name"))
        .arg(switch("global", "For every project of this machine, not only this one"))]),
        own("upgrade", "Install the latest Arbol CLI", "")
            .arg(switch("check", "Only say whether there is a newer one")),
        own("help", "Show a command's help, or search every command", " [command]...")
            .arg(argument("command", "A command, or search and what to look for").id("words").num_args(0..))
            .arg(switch("all", "With --json: every command, or the schemas of one's answer too")),
    ];
    let root = Command::new("arbol")
        .disable_help_subcommand(true)
        .disable_version_flag(true)
        .disable_help_flag(true)
        .subcommand_required(true)
        .styles(STYLES)
        .args(globals())
        .subcommands(own_commands);
    fn everywhere(command: Command) -> Command {
        let names: Vec<String> = command.get_subcommands().map(|sub| sub.get_name().to_string()).collect();
        names
            .iter()
            .fold(command.help_template(TEMPLATE), |command, name| command.mut_subcommand(name, everywhere))
    }
    everywhere(operations(root, "", expand))
}

// ------------------------------------------------------------------------------------------------ parsing

/// Where the words are that may name a command: every argument that is not an option or a global option's value.
fn places(arguments: &[String]) -> Vec<usize> {
    let valued = ["--organization", "--profile", "--environment", "-e", "--cwd"];
    let mut places = Vec::new();
    let mut rest = arguments.iter().take_while(|word| *word != "--").enumerate();
    while let Some((at, word)) = rest.next() {
        if valued.contains(&word.as_str()) {
            rest.next();
        } else if !word.starts_with('-') {
            places.push(at);
        }
    }
    places
}

pub fn command_words(arguments: &[String]) -> Vec<String> {
    places(arguments).into_iter().map(|at| arguments[at].clone()).collect()
}

/// What was typed, with an integration by its own name: `integrations sura` is `sura`, also after `help`.
pub fn shortened(arguments: &[String]) -> Vec<String> {
    let mut arguments = arguments.to_vec();
    let places = places(&arguments);
    let first = usize::from(places.first().is_some_and(|at| arguments[*at] == "help"));
    if let Some([group, name]) = places.get(first..first + 2)
        && ["integrations", "integration"].contains(&arguments[*group].as_str())
        && catalog::providers().contains(&arguments[*name].as_str())
    {
        arguments.remove(*group);
    }
    arguments
}

pub fn split(path: &str) -> Vec<&str> {
    path.split(' ').filter(|word| !word.is_empty()).collect()
}

/// The longest command or group the words start with, by its own name whatever alias was typed, and whether
/// it holds other commands.
pub fn known_path(words: &[String]) -> (String, bool) {
    let mut found = command(Expand::One(None));
    let mut path: Vec<String> = Vec::new();
    for word in words {
        let Some(next) = found.find_subcommand(word).cloned() else { break };
        path.push(next.get_name().into());
        found = next;
    }
    (path.join(" "), found.has_subcommands())
}

/// A command with every option it takes, also the global ones.
fn whole(path: &str) -> Option<Command> {
    let mut root = command(Expand::One(Some(path)));
    root.build();
    split(path).into_iter().try_fold(&root, |command, word| command.find_subcommand(word)).cloned()
}

/// The option this word is, when the next word is its value: `--text` or `-q`, and not `--all` or `--text=Hi`.
fn awaiting<'a>(command: &'a Command, word: &str) -> Option<&'a Arg> {
    let is_named = |arg: &&Arg| {
        arg.get_long().is_some_and(|name| word.strip_prefix("--") == Some(name))
            || arg.get_short().is_some_and(|letter| word == format!("-{letter}"))
    };
    let option = command.get_arguments().find(is_named)?;
    Some(option).filter(|arg| arg.get_action().takes_values() && !arg.is_require_equals_set())
}

/// Whether the version is asked for. In `--text -v` it is not.
pub fn asks_version(arguments: &[String], words: &[String]) -> bool {
    let is_value = |at: usize| {
        let command = whole(&known_path(words).0).filter(|_| at > 0);
        command.is_some_and(|command| awaiting(&command, &arguments[at - 1]).is_some())
    };
    let mut typed = arguments.iter().take_while(|word| *word != "--").enumerate();
    typed.any(|(at, word)| ["--version", "-v"].contains(&word.as_str()) && !is_value(at))
}

/// The option whose value was typed as if it were another option: `--text -v`, `--query "- one"`.
fn hyphenated(arguments: &[String], path: &str) -> Option<String> {
    let command = whole(path)?;
    let typed: Vec<&String> = arguments.iter().take_while(|word| *word != "--").collect();
    typed.windows(2).find_map(|pair| {
        let (option, value) = (awaiting(&command, pair[0])?, pair[1]);
        let is_read = value == "-"
            || option.is_allow_hyphen_values_set()
            || option.is_allow_negative_numbers_set() && value.parse::<f64>().is_ok();
        option.get_long().filter(|_| value.starts_with('-') && !is_read).map(|name| format!("--{name}"))
    })
}

pub fn parse(arguments: &[String], words: &[String]) -> Result<ArgMatches> {
    let typed = std::iter::once("arbol").chain(arguments.iter().map(String::as_str));
    let (path, _) = known_path(words);
    command(Expand::One(Some(&path))).try_get_matches_from(typed).map_err(|error| {
        match hyphenated(arguments, &path) {
            Some(option) => Failure::wrong(
                &option,
                &format!(
                    "needs a value. One that starts with a hyphen goes after an equals sign: {option}=<VALUE>"
                ),
            )
            .next(Next::new("See what it takes", split(&path).into_iter().chain(["--help"]))),
            None => refused(&error, words),
        }
    })
}

/// The command somebody meant who knows the operation from the API, an SDK or the documentation:
/// `list-appointments` and `caoba.appointments.list` are `caoba appointments list`. Of several, it is the one of the
/// service itself and not of something inside it.
fn by_operation(path: &str, word: &str) -> Option<String> {
    // The same words in any order: `listAppointments` is `appointments.list`.
    let words = |name: &str| {
        let mut words: Vec<String> = kebab(name).split(['.', '-']).map(singular).collect();
        words.sort_unstable();
        words
    };
    let wanted = words(word);
    let is_meant = |operation: &str| {
        let mut starts = std::iter::once(0).chain(operation.match_indices('.').map(|(at, _)| at + 1));
        starts.any(|start| words(&operation[start..]) == wanted)
    };
    let entries = catalog::index()
        .iter()
        .filter(|entry| path.is_empty() || entry.name.starts_with(&format!("{path} ")));
    let mut found: Vec<&str> =
        entries.filter(|entry| is_meant(&entry.operation)).map(|entry| entry.name.as_str()).collect();
    let depth = |name: &str| split(name).len();
    found.sort_by_key(|name| depth(name));
    match found.as_slice() {
        [only] => Some(only.to_string()),
        [first, second, ..] if depth(first) < depth(second) => Some(first.to_string()),
        _ => None,
    }
}

/// What other CLIs, the API and its SDKs call an option of this one.
const SYNONYMS: [(&str, &[&str]); 15] = [
    ("--json", &["--format", "--output", "-o", "-j"]),
    ("--organization", &["--org", "--scope", "--team", "--tenant"]),
    ("--environment", &["--env", "--stage"]),
    ("--api-key-stdin", &["--api-key", "--token", "-t"]),
    ("--next", &["--cursor", "--page", "--after"]),
    ("--query", &["--search", "--filter"]),
    ("--limit", &["--count", "--top", "--per-page", "--page-size", "-l"]),
    ("--since", &["--from", "--start", "--start-date"]),
    ("--until", &["--to", "--end", "--end-date"]),
    ("--data", &["--body", "--payload"]),
    ("--input", &["--file", "--from-file", "--body-file"]),
    ("--file", &["--upload", "--attachment", "--attach", "--path"]),
    ("--yes", &["--confirm", "--assume-yes"]),
    ("--debug", &["--verbose", "-V"]),
    ("--output", &["--out", "--output-file"]),
];

/// The option somebody meant who knows a field by its name in the API (`--agent-id`, `--agentId`), or an
/// option by its name in another CLI. For what the command takes as an argument, the way to write it.
fn meant(path: &str, typed: &str) -> Option<String> {
    // `--startedAt[gte]` is the bound `startedAt.gte`.
    let name = kebab(typed.trim_start_matches('-')).replace('[', ".").replace(']', "");
    if let Some(command) = catalog::command(path) {
        // `--patient.name` is `--patient-name`, `--resource-id` is `--resource`, and `--settings.voice` is somewhere
        // in `--settings`.
        let named = |name: &str| {
            let is_named = |own: String| own == name || own.replace('.', "-") == name;
            command.fields.iter().find(|field| is_named(kebab(&field.name)))
        };
        let holder = name.split_once('.').map(|(holder, _)| holder);
        let field = named(&name)
            .or_else(|| named(name.strip_suffix("-id")?))
            .or_else(|| named(holder?).filter(|field| matches!(field.kind, Kind::Json | Kind::Map)));
        if let Some(field) = field {
            return Some(format!("--{}", field.flag));
        }
        let mut arguments = command.path_fields.iter();
        if arguments.any(|argument| argument.label == name || kebab(&argument.name) == name) {
            let labels = command.path_fields.iter().map(|argument| format!(" <{}>", argument.label));
            return Some(format!("arbol {path}{}", labels.collect::<String>()));
        }
    }
    let found = whole(path)?;
    let options = || found.get_arguments().filter_map(Arg::get_long);
    let has = |option: &str| options().any(|name| Some(name) == option.strip_prefix("--"));
    let synonym = SYNONYMS.iter().find(|(option, names)| names.contains(&typed) && has(option));
    let close = || closest(&name, options());
    // The only one that has all its words: `--patient-name` is `--patient-identity-name`.
    let longer = || {
        let has_all =
            |option: &&str| name.split(['-', '.']).all(|word| option.split('-').any(|own| own == word));
        let mut found = options().filter(has_all);
        found.next().filter(|_| found.next().is_none())
    };
    let option = || close().or_else(longer).map(|name| format!("--{name}"));
    synonym.map(|(option, _)| option.to_string()).or_else(option)
}

/// `agentId` as `agent-id`.
fn kebab(name: &str) -> String {
    let letter = |c: char| if c.is_uppercase() { vec!['-', c.to_ascii_lowercase()] } else { vec![c] };
    name.chars().flat_map(letter).collect()
}

/// The command somebody meant who left out its service: `agents list` is `saman agents list`. An insurer or a
/// clinical system may have one of the same name, and the platform's own comes first.
fn by_ending(words: &[String]) -> Option<String> {
    let one = |word: &str| singular(&word.to_lowercase());
    let typed: Vec<String> = words.iter().map(|word| one(word)).collect();
    let mut found: Vec<Vec<&str>> = catalog::index()
        .iter()
        .map(|entry| split(&entry.name))
        .filter(|name| name.len() > typed.len())
        .filter(|name| name[1..].iter().zip(&typed).all(|(word, typed)| one(word) == *typed))
        .map(|name| name[..=typed.len()].to_vec())
        .collect();
    found.dedup();
    let providers = catalog::providers();
    let own: Vec<&Vec<&str>> = found.iter().filter(|name| !providers.contains(&name[0])).collect();
    match (own.as_slice(), found.as_slice()) {
        ([only], _) => Some(only.join(" ")),
        ([], [only]) => Some(only.join(" ")),
        _ => None,
    }
}

/// The closest of some names to a mistyped one, when it is close enough to be the same word.
fn closest<'a>(typed: &str, names: impl Iterator<Item = &'a str>) -> Option<&'a str> {
    let likeness = |name: &str| match typed.len() >= 3 && name.starts_with(typed) {
        true => 1.0,
        false => strsim::normalized_damerau_levenshtein(typed, name),
    };
    let close = names.map(|name| (likeness(name), name)).filter(|(likeness, _)| *likeness >= 0.7);
    close.max_by(|a, b| a.0.total_cmp(&b.0)).map(|(_, name)| name)
}

pub fn unknown(words: &[String]) -> Box<Failure> {
    let (path, _) = known_path(words);
    let known = split(&path).len();
    // Only what follows the last word it knows is a mistake, up to the word that shows it.
    let word = words.get(known).cloned().unwrap_or_default();
    let mut root = command(Expand::One(None));
    root.build();
    let group = split(&path).into_iter().try_fold(&root, |command, word| command.find_subcommand(word));
    let siblings = group.into_iter().flat_map(Command::get_subcommands).filter(|sub| !sub.is_hide_set());
    let close = closest(&word, siblings.map(Command::get_name));
    let close = close.map(|close| split(&path).into_iter().chain([close]).collect::<Vec<_>>().join(" "));
    let ending = || by_ending(words).filter(|_| path.is_empty());
    let meant = by_operation(&path, &word).or_else(ending).or(close);
    let hint = meant.as_ref().map(|meant| format!(" Did you mean arbol {meant}?")).unwrap_or_default();
    let typed = words[..(known + 1).min(words.len())].join(" ");
    let failure = Failure::new(Reason::UnknownCommand, format!("Unknown command arbol {typed}.{hint}"))
        .next(Next::new("See the commands", split(&path).into_iter().chain(["--help"])))
        .next(Next::new("Search them", ["help", "search", "<TEXT>"]));
    match meant {
        Some(meant) => failure.data("suggestion", json!(format!("arbol {meant}"))),
        None => failure,
    }
}

/// `clap`'s refusal in this CLI's words. It never repeats a value, which may be a patient's.
fn refused(error: &clap::Error, words: &[String]) -> Box<Failure> {
    let texts = |kind: ContextKind| match error.get(kind) {
        Some(ContextValue::String(text)) => vec![text.clone()],
        Some(ContextValue::Strings(texts)) => texts.clone(),
        _ => vec![],
    };
    // A usage writes `--all[=<BOOLEAN>]`.
    let option =
        |text: &String| text.split([' ', '=']).next().unwrap_or(text).trim_end_matches('[').to_string();
    let (path, _) = known_path(words);
    let name = ["arbol"].into_iter().chain(split(&path)).collect::<Vec<_>>().join(" ");
    let help = Next::new("See what it takes", split(&path).into_iter().chain(["--help"]));
    let argument = texts(ContextKind::InvalidArg).first().map(option).unwrap_or_default();
    match error.kind() {
        ErrorKind::InvalidSubcommand => unknown(words),
        ErrorKind::UnknownArgument if argument.starts_with('-') => {
            let close = meant(&path, &argument);
            let hint = close.as_ref().map(|close| match close.starts_with('-') {
                true => format!(" Did you mean {close}?"),
                false => format!(" Write it without an option: {close}."),
            });
            let hint = hint.unwrap_or_default();
            let failure =
                Failure::new(Reason::UnknownOption, format!("Unknown option {argument} for {name}.{hint}"));
            let failure = failure.next(help);
            match close {
                Some(close) => failure.data("suggestion", json!(close)),
                None => failure,
            }
        }
        ErrorKind::UnknownArgument => {
            // A value without its option: `sql run 'SELECT 1'`, `contacts import people.csv`.
            let command = catalog::command(&path);
            let flags = command.as_ref().into_iter().flat_map(|command| {
                let file = command.fields.iter().filter(|field| field.kind == Kind::File);
                file.map(|field| &field.flag).chain(command.needs.iter().flatten().map(|need| &need.flag))
            });
            let hint = flags.map(|flag| format!(" A value goes in its option, such as --{flag}.")).next();
            Failure::usage(format!("{name} takes fewer arguments.{}", hint.unwrap_or_default())).next(help)
        }
        ErrorKind::InvalidValue => {
            let accepted = texts(ContextKind::ValidValue);
            match accepted.is_empty() {
                true => Failure::wrong(&argument, "needs a value").next(help),
                false => Failure::wrong(&argument, &format!("must be one of {}", accepted.join(", ")))
                    .data("acceptedValues", json!(accepted)),
            }
        }
        ErrorKind::MissingRequiredArgument => {
            let missing = texts(ContextKind::InvalidArg);
            let failure =
                Failure::new(Reason::MissingInput, format!("{name} needs {}.", missing.join(" and ")))
                    .needs_action()
                    .data("missing", json!(missing));
            let command = catalog::command(&path);
            let arguments = command.iter().flat_map(|command| &command.path_fields);
            let lists = arguments.filter(|argument| missing.contains(&format!("<{}>", argument.label)));
            match lists.filter_map(|argument| argument.from.as_ref()).next() {
                Some(list) => failure.next(Next::new("Find it", lister(list, &Input::new()))).next(help),
                None => failure.next(help),
            }
        }
        ErrorKind::ArgumentConflict => {
            let other = texts(ContextKind::PriorArg).first().map(option).unwrap_or_else(|| argument.clone());
            Failure::usage(match other == argument {
                true => format!("{argument} was given more than once."),
                false => format!("Can't use {argument} with {other}."),
            })
            .next(help)
        }
        ErrorKind::ValueValidation => {
            let takes = std::error::Error::source(error).map(|cause| format!("must be {cause}"));
            Failure::wrong(&argument, takes.as_deref().unwrap_or("has a value it does not accept")).next(help)
        }
        ErrorKind::NoEquals => Failure::wrong(&argument, "takes its value after =").next(help),
        _ => Failure::usage(format!("{name} could not read its options.")).next(help),
    }
}

pub fn text(matches: &ArgMatches, id: &str) -> Option<String> {
    matches.try_get_one::<String>(id).ok().flatten().cloned()
}

pub fn many(matches: &ArgMatches, id: &str) -> Vec<String> {
    let typed = matches.try_get_many::<String>(id).ok().flatten().into_iter().flatten();
    typed.filter(|text| !text.is_empty()).cloned().collect()
}

pub fn flag(matches: &ArgMatches, id: &str) -> bool {
    matches.try_get_one::<bool>(id).ok().flatten().copied().unwrap_or_default()
}
