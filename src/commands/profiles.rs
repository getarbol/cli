//! The profiles of this machine: each is an organization of an environment, and the login that reaches it.

use std::collections::BTreeSet;

use serde_json::{Value, json};

use crate::{
    auth::{
        account::{again, describe, login_required},
        login,
        store::{Config, Identity, Profile, Vault, name as valid_name},
    },
    failure::{Failure, Next, Reason, Result},
    terminal::{
        context::Context,
        output::{self, title},
    },
};

pub fn list(cx: &Context) -> Result<()> {
    let config = Config::read(cx)?;
    let is_current = |name: &String| config.current.as_ref() == Some(name) || config.profiles.len() == 1;
    // Which of several is current is a person's choice for themselves, and no answer for an agent.
    let hidden = cx.unattended_agent() && config.places(config.profiles.keys()) > 1;
    if cx.json() {
        let rows = config.profiles.iter().map(|(name, profile)| {
            let mut said = describe(name, profile, is_current(name));
            said.as_object_mut().filter(|_| hidden).map(|fields| fields.shift_remove("current"));
            said
        });
        return cx.print_json(&json!({ "profiles": rows.collect::<Vec<Value>>() }));
    }
    if config.profiles.is_empty() {
        cx.tell("  No profiles.");
        cx.suggest(&Next::new("Log in", ["login"]));
        return Ok(());
    }
    let row = |(name, profile): (&String, &Profile)| {
        json!({
            "current": if is_current(name) { "*" } else { "" },
            "profile": name,
            "organization": profile.organization.label(),
            "login": profile.identity.label(),
            "environment": title(&profile.environment),
            "status": if profile.expired { "Expired" } else { "Active" },
        })
    };
    let columns = ["current", "profile", "organization", "login", "environment", "status"];
    let columns = if hidden { &columns[1..] } else { &columns };
    output::list(cx, &config.profiles.iter().map(row).collect::<Vec<Value>>(), columns)?;
    // The current one is a person's: an agent names one on each command.
    match (cx.unattended_agent(), config.current.is_none()) {
        (true, _) => cx.guide(&Next::new("Act in one", ["<COMMAND>", "--organization", "<ORGANIZATION>"])),
        (_, true) if config.profiles.len() > 1 => cx.suggest(&Next::new("Choose the one to use", ["switch"])),
        _ => cx.guide(&Next::new("Use another", ["switch"])),
    }
    Ok(())
}

/// The profiles somebody means: the one of that name, or those of the organization with that name or id.
fn meant(config: &Config, wanted: &str) -> Vec<String> {
    match config.profiles.contains_key(wanted) {
        true => vec![wanted.into()],
        false => {
            let of = config.profiles.iter().filter(|(_, profile)| profile.organization.is(wanted));
            of.map(|(name, _)| name.clone()).collect()
        }
    }
}

