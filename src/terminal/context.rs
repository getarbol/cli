//! Where a command runs: its settings, its streams, and who is typing. Every question about a terminal, an
//! environment variable or an agent is answered here, once.

use std::{
    cell::{Cell, RefCell},
    collections::HashMap,
    io::{self, BufRead, Read, Write},
    path::PathBuf,
    rc::Rc,
    time::{Duration, Instant},
};

use super::{
    output::{clean, escaped, wrap},
    spinner,
};
use crate::{
    api::{
        catalog,
        http::{Http, Lost, Request, Response, unread_authorities, unread_proxy},
    },
    auth::keys::KeyStore,
    failure::{Failure, Next, Reason, Result},
};
use anstyle::{AnsiColor, Style};
use jiff::tz::TimeZone;
use serde_json::{Value, json};
use unicode_width::UnicodeWidthStr;

/// What coding agents set in the commands they run. Any other agent sets AI_AGENT=1.
const AGENTS: [&str; 10] = [
    "AI_AGENT",
    "AUGMENT_AGENT",
    "CLAUDECODE",
    "CODEX_CI",
    "CODEX_SANDBOX",
    "CODEX_THREAD_ID",
    "CURSOR_AGENT",
    "GEMINI_CLI",
    "GOOSE_TERMINAL",
    "OPENCODE",
];

/// The environment variables the CLI reads, as its help lists them.
pub const VARIABLES: [(&str, &str); 12] = [
    ("ARBOL_API_KEY", "An API key, instead of a login"),
    ("ARBOL_CLIENT_ID", "An application's id, instead of a login: machine to machine"),
    ("ARBOL_CLIENT_SECRET", "The secret of that application"),
    ("ARBOL_PROFILE", "The profile to use"),
    ("ARBOL_ORGANIZATION", "The organization to act in, by name or id"),
    ("ARBOL_ENVIRONMENT", "The environment to act in (default: the profile's)"),
    ("ARBOL_CONFIG_DIR", "Where profiles and logins are kept"),
    ("ARBOL_ACCESSIBLE", "1 asks with numbered choices, for screen readers"),
    ("ARBOL_GUIDANCE_DISABLED", "1 leaves out suggested next steps"),
    ("AI_AGENT", "1 says that an agent runs the command"),
    ("NO_COLOR", "Print without color"),
    ("HTTPS_PROXY", "The proxy to connect through: http://host:port or socks5://host:port"),
];

#[derive(Clone, Copy, Default)]
pub struct Terminals {
    pub stdin: bool,
    pub stdout: bool,
    pub stderr: bool,
}

/// The options every command takes.
#[derive(Clone, Default)]
pub struct Options {
    pub json: bool,
    pub non_interactive: Option<bool>,
    pub no_color: bool,
    pub debug: bool,
    pub profile: Option<String>,
    pub organization: Option<String>,
    pub environment: Option<String>,
}

pub struct Context {
    /// What was typed after `arbol`.
    pub arguments: Vec<String>,
    pub variables: HashMap<String, String>,
    pub config: PathBuf,
    pub terminals: Terminals,
    pub width: usize,
    pub http: Rc<dyn Http>,
    /// The system's credential store.
    pub keys: Rc<dyn KeyStore>,
    /// Opens an address in the person's browser, or answers false. The tests only write it down.
    pub browser: Rc<dyn Fn(&str) -> bool>,
    pub version: String,
    /// Where this program is, which `arbol upgrade` replaces.
    pub program: PathBuf,
    pub stdin: RefCell<Box<dyn BufRead>>,
    pub stdout: RefCell<Box<dyn Write>>,
    pub stderr: RefCell<Box<dyn Write>>,
    pub options: RefCell<Options>,
    /// 1 outside the tests, which do not wait.
    pub patience: f64,
    /// Standard input is a payload, so nobody can answer a question on it.
    pub payload: Cell<bool>,
    /// The organization's time zone, once it is known.
    pub zone: RefCell<Option<TimeZone>>,
    /// The times that were not typed whole, by their option: `until` is `2026-12-30T05:00:00Z`.
    pub times: RefCell<Vec<(String, String)>>,
    /// What deserves attention and stops nothing, for the document `--json` prints.
    pub warnings: RefCell<Vec<(&'static str, String)>>,
    /// Whether waiting shows something that moves. Off in the tests.
    pub animate: bool,
}

impl Context {
    /// A setting from the environment; an empty one is unset.
    pub fn variable(&self, name: &str) -> Option<&str> {
        self.variables.get(name).map(String::as_str).filter(|value| !value.is_empty())
    }

