//! A command of the Arbol API, from what was typed to what is shown.

use std::{fs, io::Write, path::PathBuf, time::Duration};

use clap::ArgMatches;
use percent_encoding::percent_decode_str;
use serde_json::{Map, Value, json};

use crate::{
    api::{
        call::{self, Call, decode, inspection, promised},
        catalog::{self, Body, Command, Effect, Field},
        files,
        http::{PATIENCE, Request, Response},
        input::{self, Input},
    },
    auth::{
        account::{self, Caller, Credential},
        store::{Config, PRODUCTION, random_name},
    },
    cli::{flag, many, text},
    failure::{Explain, Failure, Next, Reason, Result},
    terminal::{
        context::Context,
        interrupt,
        output::{self, Around},
    },
};

/// How a list is asked for: a page, a number of items, or all of them.
struct Pages {
    /// How many items are wanted in all.
    wanted: Option<u64>,
    all: bool,
    /// The most items the API gives in one page, when a page can be asked for by its size.
    page: Option<u64>,
}

impl Pages {
    fn new(cx: &Context, command: &Command, matches: &ArgMatches, input: &mut Input) -> Result<Self> {
        let limit = &command.input_schema["properties"]["limit"];
        let most = limit["maximum"].as_u64();
        let all = flag(matches, "all");
        let wanted = input.get("limit").and_then(Value::as_u64);
        if all && wanted.is_some() {
            return Err(Failure::usage("Can't use --limit with --all."));
        }
        if let (false, Some(wanted), Some(most)) = (command.after.is_some(), wanted, most)
            && wanted > most
        {
            // It has no other page to go on with, so its most is all there is.
            cx.warn("limit_clamped", &format!("This list gives {most} at most, so --limit is {most}."));
            input.insert("limit".into(), json!(most));
        }
        let page = (command.after.is_some() && limit.is_object()).then(|| most.unwrap_or(100));
        if let Some(page) = page.filter(|page| all || wanted.is_some_and(|wanted| wanted > *page)) {
            input.insert("limit".into(), json!(page));
        }
        Ok(Self { wanted, all, page })
    }

    /// Whether another page is wanted after this many items, and its size when it can be asked for.
    fn next(&self, fetched: u64) -> Option<Option<u64>> {
        match self.wanted {
            Some(wanted) => (fetched < wanted).then(|| self.page.map(|page| page.min(wanted - fetched))),
            None => self.all.then_some(self.page),
        }
    }
}

