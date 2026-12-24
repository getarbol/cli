//! Which credential a command uses, in which organization and environment.
//!
//! One given to the command comes first: an API key from a pipe or a variable, or an application from its two
//! variables. Otherwise it is a profile: the one named, the one that fits the organization or environment named, or
//! the current one. A credential is only ever sent to the API it belongs to.

use jiff::tz::TimeZone;
use serde_json::{Value, json};

use super::{
    login,
    store::{Config, Identity, Organization, PRODUCTION, Profile, Vault},
    workos::{self, Wanted},
};
use crate::{
    api::{call::unauthorized, files},
    failure::{Failure, Next, Reason, Result},
    terminal::{
        context::Context,
        output::{clean, title, when},
    },
};

pub struct Account {
    pub name: String,
    pub profile: Profile,
    /// What chose it: `option`, an environment variable, `current` or `only`.
    pub source: &'static str,
}

pub enum Credential {
    /// Sent as it is.
    ApiKey(String),
    /// An application, whose secret is exchanged for a token.
    Machine {
        id: String,
        secret: String,
    },
    Profile(Box<Account>),
}

/// A credential and where it is sent.
pub struct Caller {
    pub credential: Credential,
    pub environment: String,
    pub api: String,
}

/// The credential given to a command: an API key piped in or in ARBOL_API_KEY, or an application in ARBOL_CLIENT_ID
/// and ARBOL_CLIENT_SECRET. No secret is an argument, which every process list and shell history keeps.
pub fn given(cx: &Context, key_from_pipe: bool) -> Result<Option<Credential>> {
    let [key, id, secret] = ["ARBOL_API_KEY", "ARBOL_CLIENT_ID", "ARBOL_CLIENT_SECRET"]
        .map(|name| cx.variable(name).map(String::from));
    match (key_from_pipe, key, id, secret) {
        (_, _, Some(_), None) | (_, _, None, Some(_)) => Err(Failure::new(
            Reason::InvalidEnvironment,
            "ARBOL_CLIENT_ID and ARBOL_CLIENT_SECRET go together, and one is missing.",
        )),
        (true, None, None, None) => piped(cx).map(|key| Some(Credential::ApiKey(key))),
        (false, Some(key), None, None) => plain(key).map(|key| Some(Credential::ApiKey(key))),
        (false, None, Some(id), Some(secret)) => {
            plain(secret).map(|secret| Some(Credential::Machine { id, secret }))
        }
        (false, None, None, None) => Ok(None),
        _ => Err(Failure::usage(
            "Give one credential: an API key in ARBOL_API_KEY or from a pipe, or an application in ARBOL_CLIENT_ID.",
        )),
    }
}

/// A secret another command pipes in.
pub fn piped(cx: &Context) -> Result<String> {
    let bytes = files::unmarked(files::read(cx, "-")?);
    plain(String::from_utf8_lossy(&bytes).trim_end_matches(['\r', '\n']).into())
}

fn plain(secret: String) -> Result<String> {
    match (1..=16_384).contains(&secret.len()) && secret.chars().all(|c| c.is_ascii_graphic()) {
        true => Ok(secret),
        false => Err(Failure::usage("What was given is not a credential.")),
    }
}

impl Caller {
    pub fn account(&self) -> Option<&Account> {
        match &self.credential {
            Credential::Profile(account) => Some(account),
            _ => None,
        }
    }