    fn enabled(&self, name: &str) -> bool {
        self.variable(name).is_some_and(|value| !["0", "false"].contains(&value))
    }

    /// An option every command takes, else its environment variable, and which of the two said it.
    pub fn setting(&self, option: &Option<String>, variable: &'static str) -> Option<(String, &'static str)> {
        let named = option.clone().map(|value| (value, "option"));
        named.or_else(|| self.variable(variable).map(|value| (value.to_string(), variable)))
    }

    pub fn json(&self) -> bool {
        self.options.borrow().json
    }

    /// Whether a coding agent runs this command, and not a person.
    pub fn agent(&self) -> bool {
        AGENTS.iter().any(|name| self.enabled(name))
    }

    /// Whether someone can answer a question here.
    pub fn interactive(&self) -> bool {
        let options = self.options.borrow();
        self.terminals.stdin
            && self.terminals.stderr
            && !options.json
            && options.non_interactive != Some(true)
            && !self.payload.get()
            && self.variable("CI").is_none()
            && (!self.agent() || options.non_interactive == Some(false))
    }

    /// An agent nobody can ask: it names its organization, and never changes the saved one.
    pub fn unattended_agent(&self) -> bool {
        self.agent() && !self.interactive()
    }

    pub fn accessible(&self) -> bool {
        self.enabled("ARBOL_ACCESSIBLE") || self.variable("TERM") == Some("dumb")
    }

    /// Whether a stream shows glyphs and color, and not plain text.
    fn rich(&self, terminal: bool) -> bool {
        terminal && !self.accessible()
    }

    fn color(&self, terminal: bool) -> bool {
        !self.options.borrow().no_color
            && self.variable("NO_COLOR").is_none()
            && match self.variable("FORCE_COLOR") {
                Some(value) => value != "0",
                None => self.rich(terminal),
            }
    }

    pub fn styled_help(&self) -> bool {
        self.rich(self.terminals.stdout) && self.color(self.terminals.stdout)
    }

    /// What hours are shown in: the organization's time zone, or this machine's until that is known.
    pub fn zone(&self) -> TimeZone {
        self.zone.borrow().clone().unwrap_or_else(TimeZone::system)
    }

    /// Whether somebody reads what is said beside the answer: a person at a terminal, or an agent.
    pub fn attended(&self) -> bool {
        self.terminals.stderr || self.agent()
    }

    /// The options that say where this command acts, for the one that goes on from it.
    pub fn place(&self) -> Vec<String> {
        let options = self.options.borrow();
        let named = [
            ("--profile", &options.profile),
            ("--organization", &options.organization),
            ("--environment", &options.environment),
        ];
        let typed = named.into_iter().filter_map(|(option, value)| Some((option, value.as_ref()?)));
        typed.flat_map(|(option, value)| [option.to_string(), value.clone()]).collect()
    }

    /// What was typed, for a command that goes on from it. Its times are whole: `+7d` is another day tomorrow.
    pub fn again(&self) -> Vec<String> {
        let times = self.times.borrow();
        let mut again = Vec::new();
        let mut words = self.arguments.iter();
        while let Some(word) = words.next() {
            // `--until +7d`, `--until=+7d`, `-u +7d` and `-u+7d`.
            let whole = times.iter().find_map(|(flag, time)| {
                let long = format!("--{flag}");
                let short = ["since", "until"].contains(&flag.as_str()).then(|| format!("-{}", &flag[..1]));
                let rest = word.strip_prefix(&long).filter(|rest| rest.is_empty() || rest.starts_with('='));
                let rest = rest.or_else(|| word.strip_prefix(short.as_ref()?))?;
                Some((format!("{long}={time}"), rest.is_empty()))
            });
            match whole {
                Some((whole, value_follows)) => {
                    again.push(whole);
                    words.by_ref().take(value_follows.into()).for_each(drop);
                }
                None => again.push(word.clone()),
            }
        }
        again
    }