pub fn run(cx: &Context, name: &str, command: &Command, matches: &ArgMatches) -> Result<()> {
    let owners = input::stdin_owners(command, matches);
    if owners.len() > 1 {
        return Err(Failure::usage(format!("Only one option can read stdin, not {}.", owners.join(" and "))));
    }
    cx.payload.set(!owners.is_empty());
    if command.deprecated {
        cx.warn("deprecated", &format!("arbol {name} is deprecated and will be removed."));
    }

    // Whose command it is says in which time zone its days are. That nobody is signed in is said last, once
    // the input is right, unless a day depends on it.
    let config = Config::read(cx)?;
    let caller = account::caller(cx, &config, account::given(cx, flag(matches, "api-key-stdin"))?);
    let needs_zone = input::needs_zone(command, matches);
    let dry_run_only = flag(matches, "dry-run");
    let zone = match &caller {
        Ok(caller) if needs_zone => caller.ask_zone(cx, &config)?,
        // Without a day to place, it only decides in which hours the answer is shown.
        Ok(caller) if caller.is_new() && !dry_run_only => caller.ask_zone(cx, &config).ok().flatten(),
        Ok(caller) => caller.zone(),
        Err(_) if needs_zone => return caller.map(drop),
        Err(_) => None,
    };
    cx.zone.replace(zone.clone());

    let mut input = input::read(cx, command, matches, zone.as_ref())?;
    let file = input::upload(cx, command, matches, &mut input)?;
    let pages = Pages::new(cx, command, matches, &mut input)?;
    input::identify(command, &mut input);
    let mut sent = files::embed(cx, command, &mut input)?;
    input::check(cx, name, command, &sent)?;
    input::check_range(command, &sent)?;
    cx.times.replace(input::times(command, matches, &sent));
    let fields = many(matches, "fields");
    output::check_fields(command, &fields)?;
    let patience = matches.try_get_one::<Duration>("timeout").ok().flatten().copied().unwrap_or(PATIENCE);

    if dry_run_only {
        // Nobody needs to be signed in to see what a command would send.
        let caller = match caller {
            Err(failure) if failure.reason == Reason::LoginRequired => None,
            caller => Some(caller?),
        };
        // Whoever approves it later has to see what it is about, so what it would change is read now.
        let token = caller.as_ref().filter(|_| command.confirmation.is_some());
        let token = token.and_then(|caller| Some((caller, caller.token(cx, &config, false).ok()?)));
        let found =
            token.map(|(caller, token)| resolve(cx, name, command, caller, &token, &input)).transpose()?;
        return dry_run(cx, &config, command, &input, file, caller.as_ref(), &found.unwrap_or_default());
    }
    let destination = destination(cx, command, matches)?;
    let caller = caller?;
    let authorization = &command.authorization;
    // An API key may be a person's own, and only the API knows whose it is.
    if caller.kind() == "machine" && !authorization.allow_api_key {
        let message = format!("arbol {name} needs a person's login, not an application.");
        return Err(Failure::new(Reason::LoginRequired, message)
            .needs_person()
            .next(Next::new("Log in", ["login"])));
    }
    if caller.is_person() && !authorization.allow_user_session {
        return Err(Failure::new(Reason::MissingInput, format!("arbol {name} needs an API key."))
            .needs_person()
            .row("Fix", "Put it in ARBOL_API_KEY, or pipe it to --api-key-stdin."));
    }
    let mut request = call::request(&caller.api, command, &sent, file, patience)?;
    let token = caller.enter(cx, &config)?;
    match command.confirmation.as_ref().filter(|_| !flag(matches, "yes")) {
        Some(consequence) => {
            let target = resolve(cx, name, command, &caller, &token, &sent)?;
            confirm(cx, name, command, consequence, &caller, &sent, &target)?;
        }
        None => caller.introduce(cx, &config, !command.question),
    }
    let credential = ("authorization".to_string(), format!("Bearer {token}"));
    request.headers.push(credential.clone());

    let call = Call { name, command };
    let response = match call::run(cx, &call, &caller, &request, &sent) {
        // The insurer was asked nothing yet, so the same request goes again with the account somebody chose.
        Err(failure) if failure.reason == Reason::MissingConnection => {
            let id = connection(cx, &call, &caller, &token, failure)?;
            sent.insert(call::CONNECTION.into(), json!(id));
            request = call::request(&caller.api, command, &sent, request.body.take(), patience)?;
            request.headers.push(credential);
            call::run(cx, &call, &caller, &request, &sent)?
        }
        answered => answered?,
    };
    if command.download {
        return save(cx, response, destination, flag(matches, "force"));
    }
    let accepted = response.status == 202;
    let mut answer = promised(command, response)?;
    more_pages(cx, &call, &caller, &pages, &mut sent, &mut request, &mut answer)?;
    let secrets: Vec<&str> =
        command.fields.iter().filter(|field| field.secret).map(Field::own_name).collect();
    output::withhold(&mut answer, &secrets);

    let outcome = command.outcome.as_deref().map(|outcome| if accepted { "accepted" } else { outcome });
    let items = command.items.as_deref().filter(|items| answer[*items].is_array());
    let next = match outcome {
        Some(_) => inspection(command, &sent, &answer).map(|next| next.with(cx.place())),
        None => items.and_then(|_| next_page(cx, command, &sent, &answer)),
    };
    output::select(&mut answer, items, &fields);
    if cx.json() {
        return cx.print_json(&output::with_outcome(answer, outcome, next.as_ref()));
    }
    let resource = command.inspect.as_ref().map_or("", |inspect| inspect.resource.as_str());
    match (outcome, items) {
        (Some(outcome), _) => output::show_change(cx, &answer, outcome, resource, next.as_ref()),
        (None, Some(items)) => {
            let around = Around {
                empty: empty(name, command, matches, &caller),
                first: first(name, command, matches),
                next,
            };
            output::show_list(cx, command, &answer, items, &fields, &around)
        }
        (None, None) => output::show_resource(cx, &answer),
    }
}

