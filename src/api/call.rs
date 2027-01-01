//! One request to the API: how it is built, sent, tried again, and what its answer or its failure means.

use std::{
    io::{Cursor, Read},
    thread::sleep,
    time::Duration,
};

use percent_encoding::{AsciiSet, NON_ALPHANUMERIC, utf8_percent_encode};
use serde_json::{Value, json};

use super::{
    catalog::{self, Body, Command, Effect, ScopeMatch},
    http::{Lost, Request, Response},
    input::{self, Input},
};
use crate::{
    auth::{
        account::Caller,
        store::{NIDO, PRODUCTION},
    },
    cli::help::upper,
    failure::{Explain, Failure, Next, Reason, Result},
    terminal::{
        context::Context,
        interrupt::{self, Doing},
        output,
    },
};

/// How the services of the API say that an organization has no account of an insurer or system that works: it never
/// connected one, or has to connect it again, because the insurer refused it or did not say that it took it.
const NOT_CONNECTED: [&str; 14] = [
    "ACCESS_UNAVAILABLE",
    "CONNECTION_NOT_CONFIGURED",
    "CONNECTION_NOT_FOUND",
    "CONNECTION_REVIEW_REQUIRED",
    "CONNECTION_UNAVAILABLE",
    "CREDENTIALS_REJECTED",
    "FEATURE_NOT_ENABLED",
    "LOGIN_FORM_RETURNED",
    "NOT_CONFIGURED",
    "PASSWORD_CHANGE_REQUIRED",
    "PORTAL_CREDENTIALS_REJECTED",
    "PROVIDER_ACCOUNT_INACTIVE",
    "REAUTHENTICATION_REQUIRED",
    "RECONNECT_REQUIRED",
];
/// The command that lists what an organization has connected.
pub const CONNECTIONS: &str = "integrations list";
/// The input field that names one account of an insurer or system, for an organization with several.
pub const CONNECTION: &str = "connectionId";

/// What `encodeURIComponent` leaves as it is.
const COMPONENT: &AsciiSet = &NON_ALPHANUMERIC
    .remove(b'-')
    .remove(b'_')
    .remove(b'.')
    .remove(b'!')
    .remove(b'~')
    .remove(b'*')
    .remove(b'\'')
    .remove(b'(')
    .remove(b')');
/// A read is sent again this many times when the network or the server fails.
const RETRIES: u32 = 2;
const LONGEST_WAIT: u64 = 30;

/// The command a request runs, for what its failures say.
pub struct Call<'a> {
    pub name: &'a str,
    pub command: &'a Command,
}

impl Call<'_> {
    /// What it acts on, for a person: `appointment`.
    fn noun(&self) -> String {
        output::singular(self.name.split(' ').rev().nth(1).unwrap_or("resource")).replace('-', " ")
    }

    /// The insurer or system it asks, as its command names it: `sura`.
    fn provider(&self) -> Option<&str> {
        catalog::provider(&self.command.operation)
    }

    /// Whether sending it again on its own is always safe.
    fn reads(&self) -> bool {
        self.command.effect == Effect::Read
    }
}

// ------------------------------------------------------------------------------------------------ request

fn parameter(value: &Value) -> String {
    match value {
        Value::String(text) => text.clone(),
        Value::Array(items) => items.iter().map(parameter).collect::<Vec<_>>().join(","),
        value => value.to_string(),
    }
}

fn address(api: &str, command: &Command, input: &Input) -> Result<String> {
    let mut path = command.path.clone();
    for argument in &command.path_fields {
        let segment = input.get(&argument.name).map(parameter).unwrap_or_default();
        if ["", ".", ".."].contains(&segment.as_str()) {
            return Err(Failure::wrong(&format!("<{}>", argument.label), "cannot be empty or dots"));
        }
        path = path.replace(
            &format!("{{{}}}", argument.name),
            &utf8_percent_encode(&segment, COMPONENT).to_string(),
        );
    }
    let mut url =
        url::Url::parse(&format!("{api}{path}")).explain(Reason::Failed, "Couldn't build the address")?;
    let query = command.query.keys().filter_map(|field| input.get_key_value(field));
    let query: Vec<(String, String)> = query
        .filter(|(_, value)| !value.is_null())
        .flat_map(|(field, value)| match value {
            // One that holds nothing goes empty, which the API refuses, and never as a request without its filter.
            Value::Object(held) if held.values().all(Value::is_null) => vec![(field.clone(), String::new())],
            // An object says each thing it holds apart: `startedAt[gte]=2026-12-20`.
            Value::Object(held) => {
                held.iter().map(|(name, value)| (format!("{field}[{name}]"), parameter(value))).collect()
            }
            value => vec![(field.clone(), parameter(value))],
        })
        .collect();
    if !query.is_empty() {
        url.query_pairs_mut().extend_pairs(query);
    }
    Ok(url.into())
}

