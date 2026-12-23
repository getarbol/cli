//! The environments commands can act in. Production is built in; any other is one a person adds, by the
//! address of its API. A profile belongs to one, and its login is never sent to another.

use serde_json::{Value, json};

use crate::{
    auth::{
        store::{Config, PRODUCTION, name as valid_name},
        workos::discover,
    },
    failure::{Failure, Next, Reason, Result},
    terminal::{context::Context, output},
};

/// `https://host[:port]`, with nothing after it.
fn origin(raw: &str) -> Result<String> {
    let url = url::Url::parse(raw).ok().filter(|url| {
        url.scheme() == "https"
            && url.path() == "/"
            && url.query().is_none()
            && url.fragment().is_none()
            && url.username().is_empty()
            && url.password().is_none()
    });
    url.map(|url| url.origin().ascii_serialization()).ok_or_else(|| {
        Failure::usage("An environment's address is https:// and a host, with nothing after it.")
    })
}

fn all(config: &Config) -> Vec<(&str, &str, usize)> {
    let production = std::iter::once(PRODUCTION);
    let added = config.environments.iter().map(|(name, api)| (name.as_str(), api.as_str()));
    let profiles =
        |name: &str| config.profiles.values().filter(|profile| profile.environment == name).count();
    production.chain(added).map(|(name, api)| (name, api, profiles(name))).collect()
}

pub fn list(cx: &Context) -> Result<()> {
    let config = Config::read(cx)?; // Where the current profile is, which is where a person's commands act.
    let current = config.current.as_ref().and_then(|name| config.profiles.get(name));
    let current = current.map_or(PRODUCTION.0, |profile| profile.environment.as_str());
    let environments = all(&config);
    let row = |(name, api, profiles): &(&str, &str, usize)| match cx.json() {
        true => json!({ "name": name, "current": *name == current, "api": api, "profiles": profiles }),
        false => json!({
            "current": if *name == current { "*" } else { "" },
            "environment": name, "api": api, "profiles": profiles,
        }),
    };
    let rows: Vec<Value> = environments.iter().map(row).collect();
    match cx.json() {
        true => cx.print_json(&json!({ "environments": rows })),
        false => output::list(cx, &rows, &["current", "environment", "api", "profiles"]),
    }
}

pub fn add(cx: &Context, name: &str, address: &str) -> Result<()> {
    valid_name(name)?;
    let api = origin(address)?;
    let config = Config::read(cx)?;
    if let Some((_, known, _)) = all(&config).into_iter().find(|(known, ..)| *known == name) {
        return match known == api {
            true => done(cx, name, &api, "unchanged"),
            false => Err(Failure::new(Reason::Conflict, format!("Environment {name} is already {known}."))),
        };
    }
    // One nobody can log in to is refused now, and not at the first login.
    discover(cx, &api)?;
    Config::change(cx, |config| {
        config.environments.insert(name.into(), api.clone());
        Ok(())
    })?;
    done(cx, name, &api, "added")
}

pub fn remove(cx: &Context, name: &str) -> Result<()> {
    let api = Config::change(cx, |config| {
        let api = config.api(name)?;
        let used: Vec<&String> = config
            .profiles
            .iter()
            .filter(|(_, profile)| profile.environment == name)
            .map(|(name, _)| name)
            .collect();
        if name == PRODUCTION.0 {
            return Err(Failure::new(Reason::Conflict, "Production is built in and can't be removed."));
        }
        if let Some(first) = used.first() {
            return Err(Failure::new(
                Reason::Conflict,
                format!("Environment {name} has profiles signed in to it."),
            )
            .data("profiles", json!(used))
            .next(Next::new("Log out of one", ["logout", "--profile", first.as_str()])));
        }
        config.environments.remove(name);
        Ok(api)
    })?;
    done(cx, name, &api, "removed")
}

fn done(cx: &Context, name: &str, api: &str, outcome: &str) -> Result<()> {
    if cx.json() {
        return cx.print_json(&json!({ "environment": { "name": name, "api": api }, "outcome": outcome }));
    }
    cx.done(&output::title(outcome), name);
    cx.row("API", api);
    if outcome == "added" {
        cx.guide(&Next::new("Log in to it", ["login", "--environment", name]));
    }
    match cx.captured() {
        true => cx.print(format!("{name}\n").as_bytes()),
        false => Ok(()),
    }
}