/// The filters a list was asked with, by their options.
fn filters<'a>(command: &'a Command, matches: &ArgMatches) -> Vec<&'a str> {
    let paging = ["cursor", "endingBefore", "limit", "order", "page", "startingAfter"];
    // A page goes forward or backward. A conversation is inbound or outbound, which is a filter.
    let turns = |field: &Field| {
        field.name == "direction" && field.choices.iter().flatten().any(|choice| choice == "backward")
    };
    let filters =
        command.fields.iter().filter(|field| !paging.contains(&field.name.as_str()) && !turns(field));
    let given = filters.filter(|field| !many(matches, &crate::cli::field_id(&field.name)).is_empty());
    given.map(|field| field.flag.as_str()).collect()
}

/// What an empty list says: that there is nothing in this organization, or that the filters leave nothing.
fn empty(name: &str, command: &Command, matches: &ArgMatches, caller: &Caller) -> String {
    let noun = name.split(' ').rev().nth(1).unwrap_or("results").replace('-', " ");
    match filters(command, matches).as_slice() {
        // What is empty is what the argument names, and not the organization.
        [] => match caller.account().filter(|_| command.path_fields.is_empty()) {
            Some(account) => format!("  No {noun} in {}.", account.profile.organization.label()),
            None => format!("  No {noun}."),
        },
        [only] => {
            // Without it the list may still leave some out: then there is nothing sure to say.
            let field = command.fields.iter().find(|field| field.flag == *only);
            let leaves_out = |field: &Field| {
                let said = field.description.to_lowercase();
                field.default.is_some()
                    || ["default", "omit", "unless"].iter().any(|word| said.contains(word))
            };
            match field.is_some_and(leaves_out) {
                true => format!("  No {noun} match this filter."),
                false => format!("  No {noun} match this filter. Remove --{only} to see all {noun}."),
            }
        }
        _ => format!("  No {noun} match these filters."),
    }
}

/// The command that makes the first of an empty list.
fn first(name: &str, command: &Command, matches: &ArgMatches) -> Option<Next> {
    let group = name.strip_suffix(" list")?;
    let create = format!("{group} create");
    (filters(command, matches).is_empty() && catalog::command(&create).is_some())
        .then(|| Next::new("See how to create one", create.split(' ').chain(["--help"])))
}