    /// Whether stdout is read by a program: a pipe, a file, or an agent's terminal.
    pub fn captured(&self) -> bool {
        !self.terminals.stdout || !self.interactive()
    }

    /// Do something slow, showing a person that it goes on.
    pub fn waiting<T>(&self, what: &str, work: impl FnOnce() -> T) -> T {
        let moving = self.animate && self.interactive() && self.rich(self.terminals.stderr);
        let _turning = moving.then(|| spinner::start(what.into()));
        work()
    }

    /// Send one request, saying `what` a person waits for. With --debug it says what was sent and answered: never a
    /// value, a body or a credential. A path of the API may hold a patient's id, so its route is said instead, or
    /// only the host, and why, when no operation has it.
    pub fn send(&self, request: &Request, what: Option<&str>) -> std::result::Result<Response, Lost> {
        self.warn_of_the_proxy();
        self.warn_of_the_authorities();
        self.debug(|| {
            let url = url::Url::parse(&request.url).ok();
            let place = url.map(|url| {
                let path = match url.path() {
                    path if path.starts_with("/v1/") => catalog::route(&request.method, path)
                        .unwrap_or_else(|| " (a path that no command of this CLI has)".into()),
                    path => path.into(),
                };
                format!("{}{path}", url.host_str().unwrap_or_default())
            });
            format!("{} {}", request.method, place.unwrap_or_default())
        });
        let send = || {
            let response = self.http.send(request)?;
            if request.download { Ok(response) } else { response.whole() }
        };
        let started = Instant::now();
        let answered = match what {
            Some(what) => self.waiting(what, send),
            None => send(),
        };
        self.debug(|| match &answered {
            Ok(response) => format!(
                "{} in {} ms, request {}",
                response.status,
                started.elapsed().as_millis(),
                response.header("x-request-id").map_or("without id".into(), clean),
            ),
            Err(lost) => format!("no answer in {} ms: {lost}", started.elapsed().as_millis()),
        });
        answered
    }

    /// Say once that a proxy somebody named is not used. Its address may hold a password, so it is not repeated.
    fn warn_of_the_proxy(&self) {
        let reason = "proxy_ignored";
        let warned = self.warnings.borrow().iter().any(|(said, _)| *said == reason);
        if let Some(name) = unread_proxy(|name| self.variable(name)).filter(|_| !warned) {
            let fix = "Write it as http://host:port or socks5://host:port.";
            self.warn(reason, &format!("{name} is not a proxy's address, so no proxy is used. {fix}"));
        }
    }

    /// Say once that the file of authorities somebody named is not used, before a certificate is refused for it.
    fn warn_of_the_authorities(&self) {
        let reason = "authorities_ignored";
        let warned = self.warnings.borrow().iter().any(|(said, _)| *said == reason);
        if let Some(cause) = self.variable("SSL_CERT_FILE").filter(|_| !warned).and_then(unread_authorities) {
            self.warn(reason, &format!("SSL_CERT_FILE is not used. {cause}"));
        }
    }

    /// How long to wait before trying again.
    pub fn pause(&self, seconds: u64) -> Duration {
        Duration::from_secs(seconds).mul_f64(self.patience)
    }

    /// Write to stdout, which holds only the answer. A reader that closes it early (`| head`) is no failure.
    pub fn print(&self, bytes: &[u8]) -> Result<()> {
        let mut out = self.stdout.borrow_mut();
        match out.write_all(bytes).and_then(|()| out.flush()) {
            Err(error) if error.kind() != io::ErrorKind::BrokenPipe => Err(error.into()),
            _ => Ok(()),
        }
    }

