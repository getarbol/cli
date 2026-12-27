//! Logging in and out, and who a command acts as.

use clap::ArgMatches;
use serde_json::{Value, json};

use crate::{
    auth::{
        account::{self, Credential, describe, given, piped},
        login::{self, Place},
        store::{Config, Identity, Organization, PRODUCTION, Profile, Vault, name},
        workos::{self, Wanted},
    },
    cli::{flag, text},
    failure::{Failure, Next, Reason, Result},
    terminal::{
        context::Context,
        output::{clean, some, title},
    },
};

// --------------------------------------------------------------------------------------------------- login

/// Log in: a person in a browser, an application with `--client-id`, or an API key.
pub fn login(cx: &Context, matches: &ArgMatches) -> Result<()> {
    let key = flag(matches, "api-key-stdin");
    let client_id = text(matches, "client-id");
    let by_person = !key && client_id.is_none();
    cx.payload.set(!by_person);
    if by_person && cx.json() {
        return Err(Failure::new(Reason::LoginRequired, "A person approves a sign-in in a browser.")
            .needs_person()
            .row("Fix", "Without a person, pipe in an API key, or put one in ARBOL_API_KEY.")
            .next(Next::new("Log in", cx.arguments.iter().filter(|word| *word != "--json"))));
    }
    let config = Config::read(cx)?;
    let options = cx.options.borrow().clone();
    if !by_person && options.organization.is_some() {
        return Err(Failure::usage("An API key or an application already has its organization."));
    }
    let named = cx.setting(&options.profile, "ARBOL_PROFILE").map(|(profile, _)| profile);
    named.as_deref().map(name).transpose()?;
    let existing = named.as_ref().and_then(|name| config.profiles.get(name));
    let asked = account::named_environment(cx).map(|(name, _)| name);
    if let Some(profile) = existing {
        let person = matches!(profile.identity, Identity::Person { .. });
        if person != by_person || asked.as_ref().is_some_and(|asked| *asked != profile.environment) {
            return Err(login::taken(named.as_deref().unwrap_or_default(), profile));
        }
    }
    let environment = existing.map(|profile| profile.environment.clone()).or(asked);
    let environment = environment.unwrap_or_else(|| PRODUCTION.0.into());
    let api = existing.map_or_else(|| config.api(&environment), |profile| Ok(profile.api.clone()))?;
    let place = Place { environment, api, named, insecure: flag(matches, "insecure-storage") };

    let organization = cx.setting(&options.organization, "ARBOL_ORGANIZATION").map(|(wanted, _)| wanted);
    let user = existing.and_then(|profile| match &profile.identity {
        Identity::Person { user, .. } => Some(user.id.as_str()),
        _ => None,
    });
    let wanted = Wanted {
        no_open: flag(matches, "no-open"),
        organization: organization.as_deref().or(existing.map(|profile| profile.organization.id.as_str())),
        user,
    };
    let kept = match client_id {
        Some(id) => login::machine(cx, place, id, piped(cx)?),
        None if key => login::api_key(cx, place, piped(cx)?),
        None => login::person(cx, place, &wanted),
    };
    let kept = kept.map_err(|mut failure| {
        // Where the system keeps no secrets, the same login goes on with a file.
        if let Some(next) =
            failure.next.iter_mut().find(|next| next.argv.ends_with(&["--insecure-storage".into()]))
        {
            let again = cx.arguments.iter().cloned().chain(["--insecure-storage".into()]);
            next.argv = std::iter::once("arbol".into()).chain(again).collect();
        }
        failure
    })?;
    // A variable comes before every profile.
    let variables = ["ARBOL_API_KEY", "ARBOL_CLIENT_ID"];
    if let Some(variable) = variables.into_iter().find(|name| cx.variable(name).is_some()) {
        let message = format!("{variable} is set, and commands use it instead of any profile.");
        cx.warn("login_overridden", &message);
    }
    if cx.json() {
        return cx.print_json(&json!({
            "profile": describe(&kept.name, &kept.profile, kept.current), "outcome": "logged_in",
        }));
    }
    cx.done("Logged in", kept.profile.organization.label());
    cx.row("Profile", &format!("{}{}", kept.name, if kept.current { " (current)" } else { "" }));
    let (label, who) = kept.profile.identity.row();
    cx.row(label, &who);
    cx.row("Environment", &title(&kept.profile.environment));
    match (kept.current, kept.reached) {
        (true, 1) => {}
        (true, reached) => {
            cx.row("Organizations", &reached.to_string());
            cx.guide(&Next::new("Change organization", ["switch"]));
        }
        (false, _) => cx.guide(&Next::new("Use it by default", ["switch", &kept.name])),
    }
    match cx.captured() {
        true => cx.print(format!("{}\n", kept.name).as_bytes()),
        false => Ok(()),
    }
}

// -------------------------------------------------------------------------------------------------- logout