/// The request, and who would send it where, without sending it.
fn dry_run(
    cx: &Context,
    config: &Config,
    command: &Command,
    input: &Input,
    file: Option<Vec<u8>>,
    caller: Option<&Caller>,
    found: &Map<String, Value>,
) -> Result<()> {
    let environment = account::named_environment(cx).map_or(PRODUCTION.0.into(), |(name, _)| name);
    let api = caller.map_or_else(|| config.api(&environment), |caller| Ok(caller.api.clone()))?;
    let request = call::request(&api, command, input, file, PATIENCE)?;
    let headers =
        request.headers.iter().filter(|(name, _)| command.headers.values().any(|wire| wire == name));
    let headers: Map<String, Value> = headers.map(|(name, value)| (name.clone(), json!(value))).collect();
    let secrets: Vec<&str> =
        command.fields.iter().filter(|field| field.secret).map(Field::own_name).collect();
    let body = request.body.as_ref().map(|body| match command.body {
        Some(Body::File) => json!({ "bytes": body.len() }),
        _ => {
            let mut body = serde_json::from_slice(body).unwrap_or_default();
            output::withhold(&mut body, &secrets);
            body
        }
    });
    let mut planned = json!({ "operation": command.operation, "method": request.method, "url": request.url });
    if !headers.is_empty() {
        planned["headers"] = json!(headers);
    }
    if let Some(body) = &body {
        planned["body"] = body.clone();
    }
    if let Some(consequence) = &command.confirmation {
        planned["approval"] =
            json!(format!("A person approves it first, and then it takes --yes. {consequence}"));
    }
    if !found.is_empty() {
        planned["resource"] = json!(found);
    }
    planned["as"] = caller.map_or(Value::Null, Caller::json);
    planned["outcome"] = json!("planned");
    if cx.json() {
        return cx.print_json(&planned);
    }
    cx.tell("Nothing was sent. This is the request:");
    if let Some(caller) = caller {
        caller.place(cx);
    }
    cx.rows(&output::rows_of(cx, found));
    if command.confirmation.is_some() {
        cx.row("Approval", "A person approves it first, and then it takes --yes.");
    }
    let headers: String = headers
        .iter()
        .map(|(name, value)| format!("{name}: {}\n", value.as_str().unwrap_or_default()))
        .collect();
    let body = body.map(|body| serde_json::to_string_pretty(&body).expect("JSON") + "\n").unwrap_or_default();
    cx.print(format!("{} {}\n{headers}{body}", request.method, request.url).as_bytes())
}

/// What the resource a command is about to change says of itself, so that nobody approves an id: a few of its
/// fields, from the command that reads it. One that does not exist is said now, before anything is asked.
fn resolve(
    cx: &Context,
    name: &str,
    command: &Command,
    caller: &Caller,
    token: &str,
    input: &Input,
) -> Result<Map<String, Value>> {
    let reader = name.rsplit_once(' ').map(|(group, _)| format!("{group} get"));
    let Some((reader, get)) = reader.and_then(|name| Some((catalog::command(&name)?, name))) else {
        return Ok(Map::new());
    };
    let names = |command: &Command| -> Vec<String> {
        command.path_fields.iter().map(|argument| argument.name.clone()).collect()
    };
    if names(&reader) != names(command) || reader.effect != Effect::Read {
        return Ok(Map::new());
    }
    let known = names(command);
    let input: Input = input
        .iter()
        .filter(|(name, _)| known.contains(name))
        .map(|(name, value)| (name.clone(), value.clone()))
        .collect();
    let mut request = call::request(&caller.api, &reader, &input, None, PATIENCE)?;
    request.headers.push(("authorization".into(), format!("Bearer {token}")));
    match call::run(cx, &Call { name: &get, command: &reader }, caller, &request, &input).and_then(decode) {
        Ok(found) => Ok(output::telling(&found)),
        Err(failure) if failure.reason == Reason::NotFound => Err(failure),
        // Whoever may change it and not read it approves its id.
        Err(failure) => {
            cx.debug(|| format!("what it changes could not be read: {}", failure.reason.code()));
            Ok(Map::new())
        }
    }
}