/// Act in another organization from now on. Only a person decides that; an agent names one on each command.
pub fn switch(cx: &Context, wanted: Option<&str>) -> Result<()> {
    if cx.unattended_agent() {
        return Err(Failure::new(
            Reason::PersonRequired,
            "An agent can't change the organization a person works in.",
        )
        .needs_person()
        .row("Fix", "Name the organization on each command with --organization <ORGANIZATION>.")
        .next(Next::new("To change it, a person runs", cx.arguments.iter()).when("Only a person runs it")));
    }
    let mut config = Config::read(cx)?;
    if config.profiles.is_empty() {
        return Err(login_required());
    }
    // WorkOS says which organizations a person joined since: before choosing among them, or when one is not known.
    if wanted.map_or(cx.interactive(), |wanted| meant(&config, wanted).is_empty()) {
        config = cx.waiting("Reading your organizations…", || login::refresh(cx, config))?;
    }
    let all: Vec<String> = config.profiles.keys().cloned().collect();
    let found = wanted.map_or_else(|| all.clone(), |wanted| meant(&config, wanted));
    let chosen = match (found.as_slice(), wanted) {
        ([only], _) => only.clone(),
        ([], Some(wanted)) => {
            let message = format!("You have no organization or profile called {}.", output::clean(wanted));
            let failure = |more: &str| {
                Failure::new(Reason::OrganizationNotFound, format!("{message}{more}"))
                    .data("profiles", json!(all))
            };
            return Err(match config.close_to(wanted) {
                Some(close) => failure(&format!(" Did you mean {close}?"))
                    .data("suggestion", json!(close))
                    .next(Next::new("Switch to that one", ["switch", close])),
                None => failure("").next(Next::new("See the ones you have", ["profiles", "list"])),
            });
        }
        _ if !cx.interactive() => {
            return Err(Failure::new(
                Reason::MissingInput,
                "Name the organization or the profile to switch to.",
            )
            .needs_action()
            .data("profiles", json!(found))
            .next(Next::new("See your profiles", ["profiles", "list"])));
        }
        (found, _) => {
            // Beside its name, only what tells one from another.
            let of = |tell: fn(&Profile) -> String| {
                found.iter().map(|name| tell(&config.profiles[name])).collect::<BTreeSet<_>>().len() > 1
            };
            let logins = of(|profile| profile.identity.label());
            let environments = of(|profile| profile.environment.clone());
            let line = |name: &String| {
                let profile = &config.profiles[name];
                let own = [
                    Some(profile.organization.label().to_string()),
                    logins.then(|| profile.identity.label()),
                    environments.then(|| title(&profile.environment)),
                ];
                own.into_iter().flatten().collect::<Vec<_>>().join("  ")
            };
            let current = found.iter().position(|name| config.current.as_ref() == Some(name)).unwrap_or(0);
            let choices: Vec<String> = found.iter().map(line).collect();
            found[cx.choose("Which organization?", &choices, current)?].clone()
        }
    };
    let profile = enter(cx, &chosen, &config.profiles[&chosen], config.insecure_storage)?;
    let unchanged = config.current.as_ref() == Some(&chosen);
    Config::change(cx, |config| {
        config.profile(&chosen)?;
        config.current = Some(chosen.clone());
        Ok(())
    })?;
    if cx.json() {
        let outcome = if unchanged { "unchanged" } else { "switched" };
        return cx.print_json(&json!({ "profile": describe(&chosen, &profile, true), "outcome": outcome }));
    }
    cx.done(if unchanged { "Unchanged" } else { "Switched" }, profile.organization.label());
    cx.row("Profile", &chosen);
    let (label, who) = profile.identity.row();
    cx.row(label, &who);
    cx.row("Environment", &title(&profile.environment));
    if cx.captured() {
        cx.print(format!("{chosen}\n").as_bytes())?;
    }
    Ok(())
}

/// Get the token of a profile now, so that a sign-in it may ask for comes here and not in the middle of a command.
/// Without a network it is only chosen, and the next command says.
fn enter(cx: &Context, name: &str, profile: &Profile, insecure: bool) -> Result<Profile> {
    let vault = Vault::new(cx, insecure);
    match login::token(cx, &vault, name, profile, false) {
        Ok(token) if !profile.known => {
            let organization = login::learn(cx, name, profile, &token);
            let organization = organization.unwrap_or_else(|_| profile.organization.clone());
            Ok(Profile { organization, ..profile.clone() })
        }
        Err(failure) if failure.reason == Reason::LoginRequired => {
            let person = matches!(profile.identity, Identity::Person { .. });
            if !(person && cx.interactive()) {
                return Err(failure);
            }
            cx.warn("login_required", &failure.message);
            again(cx, name, profile).map(|kept| kept.profile)
        }
        Err(failure) if failure.reason == Reason::InvalidCredential => Err(failure),
        _ => Ok(profile.clone()),
    }
}

pub fn rename(cx: &Context, from: &str, to: &str) -> Result<()> {
    valid_name(to)?;
    let profile = Config::change(cx, |config| {
        let profile = config.profile(from)?.clone();
        if from != to && config.profiles.contains_key(to) {
            return Err(Failure::new(Reason::Conflict, format!("There is already a profile {to}.")));
        }
        config.profiles.remove(from);
        config.profiles.insert(to.into(), profile.clone());
        config.current =
            config.current.take().map(|current| if current == from { to.into() } else { current });
        Ok((profile, config.current.as_deref() == Some(to)))
    })?;
    if cx.json() {
        return cx
            .print_json(&json!({ "profile": describe(to, &profile.0, profile.1), "outcome": "renamed" }));
    }
    cx.done("Renamed", to);
    cx.row("Previous", from);
    if cx.captured() {
        cx.print(format!("{to}\n").as_bytes())?;
    }
    Ok(())
}