pub fn request(
    api: &str,
    command: &Command,
    input: &Input,
    file: Option<Vec<u8>>,
    patience: Duration,
) -> Result<Request> {
    let elsewhere = |field: &String| {
        command.path_fields.iter().any(|argument| argument.name == *field)
            || command.query.contains_key(field)
            || command.headers.contains_key(field)
    };
    let body: Input = input
        .iter()
        .filter(|(field, _)| !elsewhere(field))
        .map(|(field, value)| (field.clone(), value.clone()))
        .collect();
    let body = match command.body {
        None => None,
        Some(Body::File) => file,
        Some(Body::OptionalJson) if body.is_empty() => None,
        Some(Body::Json | Body::OptionalJson) => Some(serde_json::to_vec(&body).expect("JSON")),
    };
    let accept =
        if command.download { "application/octet-stream, application/json" } else { "application/json" };
    let mut headers = vec![("accept".to_string(), accept.to_string())];
    match command.body {
        Some(Body::File) if !command.headers.contains_key("contentType") => {
            headers.push(("content-type".into(), "application/octet-stream".into()));
        }
        Some(Body::Json | Body::OptionalJson) if body.is_some() => {
            headers.push(("content-type".into(), "application/json".into()));
        }
        _ => {}
    }
    for (field, wire) in &command.headers {
        let (Some(value), Some(wire)) = (input.get(field).map(parameter), wire.as_str()) else { continue };
        // A file's name may hold any letter, and a header may not: the API reads it percent-encoded.
        let value =
            if wire == "x-file-name" { utf8_percent_encode(&value, COMPONENT).to_string() } else { value };
        headers.push((wire.into(), value));
    }
    Ok(Request {
        method: command.method.clone(),
        url: address(api, command, input)?,
        headers,
        body,
        patience,
        download: command.download,
    })
}

// ----------------------------------------------------------------------------------------------- exchange

/// What came of a request: its answer or none, and how many times it was sent again.
pub struct Exchange {
    pub answer: std::result::Result<Response, Lost>,
    pub retries: u32,
}

/// The code of a problem, in either form the API writes it.
fn code(problem: &Value) -> &Value {
    problem.pointer("/error/code").unwrap_or(&problem["code"])
}

/// A problem's own `detail`, whole: it may echo what was sent, and so name a patient, to whoever sent it. Only a
/// credential in it is covered. It reads the body, and leaves it as it was.
fn detail(response: &mut Response) -> Option<String> {
    let mut bytes = Vec::new();
    let _ = response.body.read_to_end(&mut bytes);
    let problem: Value = serde_json::from_slice(&bytes).unwrap_or_default();
    response.body = Box::new(Cursor::new(bytes));
    let said = problem["detail"].as_str().map(output::clean).filter(|said| !said.trim().is_empty())?;
    Some(without_credentials(&said))
}