/// Which account to use of an insurer or system that has several here. A person at the terminal chooses, and
/// anybody else is told which there are: none is ever taken for them.
fn connection(
    cx: &Context,
    call: &Call,
    caller: &Caller,
    token: &str,
    failure: Box<Failure>,
) -> Result<String> {
    let Some(field) = call.command.fields.iter().find(|field| field.name == call::CONNECTION) else {
        return Err(failure.next(Next::new("Check for a newer CLI", ["upgrade", "--check"])));
    };
    let flag = format!("--{}", field.flag);
    let name_it = |id: &str| cx.again().into_iter().chain([flag.clone(), id.to_string()]);
    let accounts = accounts(cx, call.name, caller, token);
    if accounts.is_empty() {
        return Err(call::connected(cx, failure).next(Next::new("Name one", name_it("<CONNECTION>"))));
    }
    let of = |account: &Value, field: &str| output::clean(account[field].as_str().unwrap_or_default());
    // The integration is said beside each account only when they are not all of one.
    let mixed = accounts.iter().any(|account| account["integration"] != accounts[0]["integration"]);
    let label = |account: &Value| {
        let integration = if mixed { of(account, "integration") + " · " } else { String::new() };
        let review = if account["ready"] == false { " (needs review in Nido)" } else { "" };
        format!("{integration}{}{review}", of(account, "name"))
    };
    if cx.interactive() {
        let choices: Vec<String> = accounts.iter().map(label).collect();
        let question = match mixed {
            true => "Which account?".into(),
            false => format!("Which account of {}?", of(&accounts[0], "integration")),
        };
        let id = of(&accounts[cx.choose(&question, &choices, 0)?], "id");
        cx.guide(&Next::new("The same without a question", name_it(&id)));
        return Ok(id);
    }
    let failure = accounts.iter().fold(failure, |failure, one| failure.row(label(one), of(one, "id")));
    Err(failure.data("connections", json!(accounts)).next(
        Next::new("Name the one the person asked for", name_it("<CONNECTION>")).when(
            "Replace <CONNECTION> with the id, in data.connections, of the account the person asked for; ask them when it is not clear",
        ),
    ))
}

/// The accounts to choose from: those of what a command asks, with the name of their integration. One service may be
/// several integrations, such as `sura` and `sura-agenda`, and one with a single account leaves nothing to choose.
fn accounts(cx: &Context, name: &str, caller: &Caller, token: &str) -> Vec<Value> {
    let listed = catalog::command(call::CONNECTIONS)
        .and_then(|_| call::peek(cx, &caller.api, call::CONNECTIONS, token).ok())
        .map(|(_, answer)| answer["data"].as_array().cloned().unwrap_or_default());
    let provider = name.split(' ').next().unwrap_or_default();
    let asked =
        |id: &str| id.strip_prefix(provider).is_some_and(|rest| rest.is_empty() || rest.starts_with('-'));
    let mut accounts = Vec::new();
    for integration in listed.unwrap_or_default() {
        let own = integration["accounts"].as_array().filter(|own| own.len() > 1);
        let own = own.filter(|_| integration["id"].as_str().is_some_and(asked));
        accounts.extend(own.into_iter().flatten().cloned().map(|mut account| {
            account["integration"] = integration["name"].clone();
            account
        }));
    }
    accounts
}

/// A change with consequences needs a person's yes, or `--yes`.
fn confirm(
    cx: &Context,
    name: &str,
    command: &Command,
    consequence: &str,
    caller: &Caller,
    input: &Input,
    found: &Map<String, Value>,
) -> Result<()> {
    let target = command.path_fields.iter().filter_map(|argument| input.get(&argument.name)?.as_str());
    let target: Vec<&str> = target.collect();
    let mut words = name.split(' ').rev();
    let action = words.next().unwrap_or(name).replace('-', " ");
    let noun = output::singular(words.next().unwrap_or("resource")).replace('-', " ");
    let object = output::clean(format!("{action} {noun} {}", target.join(" ")).trim_end());
    let said = output::rows_of(cx, found);
    if cx.interactive() {
        caller.place(cx);
        cx.rows(&said);
        if !consequence.is_empty() {
            cx.tell("");
            cx.note(consequence);
        }
        let mut letters = object.chars();
        let question: String =
            letters.next().into_iter().flat_map(char::to_uppercase).chain(letters).collect();
        return cx.confirm(&format!("{question}?"));
    }
    let place = match &caller.credential {
        Credential::Profile(account) => vec!["--profile", account.name.as_str()],
        _ => vec![],
    };
    let named = cx.options.borrow().profile.is_some();
    let again = cx.again();
    let words = again.iter().map(String::as_str).chain(["--yes"]);
    let words = words.chain(place.into_iter().filter(|_| !named));
    let effects = json!({ "summary": consequence, "target": target, "resource": found, "as": caller.json() });
    let failure =
        Failure::new(Reason::ConfirmationRequired, format!("Can't {object} without a person's approval."))
            .needs_person()
            .row("Organization", caller.organization());
    let failure = said.into_iter().fold(failure, |failure, (label, text)| failure.row(label, text));
    Err(failure
        .row("Effect", consequence)
        .row("Fix", "Show this to the person, and add --yes only after they approve it.")
        .data("effects", effects)
        .next(
            Next::new("Once a person approves it", words)
                .when(format!("Only after a person approves: {consequence}")),
        ))
}

