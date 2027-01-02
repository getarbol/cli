//! The Arbol CLI: the Arbol API from a terminal, a script or an agent.

mod api;
mod auth;
mod cli;
mod commands;
mod failure;
mod terminal;
#[cfg(test)]
mod tests;

use std::{
    any::Any,
    cell::{Cell, RefCell},
    io::{self, IsTerminal},
    process::ExitCode,
    rc::Rc,
};

use clap::ArgMatches;

use crate::{
    api::{catalog, http::Network},
    auth::{keys, store, workos},
    cli::{flag, help, text},
    failure::{Explain, Failure, Reason, Result},
    terminal::{
        context::{Context, Options, Terminals},
        interrupt,
    },
};

/// The release's version, set by its build; a build from source is `dev`.
const VERSION: &str = match option_env!("ARBOL_CLI_VERSION") {
    Some(version) => version,
    None => "dev",
};
const ISSUES: &str = "https://github.com/getarbol/cli/issues";

fn main() -> ExitCode {
    if help::completed() {
        return ExitCode::SUCCESS;
    }
    std::panic::set_hook(Box::new(|panic| {
        // Its place in the source and the words written there, and never what it held.
        let place =
            panic.location().map(|place| format!("{}:{}", place.file(), place.line())).unwrap_or_default();
        let version = format!("Arbol CLI {VERSION}, {}-{}", std::env::consts::OS, std::env::consts::ARCH);
        let json = std::env::args_os().take_while(|word| word != "--").any(|word| word == "--json");
        let mut failure =
            Failure::new(Reason::InternalError, "Unexpected error. This is a bug in Arbol CLI.");
        if let Some(words) = written(panic.payload()) {
            failure = failure.because(words);
        }
        let cause = failure
            .data
            .get("cause")
            .and_then(|cause| cause.as_str())
            .unwrap_or("Not said, as it may hold a value");
        match json {
            true => {
                eprintln!("{}", failure.data("place", place.into()).data("version", version.into()).json())
            }
            false => eprintln!(
                "Error: {}\n  Error           {place}\n  Cause           {cause}\n  Version         {version}\n\n  Report it:\n    {ISSUES}",
                failure.message
            ),
        }
        std::process::exit(i32::from(Reason::InternalError.exit()));
    }));
    let config = store::directory(|name| std::env::var(name).ok());
    let width = terminal_size::terminal_size().map_or(80, |(width, _)| usize::from(width.0));
    let cx = Context {
        arguments: std::env::args_os().skip(1).map(|word| word.to_string_lossy().into_owned()).collect(),
        variables: std::env::vars_os()
            .filter_map(|(name, value)| Some((name.into_string().ok()?, value.into_string().ok()?)))
            .collect(),
        keys: keys::system(&config),
        browser: Rc::new(workos::open_browser),
        config,
        terminals: Terminals {
            stdin: io::stdin().is_terminal(),
            stdout: io::stdout().is_terminal(),
            stderr: io::stderr().is_terminal(),
        },
        width,
        http: Rc::new(Network::new(VERSION)),
        version: VERSION.into(),
        program: std::env::current_exe().unwrap_or_default(),
        stdin: RefCell::new(Box::new(io::stdin().lock())),
        stdout: RefCell::new(Box::new(io::stdout())),
        stderr: RefCell::new(Box::new(io::stderr())),
        options: RefCell::new(Options::default()),
        patience: 1.0,
        payload: Cell::new(false),
        zone: RefCell::default(),
        times: RefCell::default(),
        warnings: RefCell::default(),
        animate: true,
    };
    let json = asked(&cx, &["--json"]);
    interrupt::watch(json, cx.terminals.stderr && !json, cx.terminals.stdout || cx.terminals.stderr);
    ExitCode::from(run(&cx))
}

/// The words of a panic when they are written in the source. Any other was made while running, and may hold a value.
fn written(payload: &dyn Any) -> Option<&'static str> {
    payload.downcast_ref::<&'static str>().copied()
}

/// Run what was typed, and say how it ended: the exit code.
pub fn run(cx: &Context) -> u8 {
    match dispatch(cx) {
        Ok(()) => 0,
        Err(failure) => {
            cx.report(&failure);
            failure.reason.exit()
        }
    }
}