/// A text with its tokens, keys and passwords covered, and nothing else: `password=x`, `token: x`, `Bearer x`.
fn without_credentials(text: &str) -> String {
    const NAMES: [&str; 8] =
        ["authorization", "bearer", "cookie", "key", "password", "secret", "signature", "token"];
    #[derive(PartialEq)]
    enum Last {
        Word,
        Name,
        /// The next word is the credential.
        Asks,
    }
    let bare = |word: &str| word.trim_matches(|c: char| !c.is_alphanumeric()).to_lowercase();
    let names = |word: &str| NAMES.iter().any(|name| bare(word).ends_with(name));
    // An address names one in its query: `?signature=x`.
    let holds = |word: &str| {
        let mut parts = word.split(['?', '&', ',', ';', '{']);
        parts.any(|part| {
            part.split_once(['=', ':']).is_some_and(|(name, value)| names(name) && !bare(value).is_empty())
        })
    };
    let mut last = Last::Word;
    let words = text.split_whitespace().map(|word| {
        let (is, own) = (bare(word), names(word));
        let scheme = is == "bearer" || is == "basic" && last == Last::Asks;
        let covered = holds(word)
            || last == Last::Asks && !own && !scheme && !is.is_empty()
            || is.starts_with("eyj")
            || is.starts_with("sk_");
        let asks = scheme || (own || last != Last::Word) && word.ends_with([':', '=']);
        last = match () {
            () if covered => Last::Word,
            () if asks => Last::Asks,
            () if own => Last::Name,
            () => Last::Word,
        };
        if covered { "[hidden]" } else { word }
    });
    words.collect::<Vec<_>>().join(" ")
}

/// Whether a failure says not to repeat the request, or that an insurer or system does not take the account. It reads
/// the body, and leaves it as it was.
fn is_final(response: &mut Response) -> bool {
    let mut bytes = Vec::new();
    // One that breaks off has no code, and is a failure of the server as any other.
    let _ = response.body.read_to_end(&mut bytes);
    let problem: Value = serde_json::from_slice(&bytes).unwrap_or_default();
    response.body = Box::new(Cursor::new(bytes));
    problem["retryable"] == false || code(&problem).as_str().is_some_and(|code| NOT_CONNECTED.contains(&code))
}

/// Send a request, and a read again when the network or the server fails. Anything else is sent once, and so is
/// what an insurer refused for its account, or a login whose answer was lost: each one may be the one that blocks it.
/// `question` says that it changes nothing, so that stopping it leaves nothing to check.
pub fn exchange(cx: &Context, request: &Request, reads: bool, question: bool) -> Exchange {
    let mut retries = 0;
    loop {
        // From here until its answer, stopping leaves a change unknown.
        let doing = (!question).then_some(Doing::Change);
        let what = match request.body.as_ref().map_or(0, Vec::len) as u64 {
            large @ 500_000.. => format!("Sending {}…", output::size(large)),
            _ => "Waiting for Arbol…".into(),
        };
        let mut answered = interrupt::during(doing, || cx.send(request, Some(&what)));
        let wait = match &mut answered {
            Ok(response) if reads && [429, 502, 503, 504].contains(&response.status) => {
                (!is_final(response)).then(|| retry_after(response).unwrap_or(1 << retries))
            }
            Ok(_) | Err(Lost::TimedOut) => None,
            Err(_) => Some(1 << retries),
        };
        match wait.filter(|seconds| reads && retries < RETRIES && *seconds <= LONGEST_WAIT) {
            Some(seconds) => {
                retries += 1;
                cx.tell("Retrying automatically…");
                sleep(cx.pause(seconds));
            }
            None => return Exchange { answer: answered, retries },
        }
    }
}

/// Seconds to wait, from either form of the header.
pub fn retry_after(response: &Response) -> Option<u64> {
    let value = response.header("retry-after")?.trim();
    value.parse().ok().or_else(|| {
        let date = jiff::fmt::rfc2822::parse(value).ok()?.timestamp();
        u64::try_from(date.as_second() - jiff::Timestamp::now().as_second()).ok()
    })
}

/// Run a command's request to its end: an answer, or what went wrong and how to go on.
pub fn run(cx: &Context, call: &Call, caller: &Caller, request: &Request, input: &Input) -> Result<Response> {
    let Exchange { answer, retries } = exchange(cx, request, call.reads(), call.command.question);
    let failure = match answer {
        Ok(response) if response.ok() => return Ok(response),
        Ok(mut response) => {
            let detail = detail(&mut response);
            let failure = refused(cx, call, caller, response, input);
            match detail {
                Some(detail) => failure.row("API detail", &detail).data("remoteDetail", json!(detail)),
                None => failure,
            }
        }
        Err(lost) if call.command.question || matches!(lost, Lost::Unsent(_)) => {
            unreachable(&request.url, lost)
        }
        Err(lost) => unknown_outcome(cx, call, input, None).row("Cause", format!("{lost}.")),
    };
    Err(match retries {
        0 => failure,
        retries => failure.row("Retries", retries.to_string()),
    })
}