/// Ask for the pages that are still wanted. A page that fails leaves nothing on stdout: an incomplete list is
/// never shown as the whole one.
fn more_pages(
    cx: &Context,
    call: &Call,
    caller: &Caller,
    pages: &Pages,
    input: &mut Input,
    request: &mut Request,
    answer: &mut Value,
) -> Result<()> {
    let Some(after) = turning(call.command, input) else { return Ok(()) };
    let items = call.command.items.as_deref().unwrap_or("data");
    let backward = is_backward(input);
    let mut seen = Vec::new();
    loop {
        let fetched = answer[items].as_array().map_or(0, Vec::len);
        let Some(size) = pages.next(fetched as u64) else { return Ok(()) };
        let incomplete = || {
            let message = "The API didn't give the rest of this list, so none of it is shown.";
            Failure::new(Reason::InvalidResponse, message).data("rowsFetched", json!(fetched))
        };
        let (more, start) = next_start(call.command, input, answer);
        let Some(start) = start else { return if more { Err(incomplete()) } else { Ok(()) } };
        if seen.contains(&start) {
            return Err(incomplete());
        }
        seen.push(start.clone());
        input.insert(after.into(), json!(start));
        input.extend(size.map(|size| ("limit".to_string(), json!(size))));
        let page = call::request(&caller.api, call.command, input, None, request.patience)?;
        (request.url, request.body) = (page.url, page.body);
        let page = call::run(cx, call, caller, request, input)
            .and_then(decode)
            .map_err(|failure| failure.data("rowsFetched", json!(fetched)).data(after, json!(start)))?;
        let Value::Object(mut page) = page else { return Err(incomplete()) };
        let (Some(Value::Array(all)), Some(Value::Array(more))) = (answer.get_mut(items), page.remove(items))
        else {
            return Err(incomplete());
        };
        let at = if backward { 0 } else { all.len() };
        all.splice(at..at, more);
        // What the last page says of going on is what the whole list says.
        for more in ["pageInfo", "hasMore", "nextPage"] {
            if let Some(told) = page.remove(more) {
                answer[more] = told;
            }
        }
    }
}

/// The input field that says where the next page starts. A list that goes on after an item goes back before one.
fn turning(command: &Command, input: &Input) -> Option<&'static str> {
    match command.after.as_deref()? {
        "startingAfter" if input.contains_key("endingBefore") => Some("endingBefore"),
        "startingAfter" => Some("startingAfter"),
        "page" => Some("page"),
        _ => Some("cursor"),
    }
}

/// Whether a list is asked for from its end: each page is in the list's order, and the next one goes before it.
fn is_backward(input: &Input) -> bool {
    input.contains_key("endingBefore")
        || input.get("direction").is_some_and(|direction| direction == "backward")
}