    /// Its kind, for a program: `person`, `machine` or `api_key`.
    pub fn kind(&self) -> &'static str {
        match &self.credential {
            Credential::ApiKey(_) => Identity::ApiKey.kind(),
            Credential::Machine { .. } => "machine",
            Credential::Profile(account) => account.profile.identity.kind(),
        }
    }

    pub fn is_person(&self) -> bool {
        self.kind() == "person"
    }

    /// The organization, for a person: its name, or what is known of it.
    pub fn organization(&self) -> &str {
        self.account().map_or("the credential's organization", |account| account.profile.organization.label())
    }

    /// Its organization's time zone, when the profile knows it.
    pub fn zone(&self) -> Option<TimeZone> {
        zone(&self.account()?.profile.organization)
    }

    /// Whether nobody has asked the API about its organization.
    pub fn is_new(&self) -> bool {
        self.account().is_some_and(|account| !account.profile.known)
    }

    /// Where it acts, as rows. Production goes without saying.
    pub fn place(&self, cx: &Context) {
        if let Some(account) = self.account() {
            cx.row("Organization", account.profile.organization.label());
        }
        if self.environment != PRODUCTION.0 {
            cx.row("Environment", &title(&self.environment));
        }
    }

    /// Its organization's time zone, asked of the API when nobody has. None is one that it may not read or has not set.
    pub fn ask_zone(&self, cx: &Context, config: &Config) -> Result<Option<TimeZone>> {
        if self.account().is_some() && !self.is_new() {
            return Ok(self.zone());
        }
        let token = self.token(cx, config, false)?;
        let organization = match self.account() {
            Some(account) => login::learn(cx, &account.name, &account.profile, &token),
            None => login::described(cx, &self.api, &token, &Organization::unnamed("")),
        };
        match organization {
            Err(failure) if failure.reason == Reason::InvalidCredential => Err(unauthorized(self)),
            organization => Ok(zone(&organization?)),
        }
    }

    /// Say where a command acts when nobody typed it, and which times it took a day or a distance for: whoever
    /// reads the answer sees which clinic and which days it is of. A script with one clinic hears nothing,
    /// unless a variable aimed its change.
    pub fn introduce(&self, cx: &Context, config: &Config, changes: bool) {
        let source = self.account().map_or("option", |account| account.source);
        let aimed = source.starts_with("ARBOL_");
        let several = config.places(config.profiles.keys()) > 1;
        let placed = source != "option" && (cx.attended() || several || changes && aimed);
        if placed {
            self.place(cx);
        }
        if placed && aimed {
            cx.row("Source", source);
        }
        let times = if cx.attended() { cx.times.borrow().clone() } else { vec![] };
        times.iter().for_each(|(option, time)| cx.row(&title(option), &when(cx, time)));
        if placed || !times.is_empty() {
            cx.tell("");
        }
    }

    pub fn token(&self, cx: &Context, config: &Config, check: bool) -> Result<String> {
        match &self.credential {
            Credential::ApiKey(key) => Ok(key.clone()),
            Credential::Machine { id, secret } => {
                let endpoint = workos::token_endpoint(cx, &self.api)?;
                Ok(workos::machine_token(cx, &endpoint, id, secret)?.0.token)
            }
            Credential::Profile(account) => {
                let vault = Vault::new(cx, config.insecure_storage);
                login::token(cx, &vault, &account.name, &account.profile, check)
            }
        }
    }

    /// The token of a request that is about to be sent. A person whose login ended logs in again right there, and
    /// the command goes on: nothing was sent yet.
    pub fn enter(&self, cx: &Context, config: &Config) -> Result<String> {
        let account = self.account().filter(|_| self.is_person() && cx.interactive());
        match (self.token(cx, config, false), account) {
            (Err(failure), Some(account)) if failure.reason == Reason::LoginRequired => {
                cx.warn("login_required", &failure.message);
                let Account { name, profile, .. } = account;
                let kept = again(cx, name, profile)?;
                cx.tell("");
                let vault = Vault::new(cx, Config::read(cx)?.insecure_storage);
                login::token(cx, &vault, &kept.name, &kept.profile, false)
            }
            (token, _) => token,
        }
    }

    /// Where it acts, as JSON.
    pub fn json(&self) -> Value {
        json!({
            "environment": self.environment,
            "profile": self.account().map(|account| &account.name),
            "organization": self.account().map(|account| &account.profile.organization),
            "credential": self.kind(),
        })
    }
}

fn zone(organization: &Organization) -> Option<TimeZone> {
    TimeZone::get(organization.time_zone.as_ref()?).ok()
}

/// Have the person of a profile sign in again, to the same organization.
pub fn again(cx: &Context, name: &str, profile: &Profile) -> Result<login::Kept> {
    let place = login::Place {
        environment: profile.environment.clone(),
        api: profile.api.clone(),
        named: Some(name.into()),
        insecure: false,
    };
    let user = match &profile.identity {
        Identity::Person { user, .. } => Some(user.id.as_str()),
        _ => None,
    };
    login::person(cx, place, &Wanted { no_open: false, organization: Some(&profile.organization.id), user })
}

/// What a profile is, as JSON.
pub fn describe(name: &str, profile: &Profile, current: bool) -> Value {
    let mut said = json!({
        "name": name,
        "current": current,
        "environment": profile.environment,
        "organization": profile.organization,
        "credential": profile.identity.kind(),
        "status": if profile.expired { "expired" } else { "active" },
    });
    match &profile.identity {
        Identity::Person { user, .. } => said["user"] = json!(user),
        Identity::Machine { client_id, .. } => said["clientId"] = json!(client_id),
        Identity::ApiKey => {}
    }
    said
}

pub fn login_required() -> Box<Failure> {
    Failure::new(Reason::LoginRequired, "You're not logged in.")
        .needs_person()
        .next(Next::new("Log in", ["login"]))
}