/// A change that may have happened: never sent again by itself. With a key of its own it can be repeated, and
/// the API does it once; without one, it is checked first.
fn unknown_outcome(cx: &Context, call: &Call, input: &Input, request_id: Option<String>) -> Box<Failure> {
    let key = input.get("idempotencyKey").and_then(Value::as_str);
    let advice = if key.is_some() { "" } else { " Check before you repeat it." };
    let message = format!("Can't confirm whether arbol {} finished.{advice}", call.name);
    let mut failure = Failure::new(Reason::UnknownOutcome, message)
        .retryable(key.is_some())
        .data("operation", json!(call.command.operation));
    failure.request_id = request_id;
    if let Some(key) = key {
        let typed = cx.arguments.iter().any(|word| word.starts_with("--idempotency-key"));
        let same = ["--idempotency-key", key].into_iter().filter(|_| !typed).map(String::from);
        let words = cx.again().into_iter().chain(same);
        failure = failure
            .data("idempotencyKey", json!(key))
            .next(Next::new("Repeat it with the same key, which does it once", words));
    }
    // The resource, when it is known, or where it would be.
    let list = || {
        let list = call.command.inspect.as_ref()?.list.as_ref()?;
        Some(Next::new("See whether it is there", lister(list, input)))
    };
    match inspection(call.command, input, &Value::Null).or_else(list) {
        Some(next) => failure.next(next.with(cx.place())),
        None => failure,
    }
}

/// A request with no answer that changed nothing.
pub fn unreachable(url: &str, lost: Lost) -> Box<Failure> {
    let host = url::Url::parse(url).ok().and_then(|url| url.host_str().map(String::from)).unwrap_or_default();
    let failure = match lost {
        Lost::TimedOut => Failure::new(Reason::Timeout, format!("{host} took too long to answer."))
            .row("Fix", "Ask for less, or wait longer with --timeout <SECONDS>."),
        lost => {
            let cause = lost.to_string();
            Failure::new(
                Reason::NetworkError,
                format!("Couldn't reach {host}. {}.", cause.trim_end_matches('.')),
            )
        }
    };
    failure.retryable(true)
}