/// Whether the API says that there is a page after this one, and where it starts. A page that goes back starts before
/// its first item, and what a feed always tells is where to go on another day, and not that there is more.
fn next_start(command: &Command, input: &Input, answer: &Value) -> (bool, Option<String>) {
    let items = command.items.as_deref().and_then(|items| answer[items].as_array());
    let id = |item: Option<&Value>| item.and_then(|item| item["id"].as_str().map(String::from));
    let more = &answer["hasMore"];
    let told = |start: Option<String>| (*more == true, start.filter(|_| *more == true));
    let (more, start) = match turning(command, input) {
        None => return (false, None),
        Some("startingAfter") => return told(id(items.and_then(|items| items.last()))),
        Some("endingBefore") => return told(id(items.and_then(|items| items.first()))),
        Some("page") => return told(answer["nextPage"].as_str().map(String::from)),
        Some(_) => {
            let info = &answer["pageInfo"];
            match is_backward(input) {
                true => (&info["hasPreviousPage"], info["previousCursor"].as_str()),
                false => (&info["hasNextPage"], info["nextCursor"].as_str()),
            }
        }
    };
    (*more == true, start.filter(|_| *more != false).map(String::from))
}

/// The same command for the page after this one, or before it when the list is read back.
fn next_page(cx: &Context, command: &Command, input: &Input, answer: &Value) -> Option<Next> {
    let start = next_start(command, input, answer).1?;
    let field = turning(command, input)?;
    let option = command.fields.iter().find(|own| own.name == field).map(|own| format!("--{}", own.flag))?;
    let plain = start.chars().all(|c| c.is_ascii_alphanumeric() || "_-.=~+/:".contains(c));
    let mut words: Vec<&str> = Vec::new();
    let again = cx.again();
    let mut typed = again.iter().map(String::as_str);
    while let Some(word) = typed.next() {
        match word.strip_prefix(option.as_str()) {
            Some("") => drop(typed.next()),
            Some(rest) if rest.starts_with('=') => {}
            _ => words.push(word),
        }
    }
    let next = || Next::new("Next page", words.into_iter().chain([option.as_str(), &start]));
    plain.then(|| next().when("There are more than these. This gets the next page, and --all gets every one"))
}

// --------------------------------------------------------------------------------------------------- files

enum Destination {
    Stdout,
    File(PathBuf),
    /// A folder, where the file keeps the name it travels with.
    Folder(PathBuf),
}

/// Where a file goes, decided before it is asked for.
fn destination(cx: &Context, command: &Command, matches: &ArgMatches) -> Result<Destination> {
    let typed = text(matches, "output");
    if let Some(format @ ("json" | "yaml" | "table" | "text")) = typed.as_deref() {
        return Err(Failure::usage(format!(
            "--output names a file, not a format. Use --json, or --output ./{format}."
        )));
    }
    let path = match typed.as_deref() {
        _ if !command.download => return Ok(Destination::Stdout),
        Some("-") => return Ok(Destination::Stdout),
        None if !cx.terminals.stdout && !cx.json() => return Ok(Destination::Stdout),
        None => {
            let missing =
                Failure::new(Reason::MissingInput, "Say where to save the file with --output <FILE>.");
            return Err(missing.needs_action());
        }
        Some(path) => PathBuf::from(path),
    };
    match path.is_dir() {
        true => Ok(Destination::Folder(path)),
        false => free(path, flag(matches, "force")).map(Destination::File),
    }
}

/// A path where a file may be written: what is there is only replaced when somebody says so.
fn free(path: PathBuf, force: bool) -> Result<PathBuf> {
    match path.exists() && !force {
        true => Err(Failure::new(Reason::Conflict, format!("{} already exists.", path.display()))
            .needs_action()
            .row("Fix", "Name another file, or replace it with --force.")),
        false => Ok(path),
    }
}