/// The environment named, or none.
pub fn named_environment(cx: &Context) -> Option<(String, &'static str)> {
    cx.setting(&cx.options.borrow().environment, "ARBOL_ENVIRONMENT")
}

/// Who a command acts as: whoever was `given` to it, or a profile.
pub fn caller(cx: &Context, config: &Config, given: Option<Credential>) -> Result<Caller> {
    let Some(credential) = given else {
        let account = account(cx, config)?;
        let (environment, api) = (account.profile.environment.clone(), account.profile.api.clone());
        return Ok(Caller { credential: Credential::Profile(Box::new(account)), environment, api });
    };
    let options = cx.options.borrow();
    let named = [&options.profile, &options.organization].iter().any(|option| option.is_some())
        || ["ARBOL_PROFILE", "ARBOL_ORGANIZATION"].iter().any(|name| cx.variable(name).is_some());
    if named {
        return Err(Failure::usage(
            "An API key or an application already has its organization. Remove the profile and the organization, or that credential.",
        ));
    }
    let environment = named_environment(cx).map_or(PRODUCTION.0.to_string(), |(name, _)| name);
    let api = config.api(&environment)?;
    Ok(Caller { credential, environment, api })
}

/// The profile a command uses. One that is not known may be of an organization somebody joined since: WorkOS says.
pub fn account(cx: &Context, config: &Config) -> Result<Account> {
    let named = cx.options.borrow().organization.is_some() || cx.variable("ARBOL_ORGANIZATION").is_some();
    match choose(cx, config) {
        Err(failure) if named && failure.reason == Reason::OrganizationNotFound => {
            let refreshed = login::refresh(cx, config.clone())?;
            if refreshed == *config { Err(failure) } else { choose(cx, &refreshed) }
        }
        account => account,
    }
}

/// With nothing named, a person's command uses the current one. An agent nobody can ask never does: when
/// profiles reach several organizations it must name one, because a wrong guess reads or changes the data of
/// another clinic.
fn choose(cx: &Context, config: &Config) -> Result<Account> {
    let options = cx.options.borrow().clone();
    let profile = cx.setting(&options.profile, "ARBOL_PROFILE");
    let organization = cx.setting(&options.organization, "ARBOL_ORGANIZATION");
    let environment = named_environment(cx);
    if let Some((name, _)) = &environment {
        config.api(name)?;
    }
    let account = |name: &str, source| -> Result<Account> {
        Ok(Account { name: name.into(), profile: config.profile(name)?.clone(), source })
    };
    let fits = |profile: &Profile| {
        let environment = environment.as_ref().is_none_or(|(name, _)| *name == profile.environment);
        let organization = organization.as_ref().is_none_or(|(wanted, _)| profile.organization.is(wanted));
        environment && organization
    };
    if let Some((name, source)) = &profile {
        let account = account(name, source)?;
        return match fits(&account.profile) {
            true => Ok(account),
            false => {
                let other = organization.iter().chain(&environment).map(|(wanted, source)| match *source {
                    "option" => wanted.clone(),
                    variable => format!("{wanted} ({variable})"),
                });
                Err(Failure::usage(format!(
                    "Profile {name} is in {} ({}), not in {}.",
                    account.profile.organization.label(),
                    account.profile.environment,
                    other.collect::<Vec<_>>().join(" and "),
                )))
            }
        };
    }
    let found: Vec<&String> =
        config.profiles.iter().filter(|(_, profile)| fits(profile)).map(|(name, _)| name).collect();
    let source = organization.as_ref().or(environment.as_ref()).map(|(_, source)| *source);
    let current = config.current.as_ref().filter(|name| found.contains(name));
    let several = config.places(found.iter().copied()) > 1;
    match (found.as_slice(), current) {
        ([], _) if config.profiles.is_empty() => Err(login_required()),
        ([], _) => Err(unreached(cx, config, organization, environment.map(|(name, _)| name))),
        ([only], _) => account(only, source.unwrap_or("only")),
        (found, _) if several && organization.is_none() && cx.unattended_agent() => {
            Err(unnamed(cx, config, found))
        }
        // What was named is in several places, and only the current one could tell them apart.
        (found, _) if several && organization.is_some() && cx.unattended_agent() => {
            Err(ambiguous(cx, config, found))
        }
        (_, Some(current)) => account(current, source.unwrap_or("current")),
        (found, None) => Err(ambiguous(cx, config, found)),
    }
}