    /// One JSON document: indented on a terminal, on one line anywhere else.
    pub fn print_json(&self, value: &Value) -> Result<()> {
        let warned = (!self.warnings.borrow().is_empty()).then(|| self.warned(value.clone()));
        let value = warned.as_ref().unwrap_or(value);
        let text = match self.terminals.stdout {
            true => serde_json::to_string_pretty(value),
            false => serde_json::to_string(value),
        };
        self.print(format!("{}\n", escaped(&text.expect("JSON"))).as_bytes())
    }

    /// A document with the warnings that came up on the way to it.
    fn warned(&self, mut document: Value) -> Value {
        let warnings = self.warnings.borrow();
        if let Some(fields) = document.as_object_mut().filter(|_| !warnings.is_empty()) {
            let warnings =
                warnings.iter().map(|(reason, message)| json!({ "reason": reason, "message": message }));
            fields.entry("warnings").or_insert_with(|| warnings.collect());
        }
        document
    }

    /// Say something on stderr. Nobody is left to tell when it is closed.
    fn say(&self, text: &str) {
        let mut err = self.stderr.borrow_mut();
        let _ = writeln!(err, "{text}").and_then(|()| err.flush());
    }

    /// Say something to a person. `--json` keeps stderr for the error document.
    pub fn tell(&self, text: &str) {
        if !self.json() {
            self.say(text);
        }
    }

    /// An aligned row, under what it belongs to.
    pub fn row(&self, label: &str, value: &str) {
        self.wide_row(label, value, 15);
    }

    /// Rows whose labels are an answer's fields, options or names, which may be longer than the usual ones.
    pub fn rows(&self, rows: &[(String, String)]) {
        let width = rows.iter().map(|(label, _)| label.width()).max().unwrap_or(0).clamp(15, 40);
        rows.iter().for_each(|(label, value)| self.wide_row(label, value, width));
    }

    fn wide_row(&self, label: &str, value: &str, width: usize) {
        let pad = " ".repeat(width.saturating_sub(label.width()));
        self.tell(&format!("  {label}{pad} {}", self.wrapped(value, width + 3)));
    }

    /// A sentence of its own, under what it belongs to.
    pub fn note(&self, text: &str) {
        self.tell(&format!("  {}", self.wrapped(text, 2)));
    }

    /// Prose that fits a terminal. A pipe gets it on one line.
    fn wrapped(&self, text: &str, indent: usize) -> String {
        match self.terminals.stderr {
            true => wrap(text, self.width.clamp(40, 100), indent),
            false => text.into(),
        }
    }

    pub fn debug(&self, text: impl FnOnce() -> String) {
        if self.options.borrow().debug {
            self.say(&format!("debug: {}", text()));
        }
    }

    /// A glyph in its color on a terminal, or the word that replaces it anywhere else.
    fn mark(&self, glyph: &str, color: AnsiColor, word: &str) -> String {
        let terminal = self.terminals.stderr;
        let text = if self.rich(terminal) { glyph } else { word };
        match self.color(terminal) && !text.is_empty() {
            true => {
                let style = Style::new().fg_color(Some(color.into()));
                format!("{style}{text}{style:#} ")
            }
            false if text.is_empty() => String::new(),
            false => format!("{text} "),
        }
    }

    /// What was done, and to what: `✓ Deleted         bul_…` on a terminal, and `Deleted bul_…` anywhere else.
    pub fn done(&self, what: &str, target: &str) {
        let line = match self.rich(self.terminals.stderr) {
            true => format!("{}{what:<15} {target}", self.mark("✓", AnsiColor::Green, "")),
            false => format!("{what} {target}"),
        };
        self.tell(line.trim_end());
    }

    /// Something that deserves attention and stops nothing.
    pub fn warn(&self, reason: &'static str, text: &str) {
        self.warnings.borrow_mut().push((reason, text.into()));
        self.tell(&format!("{}{}", self.mark("!", AnsiColor::Yellow, "Warning:"), self.wrapped(text, 2)));
    }