/// The name a file travels with (RFC 6266), as a name in a folder and never a path.
fn own_name(response: &Response) -> String {
    let header = response.header("content-disposition").unwrap_or_default();
    let part = |key: &str| header.split(';').find_map(|part| part.trim().strip_prefix(key));
    let encoded = part("filename*=").and_then(|value| value.split("''").nth(1));
    let encoded = encoded.map(|value| percent_decode_str(value).decode_utf8_lossy().into_owned());
    let name = encoded.or_else(|| part("filename=").map(|value| value.trim_matches('"').into()));
    let name = name.as_deref().and_then(|name| name.rsplit(['/', '\\']).next()).map(output::clean);
    name.filter(|name| !["", ".", ".."].contains(&name.as_str())).unwrap_or_else(|| "download".into())
}

/// Keep a file's exact bytes. A file on disk appears whole or not at all.
fn save(cx: &Context, mut response: Response, destination: Destination, force: bool) -> Result<()> {
    let kind = response.header("content-type").map(String::from);
    let path = match destination {
        Destination::Stdout => return cx.print(&response.bytes()?),
        Destination::File(path) => path,
        Destination::Folder(folder) => free(folder.join(own_name(&response)), force)?,
    };
    let name = path.file_name().and_then(|name| name.to_str()).unwrap_or("download");
    let temporary = path.with_file_name(format!(".{name}.{}.part", random_name()));
    interrupt::partial(Some(temporary.clone()));
    let written = fs::File::create_new(&temporary).and_then(|mut file| {
        let bytes = std::io::copy(&mut response.body, &mut file)?;
        file.flush()?;
        fs::rename(&temporary, &path)?;
        Ok(bytes)
    });
    interrupt::partial(None);
    if written.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    let bytes = written.explain(Reason::Failed, &format!("Couldn't save {}", path.display()))?;
    if cx.json() {
        return cx
            .print_json(&json!({ "file": path, "bytes": bytes, "contentType": kind, "outcome": "saved" }));
    }
    cx.done("Saved", &path.display().to_string());
    cx.row("Size", &output::size(bytes));
    Ok(())
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::{Input, next_start};
    use crate::api::catalog;

    #[test]
    fn a_page_says_where_the_next_one_starts() {
        let command = catalog::command("gmedic agendas list").unwrap();
        let first = Input::new();
        let page = |next: Option<&str>| json!({ "data": [{ "id": "a" }], "pageInfo": { "hasNextPage": next.is_some(), "nextCursor": next } });
        assert_eq!(next_start(&command, &first, &page(Some("c1"))), (true, Some("c1".into())));
        assert_eq!(next_start(&command, &first, &page(None)), (false, None));
        // Or only that there are more, and the next one starts after its last item.
        let page =
            |more: bool| json!({ "object": "list", "data": [{ "id": "a" }, { "id": "b" }], "hasMore": more });
        for name in ["caoba appointments list", "manglar catalogs providers list", "saman conversations list"]
        {
            let command = catalog::command(name).unwrap();
            assert_eq!(next_start(&command, &first, &page(true)), (true, Some("b".into())), "{name}");
            assert_eq!(next_start(&command, &first, &page(false)), (false, None), "{name}");
        }
        let command = catalog::command("saman conversations list").unwrap();
        assert_eq!(next_start(&command, &first, &json!({ "data": [], "hasMore": true })), (true, None));
        // Read back, the next one ends before its first item.
        let back = Input::from_iter([("endingBefore".to_string(), json!("c"))]);
        assert_eq!(next_start(&command, &back, &page(true)), (true, Some("a".into())));
        assert_eq!(next_start(&command, &back, &page(false)), (false, None));
        // A search gives the next page, and a feed always does: only `hasMore` says whether there is one now.
        let command = catalog::command("saman conversations changes list").unwrap();
        let page = |more: bool| json!({ "data": [{ "id": "a" }], "hasMore": more, "nextPage": "pag_2" });
        assert_eq!(next_start(&command, &first, &page(true)), (true, Some("pag_2".into())));
        assert_eq!(next_start(&command, &first, &page(false)), (false, None));
    }
}