/// Nothing here reaches the organization, or the environment, that was named.
fn unreached(
    cx: &Context,
    config: &Config,
    organization: Option<(String, &'static str)>,
    environment: Option<String>,
) -> Box<Failure> {
    let names: Vec<&String> = config.profiles.keys().collect();
    let wanted = organization.as_ref().map(|(wanted, _)| wanted.as_str());
    let login = || {
        let environment = environment.iter().flat_map(|name| ["--environment", name.as_str()]);
        let organization = wanted.into_iter().flat_map(|name| ["--organization", name]);
        Next::new("Log in to it", ["login"].into_iter().chain(environment).chain(organization))
    };
    let known = |wanted: &str| config.profiles.values().any(|profile| profile.organization.is(wanted));
    let Some((wanted, source)) = organization.as_ref().filter(|(wanted, _)| !known(wanted)) else {
        let place = [wanted, environment.as_deref()].into_iter().flatten().collect::<Vec<_>>().join(" in ");
        let message = format!("You're not logged in to {}. You are in:", clean(&place));
        return rows(Failure::new(Reason::LoginRequired, message), config, &names)
            .needs_person()
            .data("profiles", listed(config, &names))
            .next(login());
    };
    let message = format!("You have no organization called {}.", clean(wanted));
    let failure = |more: &str| Failure::new(Reason::OrganizationNotFound, format!("{message}{more}"));
    let Some(close) = config.close_to(wanted) else {
        return rows(failure(" You have:"), config, &names)
            .needs_person()
            .data("profiles", listed(config, &names))
            .next(login());
    };
    // The same command, with the name somebody meant.
    let mut words: Vec<&str> = Vec::new();
    let mut typed = cx.arguments.iter().map(String::as_str);
    while let Some(word) = typed.next() {
        match word {
            "--organization" => {
                typed.next();
                words.extend([word, close]);
            }
            word if word.starts_with("--organization=") => words.extend(["--organization", close]),
            word => words.push(word),
        }
    }
    words.extend(["--organization", close].into_iter().filter(|_| *source != "option"));
    failure(&format!(" Did you mean {close}?"))
        .needs_action()
        .data("suggestion", json!(close))
        .data("profiles", listed(config, &names))
        .next(Next::new("Use that one", words).when("Only if it is the one the person asked for"))
}

fn listed(config: &Config, names: &[&String]) -> Value {
    let current = |name: &String| config.current.as_ref() == Some(name);
    names.iter().map(|name| describe(name, &config.profiles[*name], current(name))).collect()
}

/// The command as it was typed, with another option.
fn repeat(cx: &Context, label: &str, option: [&str; 2], when: &str) -> Next {
    Next::new(label, cx.arguments.iter().map(String::as_str).chain(option)).when(when)
}

fn rows(failure: Box<Failure>, config: &Config, names: &[&String]) -> Box<Failure> {
    const MOST: usize = 12;
    let failure = names.iter().take(MOST).fold(failure, |failure, name| {
        let profile = &config.profiles[*name];
        failure.row(*name, format!("{} ({})", profile.organization.label(), profile.environment))
    });
    match names.len().saturating_sub(MOST) {
        0 => failure,
        more => failure.row("", format!("and {more} more, in arbol profiles")),
    }
}

fn unnamed(cx: &Context, config: &Config, found: &[&String]) -> Box<Failure> {
    let failure = Failure::new(
        Reason::MissingOrganization,
        format!(
            "An agent must name the organization it acts in. There are {}.",
            config.places(found.iter().copied())
        ),
    );
    // The current one is a person's choice for themselves: it is not offered as an answer.
    let options: Vec<Value> =
        found.iter().map(|name| describe(name, &config.profiles[*name], false)).collect();
    let options = options.into_iter().map(|mut profile| {
        profile.as_object_mut().map(|fields| fields.shift_remove("current"));
        profile
    });
    rows(failure, config, found).needs_person().data("profiles", options.collect()).next(repeat(
        cx,
        "Name the one the person asked for",
        ["--organization", "<ORGANIZATION>"],
        "Replace <ORGANIZATION> with the name, in data.profiles, of the organization the person asked for; ask them when it is not clear",
    ))
}

fn ambiguous(cx: &Context, config: &Config, found: &[&String]) -> Box<Failure> {
    let failure =
        Failure::new(Reason::AmbiguousProfile, format!("{} profiles fit. Name the one to use.", found.len()));
    let failure = rows(failure, config, found).needs_action().data("profiles", listed(config, found));
    let named =
        repeat(cx, "Name one", ["--profile", "<PROFILE>"], "Replace <PROFILE> with a name in data.profiles");
    failure.next(named)
}