/// Whether one of these options was typed, before anything is parsed.
fn asked(cx: &Context, names: &[&str]) -> bool {
    cx.arguments.iter().take_while(|word| *word != "--").any(|word| names.contains(&word.as_str()))
}

fn dispatch(cx: &Context) -> Result<()> {
    // So that even a refusal to parse is one JSON document.
    cx.options.borrow_mut().json = asked(cx, &["--json"]);
    cx.options.borrow_mut().no_color = asked(cx, &["--no-color"]);
    let arguments = cli::shortened(&cx.arguments);
    let words = cli::command_words(&arguments);
    if asked(cx, &["--help", "-h"]) {
        return help::show(cx, &words, false, false);
    }
    if cli::asks_version(&arguments, &words) {
        return help::version(cx);
    }
    let (path, is_group) = cli::known_path(&words);
    let named = cli::split(&path).len() == words.len();
    let default = ["profiles", "environments"].contains(&path.as_str());
    if named && is_group && !default {
        return help::show(cx, &words, true, false);
    }
    let arguments = match named && default {
        // A collection of the CLI's own is listed when nothing else is asked of it.
        true => arguments.into_iter().chain(["list".into()]).collect(),
        false => arguments,
    };
    let matches = cli::parse(&arguments, &words)?;
    *cx.options.borrow_mut() = Options {
        json: flag(&matches, "json"),
        non_interactive: matches.get_one::<bool>("non-interactive").copied(),
        no_color: flag(&matches, "no-color"),
        debug: flag(&matches, "debug"),
        profile: text(&matches, "profile"),
        organization: text(&matches, "organization"),
        environment: text(&matches, "environment"),
    };
    if let Some(directory) = text(&matches, "cwd") {
        std::env::set_current_dir(&directory)
            .explain(Reason::InvalidArguments, &format!("Couldn't enter {directory}"))?;
    }
    let mut path: Vec<&str> = Vec::new();
    let mut leaf: &ArgMatches = &matches;
    while let Some((name, sub)) = leaf.subcommand() {
        path.push(name);
        leaf = sub;
    }
    own_command(cx, &path, leaf).unwrap_or_else(|| {
        let name = path.join(" ");
        let command = catalog::command(&name);
        let command = command
            .ok_or_else(|| Failure::new(Reason::UnknownCommand, format!("Unknown command arbol {name}.")))?;
        commands::operation::run(cx, &name, &command, leaf)
    })
}

/// A command of the CLI's own; none when it is one of the API's.
fn own_command(cx: &Context, path: &[&str], leaf: &ArgMatches) -> Option<Result<()>> {
    use commands::{api, environments, profiles, session, setup, upgrade};
    let name = text(leaf, "name").unwrap_or_default();
    Some(match path {
        ["login"] => session::login(cx, leaf),
        ["logout"] => session::logout(cx, flag(leaf, "all")),
        ["whoami"] => session::whoami(cx, flag(leaf, "api-key-stdin"), flag(leaf, "check")),
        ["switch"] | ["profiles", "switch"] => profiles::switch(cx, text(leaf, "name").as_deref()),
        ["profiles", "list"] => profiles::list(cx),
        ["profiles", "rename"] => profiles::rename(cx, &name, &text(leaf, "to").unwrap_or_default()),
        ["environments", "list"] => environments::list(cx),
        ["environments", "add"] => environments::add(cx, &name, &text(leaf, "url").unwrap_or_default()),
        ["environments", "remove"] => environments::remove(cx, &name),
        ["api"] => api::run(cx, leaf),
        ["completion"] => help::completion(cx, &text(leaf, "shell").unwrap_or_default()),
        ["setup", "skills"] => setup::skills(cx, flag(leaf, "global"), flag(leaf, "force")),
        ["upgrade"] => upgrade::upgrade(cx, flag(leaf, "check")),
        ["help"] => help::help(cx, leaf),
        _ => return None,
    })
}

#[cfg(test)]
mod said {
    use super::written;

    #[test]
    fn a_bug_says_the_words_of_the_source_and_never_a_value() {
        let made = format!("no patient {}", 1_234_567);
        assert_eq!(written(&"the catalog has no command"), Some("the catalog has no command"));
        assert_eq!(written(&made), None);
    }
}