    /// One complete command on its own line, under what it is for. It is never broken: people copy it.
    pub fn suggest(&self, next: &Next) {
        let command = next.command();
        // One with a blank to fill in is not ready to copy.
        let ready =
            self.rich(self.terminals.stderr) && self.color(self.terminals.stderr) && !command.contains('<');
        let style = if ready { AnsiColor::Cyan.on_default() } else { Style::new() };
        self.tell(&format!("\n  {}:\n    {style}{command}{style:#}", next.label));
    }

    /// A next step nobody needs in order to go on.
    pub fn guide(&self, next: &Next) {
        if !self.enabled("ARBOL_GUIDANCE_DISABLED") {
            self.suggest(next);
        }
    }

    /// A line a person types at a terminal.
    pub fn ask(&self, question: &str) -> Result<String> {
        {
            let mut err = self.stderr.borrow_mut();
            write!(err, "{}{question} ", self.mark("?", AnsiColor::Cyan, ""))?;
            err.flush()?;
        }
        let mut answer = String::new();
        // The end of the input is an answer too: none.
        match self.stdin.borrow_mut().read_line(&mut answer)? {
            0 => Err(Failure::canceled()),
            _ => Ok(answer.trim().into()),
        }
    }

    /// A yes, which nothing but `y` is.
    pub fn confirm(&self, question: &str) -> Result<()> {
        let answer = self.ask(&format!("{question} (y/N)"))?;
        match ["y", "yes"].contains(&answer.to_lowercase().as_str()) {
            true => Ok(()),
            false => Err(Failure::canceled()),
        }
    }

    /// One of several choices: a list to move through, or numbers for a screen reader.
    pub fn choose(&self, question: &str, choices: &[String], default: usize) -> Result<usize> {
        if !self.accessible() && cfg!(not(test)) {
            let picked = inquire::Select::new(question, choices.to_vec())
                .with_starting_cursor(default)
                .with_page_size(12)
                .raw_prompt();
            return match picked {
                Ok(choice) => Ok(choice.index),
                Err(
                    inquire::InquireError::OperationCanceled | inquire::InquireError::OperationInterrupted,
                ) => Err(Failure::canceled()),
                Err(error) => Err(Failure::new(Reason::Failed, format!("Couldn't ask. {error}."))),
            };
        }
        for (at, choice) in choices.iter().enumerate() {
            self.tell(&format!("  {}. {choice}{}", at + 1, if at == default { " (default)" } else { "" }));
        }
        let answer = self.ask(question)?;
        match answer.as_str() {
            "" => Ok(default),
            "cancel" => Err(Failure::canceled()),
            answer => {
                let chosen = answer.parse::<usize>().ok().and_then(|number| number.checked_sub(1));
                chosen.filter(|at| *at < choices.len()).ok_or_else(|| {
                    Failure::usage(format!("Choose a number from 1 to {}, or cancel.", choices.len()))
                })
            }
        }
    }

    /// All of standard input, as the value or the file it carries.
    pub fn read_stdin(&self) -> Result<Vec<u8>> {
        let mut bytes = Vec::new();
        self.stdin.borrow_mut().read_to_end(&mut bytes)?;
        Ok(bytes)
    }

    /// A failure, on stderr: one JSON line with `--json`, or a headline, its detail and what to do next.
    pub fn report(&self, failure: &Failure) {
        if self.json() {
            return self.say(&escaped(&self.warned(failure.json()).to_string()));
        }
        if failure.reason == Reason::Canceled {
            return self.say(&failure.message);
        }
        self.say(&format!(
            "{}{}",
            self.mark("✗", AnsiColor::Red, "Error:"),
            self.wrapped(&failure.message, 2)
        ));
        // Support finds any request by it, also one that was refused.
        let request = failure.request_id.iter().map(|id| ("Request ID".to_string(), clean(id)));
        let rows: Vec<(String, String)> = failure.rows.iter().cloned().chain(request).collect();
        self.rows(&rows);
        failure.next.iter().for_each(|next| self.suggest(next));
    }
}