/// What a refused call means, in this CLI's words. What the API says travels apart, as its own: a problem's
/// `title`, `code` and `errors` (RFC 9457). Its `detail` is added by `run`.
fn refused(cx: &Context, call: &Call, caller: &Caller, response: Response, input: &Input) -> Box<Failure> {
    let status = response.status;
    let wait = retry_after(&response);
    let header = response.header("x-request-id").map(String::from);
    let body: Value =
        response.bytes().ok().and_then(|bytes| serde_json::from_slice(&bytes).ok()).unwrap_or_default();
    let text =
        |value: &Value| value.as_str().map(output::clean).filter(|text| (1..=500).contains(&text.len()));
    let code = text(code(&body));
    let said = text(&body["error"]["message"]).or(text(&body["title"]));
    let request_id = text(&body["metadata"]["requestId"]).or(header);
    let unconnected = code.as_deref().filter(|code| NOT_CONNECTED.contains(code)).and(call.provider());
    let unknown = status >= 500 || code.as_deref() == Some("OUTCOME_UNKNOWN");
    // With no account to work with, nothing was changed.
    if !call.command.question && unknown && unconnected.is_none() {
        return unknown_outcome(cx, call, input, request_id);
    }
    let noun = call.noun();
    let target: Vec<String> = call
        .command
        .path_fields
        .iter()
        .filter_map(|argument| input.get(&argument.name).map(parameter))
        .collect();
    let (name, place) = (call.name, caller.organization());
    let several = code.as_deref().filter(|code| *code == "CONNECTION_REQUIRED").and(call.provider());
    let named = input.get(CONNECTION).and_then(Value::as_str).filter(|_| status == 404);
    let mut failure = match status {
        _ if let Some(provider) = several => Failure::new(
            Reason::MissingConnection,
            format!("There are several accounts of {provider} in {place}."),
        )
        .needs_action()
        .data("integration", json!(provider)),
        _ if let (Some(provider), Some(id)) = (unconnected, named) => {
            let message = format!("There is no account {} of {provider} in {place}.", output::clean(id));
            connected(cx, Failure::new(Reason::NotFound, message))
        }
        _ if let Some(provider) = unconnected => not_connected(cx, caller, provider),
        401 => unauthorized(caller),
        403 if code.as_deref().is_none_or(|code| code == "FORBIDDEN") => forbidden(call, caller),
        // A reason of the service's own, which no permission changes: `remoteMessage` says it.
        403 => Failure::new(Reason::PermissionDenied, format!("The API refused to run arbol {name}.")),
        404 if target.is_empty() => {
            Failure::new(Reason::NotFound, format!("Couldn't find the {noun} in {place}."))
        }
        404 => {
            let target = output::clean(&target.join(" "));
            Failure::new(Reason::NotFound, format!("Couldn't find {noun} {target} in {place}."))
        }
        409 | 412 | 423 => {
            Failure::new(Reason::Conflict, format!("Can't run arbol {name} in its current state."))
        }
        400..=499 if status != 408 && status != 429 => {
            Failure::new(Reason::InvalidRequest, format!("The API refused the input of arbol {name}."))
        }
        429 => {
            let when = wait.map_or("Try again later.".into(), |seconds| format!("Try again in {seconds} s."));
            Failure::new(Reason::RateLimited, format!("Too many requests to the Arbol API. {when}"))
                .retryable(true)
        }
        _ => Failure::new(Reason::ApiError, "The Arbol API failed to answer.")
            .retryable(body["retryable"] != false),
    };
    if failure.reason == Reason::NotFound
        && let Some(list) = call.command.path_fields.iter().rev().find_map(|argument| argument.from.as_ref())
    {
        failure = failure.next(Next::new("See which there are", lister(list, input)).with(cx.place()));
    }
    failure.request_id = request_id;
    failure.retry_after = wait.filter(|_| status == 429 || status >= 500);
    if let Some(said) = said {
        // Which accounts there are is said by their names, and not by how the API is asked for them.
        let own = failure.reason == Reason::MissingConnection;
        failure = if own { failure } else { failure.row("Detail", format!("Arbol API: {said}")) };
        failure = failure.data("remoteMessage", json!(said));
    }
    // Which fields it refused and why, said as `input::check` says it before anything is sent.
    let issues = body["errors"].as_array().into_iter().flatten();
    let issues: Vec<(String, String)> = issues
        .filter_map(|issue| Some((issue["pointer"].as_str().map(output::clean)?, text(&issue["detail"])?)))
        .collect();
    if !issues.is_empty() {
        let listed = issues.iter().map(|(at, message)| {
            let mut said = json!({ "field": at, "message": message });
            if let Some((option, _)) = input::option(call.command, at) {
                said["option"] = json!(option);
            }
            said
        });
        let help = Next::new("See what it takes", name.split(' ').chain(["--help"]));
        failure = failure.data("issues", listed.collect()).next(help);
        for (at, message) in &issues {
            failure = failure.row(input::label(call.command, at), message);
        }
    }
    if let Some(code) = code {
        // What the headline already says needs no code.
        let plain = [
            Reason::MissingConnection,
            Reason::NotConnected,
            Reason::NotFound,
            Reason::PermissionDenied,
            Reason::RateLimited,
        ]
        .contains(&failure.reason);
        failure = if plain { failure } else { failure.row("Code", &code) };
        failure = failure.data("code", json!(code));
    }
    failure.data("httpStatus", json!(status))
}

/// Only a person connects an organization to an insurer, and outside the CLI: it says who, and where.
fn not_connected(cx: &Context, caller: &Caller, provider: &str) -> Box<Failure> {
    let place = caller.organization();
    let page = (caller.environment == PRODUCTION.0).then(|| format!("{NIDO}?open={provider}"));
    let fix = format!("An administrator of {place} connects it in {}.", page.as_deref().unwrap_or("Nido"));
    let mut failure = Failure::new(
        Reason::NotConnected,
        format!("There is no working connection to {provider} in {place}."),
    )
    .needs_person()
    .row("Fix", fix)
    .data("integration", json!(provider));
    if let Some(page) = page {
        failure = failure.data("url", json!(page));
    }
    connected(cx, failure)
}

