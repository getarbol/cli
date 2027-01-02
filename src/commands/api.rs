//! `arbol api`: any request to the API, for what has no command yet or needs the exact answer.

use std::time::Duration;

use clap::ArgMatches;
use serde_json::{Map, Value, json};

use crate::{
    api::{
        call::{Exchange, exchange, unreachable},
        catalog, files,
        http::{PATIENCE, Request},
    },
    auth::{account, store::Config},
    cli::{flag, many, text},
    failure::{Failure, Next, Reason, Result},
    terminal::{context::Context, output},
};

fn endpoints(cx: &Context) -> Result<()> {
    let rows = catalog::commands().map(|(name, command)| {
        json!({ "method": command.method, "path": command.path, "command": format!("arbol {name}") })
    });
    let rows: Vec<Value> = rows.collect();
    match cx.json() {
        true => cx.print_json(&json!({ "endpoints": rows })),
        false => output::list(cx, &rows, &["method", "path", "command"]),
    }
}

/// `key=value` pairs. A typed one is a number, `true`, `false`, `null` or JSON when it reads as one.
fn fields(matches: &ArgMatches) -> Result<Map<String, Value>> {
    let pair = |id: &str, typed: bool| {
        many(matches, id)
            .into_iter()
            .map(|text| {
                let (key, value) = text
                    .split_once('=')
                    .filter(|(key, _)| !key.is_empty())
                    .ok_or_else(|| Failure::wrong(&format!("--{id}"), "takes <KEY=VALUE>"))?;
                let parsed = serde_json::from_str(value).ok().filter(|_| typed);
                Ok((key.to_string(), parsed.unwrap_or_else(|| json!(value))))
            })
            .collect::<Result<Vec<_>>>()
    };
    Ok(pair("field", true)?.into_iter().chain(pair("raw-field", false)?).collect())
}

fn headers(matches: &ArgMatches) -> Result<Vec<(String, String)>> {
    let header = |text: String| {
        let (name, value) =
            text.split_once(':').ok_or_else(|| Failure::wrong("--header", "takes <NAME: VALUE>"))?;
        let name = name.trim().to_lowercase();
        match ["authorization", "cookie", "host", "content-length"].contains(&name.as_str()) {
            true => Err(Failure::usage(format!("The CLI sets the header {name}."))),
            false => Ok((name, value.trim().to_string())),
        }
    };
    many(matches, "header").into_iter().map(header).collect()
}

pub fn run(cx: &Context, matches: &ArgMatches) -> Result<()> {
    let endpoint = match text(matches, "endpoint").as_deref() {
        Some("list") => return endpoints(cx),
        Some(path) if path.starts_with("/v1/") => path.to_string(),
        Some(_) => {
            return Err(Failure::usage("An endpoint starts with /v1/, such as /v1/caoba/appointments.")
                .next(Next::new("See them all", ["api", "list"])));
        }
        None => {
            return Err(Failure::new(Reason::MissingInput, "Name the endpoint to call.")
                .needs_action()
                .next(Next::new("See them all", ["api", "list"])));
        }
    };
    let fields = fields(matches)?;
    let input = text(matches, "input");
    let key_from_pipe = flag(matches, "api-key-stdin");
    if key_from_pipe && input.as_deref() == Some("-") {
        return Err(Failure::usage("Only one option can read stdin, not --input and --api-key-stdin."));
    }
    cx.payload.set(key_from_pipe || input.as_deref() == Some("-"));
    let sends = !fields.is_empty() || input.is_some();
    let method =
        text(matches, "method").unwrap_or_else(|| if sends { "POST" } else { "GET" }.into()).to_uppercase();
    let reads = method == "GET";
    if input.is_some() && !(fields.is_empty() || reads) {
        return Err(Failure::usage("Send the body with --input or as fields, not both."));
    }

    let config = Config::read(cx)?;
    let caller = account::caller(cx, &config, account::given(cx, key_from_pipe)?)?;
    let mut url = url::Url::parse(&format!("{}{endpoint}", caller.api))
        .map_err(|error| Failure::usage(format!("That is not an endpoint. {error}.")))?;
    let mut sent = vec![("accept".to_string(), "application/json".to_string())];
    let body = match input {
        Some(path) => Some(files::read(cx, &path)?),
        None if reads || fields.is_empty() => {
            let plain = |value: &Value| value.as_str().map_or_else(|| value.to_string(), String::from);
            if !fields.is_empty() {
                url.query_pairs_mut().extend_pairs(fields.iter().map(|(key, value)| (key, plain(value))));
            }
            None
        }
        None => Some(serde_json::to_vec(&fields).expect("JSON")),
    };
    if body.is_some() {
        sent.push(("content-type".into(), "application/json".into()));
    }
    for (name, value) in headers(matches)? {
        sent.retain(|(known, _)| *known != name);
        sent.push((name, value));
    }
    let asks = method == "DELETE" || !reads && catalog::needs_approval(&method, url.path());
    if asks && !flag(matches, "yes") {
        let consequence = format!("{method} {endpoint} in {}.", caller.organization());
        if !cx.interactive() {
            let words = cx.arguments.iter().map(String::as_str).chain(["--yes"]);
            let message = format!("Can't send {method} {endpoint} without a person's approval.");
            return Err(Failure::new(Reason::ConfirmationRequired, message)
                .needs_person()
                .data("effects", json!({ "summary": consequence, "as": caller.json() }))
                .next(
                    Next::new("Once a person approves it", words)
                        .when(format!("Only after a person approves: {consequence}")),
                ));
        }
        caller.place(cx);
        cx.confirm(&format!("Send {method} {endpoint}?"))?;
    }
    sent.push(("authorization".into(), format!("Bearer {}", caller.enter(cx, &config)?)));
    let patience = matches.try_get_one::<Duration>("timeout").ok().flatten().copied().unwrap_or(PATIENCE);
    let request = Request { method, url: url.into(), headers: sent, body, patience, download: false };
    let Exchange { answer, .. } = exchange(cx, &request, reads, reads);
    let response = answer.map_err(|lost| {
        use crate::api::http::Lost;
        match lost {
            lost if reads || matches!(lost, Lost::Unsent(_)) => unreachable(&request.url, lost),
            lost => Failure::new(
                Reason::UnknownOutcome,
                "Can't confirm whether the request finished. Check before you repeat it.",
            )
            .because(format!("{lost}."))
            .retryable(false),
        }
    })?;
    let status = response.status;
    let ok = response.ok();
    let request_id = response.header("x-request-id").map(String::from);
    // The exact answer, whatever it is, and never through a table. Only a terminal gets it escaped.
    let show = |bytes: &[u8]| match cx.terminals.stdout {
        true => cx.print(output::escaped(&String::from_utf8_lossy(bytes)).as_bytes()),
        false => cx.print(bytes),
    };
    if flag(matches, "include") {
        let lines = response.headers.iter().map(|(name, value)| format!("{name}: {value}\n"));
        show(format!("HTTP {status}\n{}\n", lines.collect::<String>()).as_bytes())?;
    }
    show(&response.bytes()?)?;
    if cx.terminals.stdout {
        cx.print(b"\n")?;
    }
    match ok {
        true => Ok(()),
        false => {
            let mut failure = Failure::new(Reason::ApiError, format!("The API answered {status}."));
            failure.request_id = request_id;
            Err(failure.data("httpStatus", json!(status)))
        }
    }
}