/// End a login, with the profile of every organization it reached. It leaves this machine even when WorkOS does not
/// answer.
pub fn logout(cx: &Context, all: bool) -> Result<()> {
    let config = Config::read(cx)?;
    let leaving: Vec<(&String, &Profile)> = match all {
        true => config.profiles.iter().collect(),
        false => {
            let login = account::account(cx, &config)?.profile.credential;
            config.profiles.iter().filter(|(_, profile)| profile.credential == login).collect()
        }
    };
    let Some((_, first)) = leaving.first() else { return Err(account::login_required()) };
    let vault = Vault::new(cx, config.insecure_storage);
    let (mut done, mut unconfirmed) = (vec![], vec![]);
    for (name, profile) in &leaving {
        if !done.contains(&&profile.credential) {
            done.push(&profile.credential);
            if !login::end(cx, &vault, profile, &profile.credential)? {
                unconfirmed.push(name);
            }
        }
    }
    let names: Vec<&String> = leaving.iter().map(|(name, _)| *name).collect();
    let current = Config::change(cx, |config| {
        config.profiles.retain(|name, _| !names.contains(&name));
        config.current = config.current.take().filter(|current| config.profiles.contains_key(current));
        // With no login left, the next one asks the system's store again.
        config.insecure_storage &= vault.any();
        Ok(config.current.clone())
    })?;
    if !unconfirmed.is_empty() {
        return Err(Failure::new(
            Reason::UnknownOutcome,
            "This machine has no session any more, but WorkOS did not confirm that every one ended.",
        )
        .row("Fix", "They end on their own when their tokens expire.")
        .data("profiles", json!(names)));
    }
    if cx.json() {
        return cx.print_json(&json!({ "profiles": names, "current": current, "outcome": "logged_out" }));
    }
    match done.len() {
        1 => cx.done("Logged out", &first.identity.label()),
        logins => cx.done("Logged out", &format!("{logins} logins")),
    }
    cx.row("Profiles", &some(&names, 10));
    if current.is_none() && config.profiles.len() > names.len() {
        cx.guide(&Next::new("Choose the profile to use now", ["switch"]));
    }
    Ok(())
}

// -------------------------------------------------------------------------------------------------- whoami

/// Who and where a command acts, decided as every command decides it.
pub fn whoami(cx: &Context, key_from_pipe: bool, check: bool) -> Result<()> {
    let config = Config::read(cx)?;
    let caller = account::caller(cx, &config, given(cx, key_from_pipe)?)?;
    let session = |token: &str| login::session(cx, &caller.api, token);
    // A profile says it by itself. A credential given to the command does not: WorkOS or the API is asked.
    let (organization, session) = match &caller.credential {
        Credential::Profile(account) => {
            let session = match check {
                true => Some(session(&caller.token(cx, &config, true)?)?),
                false => None,
            };
            (account.profile.organization.clone(), session)
        }
        Credential::ApiKey(key) => {
            let session = session(key)?;
            let organization = Organization::unnamed(session["organizationId"].as_str().unwrap_or("unknown"));
            (login::described(cx, &caller.api, key, &organization).unwrap_or(organization), Some(session))
        }
        Credential::Machine { id, secret } => {
            let endpoint = workos::token_endpoint(cx, &caller.api)?;
            let (access, organization) = workos::machine_token(cx, &endpoint, id, secret)?;
            let session = if check { Some(session(&access.token)?) } else { None };
            let organization = Organization::unnamed(&organization);
            (login::described(cx, &caller.api, &access.token, &organization).unwrap_or(organization), session)
        }
    };
    let permissions = session.map(|mut session| session["permissions"].take());
    let source = match &caller.credential {
        Credential::Profile(account) => account.source,
        _ if key_from_pipe => "option",
        Credential::ApiKey(_) => "ARBOL_API_KEY",
        Credential::Machine { .. } => "ARBOL_CLIENT_ID",
    };
    if cx.json() {
        let mut who = match &caller.credential {
            Credential::Profile(account) => {
                let current = config.current.as_ref() == Some(&account.name);
                describe(&account.name, &account.profile, current)
            }
            _ => json!({ "credential": caller.kind(), "organization": organization }),
        };
        if let Credential::Machine { id, .. } = &caller.credential {
            who["clientId"] = json!(id);
        }
        who["source"] = json!(source);
        who["environment"] = json!({ "name": caller.environment, "api": caller.api });
        if let Some(permissions) = permissions {
            who["permissions"] = permissions;
        }
        return cx.print_json(&who);
    }
    let from = match source {
        "current" => " (current)".into(),
        "only" | "option" => String::new(),
        variable => format!(" (from {variable})"),
    };
    let mut rows: Vec<(&str, String)> = match &caller.credential {
        Credential::Profile(account) => {
            let (label, who) = account.profile.identity.row();
            vec![("Profile", format!("{}{from}", account.name)), (label, who)]
        }
        Credential::ApiKey(_) => vec![("Credential", format!("API key{from}"))],
        Credential::Machine { id, .. } => vec![("Application", format!("{id}{from}"))],
    };
    rows.push((
        "Organization",
        match &organization.name {
            Some(name) => format!("{name} ({})", organization.id),
            None => organization.id.clone(),
        },
    ));
    rows.push(("Time Zone", organization.time_zone.clone().unwrap_or_default()));
    if let Some(account) = caller.account() {
        rows.push(("Status", if account.profile.expired { "Expired" } else { "Active" }.into()));
    }
    rows.push(("Environment", format!("{} ({})", title(&caller.environment), caller.api)));
    if let Some(permissions) = permissions.as_ref().and_then(Value::as_array) {
        let names: Vec<&str> = permissions.iter().filter_map(Value::as_str).collect();
        rows.push(("Permissions", if names.is_empty() { "none".into() } else { names.join(", ") }));
    }
    let pad = if cx.terminals.stdout { "  " } else { "" };
    let rows = rows.iter().filter(|(_, value)| !value.is_empty());
    let text: String = rows.map(|(label, value)| format!("{pad}{label:<16}{}\n", clean(value))).collect();
    cx.print(text.as_bytes())?;
    if let Some(account) = caller.account().filter(|account| account.profile.expired) {
        cx.suggest(&Next::new("Log in again", ["login", "--profile", &account.name]));
    }
    Ok(())
}