/// With the command that says what is connected, once the API has it.
pub fn connected(cx: &Context, failure: Box<Failure>) -> Box<Failure> {
    match catalog::command(CONNECTIONS) {
        Some(_) => failure.next(Next::new("See what is connected", CONNECTIONS.split(' ')).with(cx.place())),
        None => failure,
    }
}

pub fn unauthorized(caller: &Caller) -> Box<Failure> {
    let failure = match caller.is_person() {
        true => Failure::new(Reason::LoginRequired, "The API refused the session."),
        false => Failure::new(Reason::InvalidCredential, "The API refused the credential.")
            .row("Fix", "Check that it is right, not revoked, and of this environment."),
    };
    match caller.account().filter(|_| caller.is_person()) {
        Some(account) => {
            failure.needs_person().next(Next::new("Log in again", ["login", "--profile", &account.name]))
        }
        None => failure.needs_person(),
    }
}

fn forbidden(call: &Call, caller: &Caller) -> Box<Failure> {
    let authorization = &call.command.authorization;
    let failure = Failure::new(
        Reason::PermissionDenied,
        format!("You don't have permission to run arbol {}.", call.name),
    );
    let needs = match (authorization.scopes.as_slice(), authorization.scope_match) {
        ([], _) => return failure,
        ([only], _) => only.clone(),
        (many, ScopeMatch::Any) => format!("one of {}", many.join(", ")),
        (many, ScopeMatch::All) => many.join(", "),
    };
    // Some operations answer only to people, whatever a key or an application is allowed.
    let fix = match caller.is_person() {
        true => "Ask an administrator of the organization for it.",
        false => "Give it to this credential. If it has it, only a person runs this command: arbol login",
    };
    failure
        .needs_person()
        .row("Needs", needs)
        .row("Fix", fix)
        .data("permissions", json!(authorization.scopes))
}

// --------------------------------------------------------------------------------------------------- peek

/// Ask an environment something with a token, when its answer only makes things clearer: its status, and what it
/// says when it says it.
pub fn peek(cx: &Context, api: &str, command: &str, token: &str) -> std::result::Result<(u16, Value), Lost> {
    let command = catalog::command(command).expect("a command of the API");
    let request = Request {
        method: command.method,
        url: format!("{api}{}", command.path),
        headers: vec![
            ("accept".into(), "application/json".into()),
            ("authorization".into(), format!("Bearer {token}")),
        ],
        body: None,
        patience: Duration::from_secs(10),
        download: false,
    };
    let response = cx.send(&request, None)?;
    let status = response.status;
    let answer = Some(response).filter(Response::ok).and_then(|response| decode(response).ok());
    Ok((status, answer.unwrap_or_default()))
}

// ------------------------------------------------------------------------------------------------- answer

/// The answer's data: a service whose answer is its own `{ success, data }` returns its data, and any other
/// answer is returned as it is.
pub fn decode(response: Response) -> Result<Value> {
    let request_id = response.header("x-request-id").map(String::from);
    let bytes = response.bytes()?;
    if bytes.is_empty() {
        return Ok(Value::Null);
    }
    let mut answer: Value = serde_json::from_slice(&bytes).unwrap_or_default();
    match answer["success"].as_bool() {
        Some(true) if answer.get("data").is_some() => Ok(answer["data"].take()),
        _ if answer.is_object() || answer.is_array() => Ok(answer),
        _ => Err(unreadable(request_id)),
    }
}

/// The answer a command promises. One without its list, or with nothing at all for a question, is a failure:
/// shown, it would say that there is nothing.
pub fn promised(command: &Command, response: Response) -> Result<Value> {
    let request_id = response.header("x-request-id").map(String::from);
    let answer = decode(response)?;
    let lacks = |items: &String| !answer[items].is_array() && catalog::always_lists(command, items);
    match command.question && answer.is_null() || command.items.as_ref().is_some_and(lacks) {
        true => Err(unreadable(request_id)),
        false => Ok(answer),
    }
}

fn unreadable(request_id: Option<String>) -> Box<Failure> {
    let mut failure =
        Failure::new(Reason::InvalidResponse, "The API answered something this CLI can't read.")
            .next(Next::new("Check for a newer CLI", ["upgrade", "--check"]));
    failure.request_id = request_id;
    failure
}

/// Whether a value reads as an id. Any other is never suggested, since it may be a patient's.
fn is_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 200 && id.chars().all(|c| c.is_ascii_alphanumeric() || "_.:-".contains(c))
}

/// The command that lists what an id names, with the arguments it takes: a template is in the list of its channel.
/// One that the input does not give is a blank to fill in.
pub fn lister(list: &[String], input: &Input) -> Vec<String> {
    let command = catalog::command(&list.join(" "));
    let arguments = command.iter().flat_map(|command| &command.path_fields).map(|argument| {
        let given = input.get(&argument.name).and_then(Value::as_str).filter(|id| is_id(id));
        given.map_or_else(|| upper(&argument.label), String::from)
    });
    list.iter().cloned().chain(arguments).collect()
}

/// The command that shows what a change left, when its ids are known: from what was sent, or from the
/// answer. A value is only suggested when it reads as an id.
pub fn inspection(command: &Command, input: &Input, answer: &Value) -> Option<Next> {
    let inspect = command.inspect.as_ref()?;
    let own = |field: &String| *field == format!("{}Id", inspect.resource) || inspect.path_fields.len() == 1;
    let ids = inspect.path_fields.iter().map(|field| {
        let text = |value: &Value| value.as_str().map(String::from);
        input
            .get(field)
            .and_then(text)
            .or_else(|| text(&answer[field.as_str()]))
            .or_else(|| text(&answer[inspect.resource.as_str()]["id"]).filter(|_| own(field)))
            .or_else(|| text(&answer["id"]).filter(|_| own(field)))
            .filter(|id| is_id(id))
    });
    let ids: Vec<String> = ids.collect::<Option<_>>()?;
    Some(Next::new("Check it", inspect.command.iter().chain(&ids).chain(&inspect.options)))
}

#[cfg(test)]
mod tests {
    use serde_json::{Map, Value, json};

    use super::{address, without_credentials};
    use crate::api::catalog;

    #[test]
    fn a_detail_loses_its_credentials_and_nothing_else() {
        for (said, shown) in [
            ("The document 1234567 of Ana is not valid.", "The document 1234567 of Ana is not valid."),
            ("The token expired yesterday.", "The token expired yesterday."),
            ("Refused Bearer abc.def today", "Refused Bearer [hidden] today"),
            ("Authorization: Bearer abc.def", "Authorization: Bearer [hidden]"),
            ("password=hunter2 was refused", "[hidden] was refused"),
            ("api_key: 99 and user ana", "api_key: [hidden] and user ana"),
            ("password = hunter2", "password = [hidden]"),
            ("Authorization: Basic YW5h and more", "Authorization: Basic [hidden] and more"),
            ("See https://x.example.com/a?id=1&signature=ab", "See [hidden]"),
            ("Got (eyJhbGciOi.x.y) and sk_live_1", "Got [hidden] and [hidden]"),
        ] {
            assert_eq!(without_credentials(said), shown);
        }
    }

    /// No published operation takes a range yet: `issuedOn` arrives with the insurers' authorizations.
    #[test]
    fn a_range_goes_in_the_address_with_a_name_for_each_bound() {
        let mut command = catalog::command("caoba appointments list").unwrap();
        command.query = Map::from_iter([("issuedOn".into(), json!("deepObject"))]);
        let asked = |range: Value| {
            let input = Map::from_iter([("issuedOn".into(), range)]);
            let url =
                url::Url::parse(&address("https://api.example.test", &command, &input).unwrap()).unwrap();
            url.query_pairs().map(|(name, value)| format!("{name}={value}")).collect::<Vec<_>>()
        };
        assert_eq!(
            asked(json!({ "gte": "2026-12-20", "lte": "2026-12-26" })),
            ["issuedOn[gte]=2026-12-20", "issuedOn[lte]=2026-12-26"]
        );
        assert_eq!(asked(json!({ "gt": 3 })), ["issuedOn[gt]=3"]);
        assert_eq!(asked(json!({})), ["issuedOn="]);
    }
}
