//! Logging in, whoever it is: a person in a browser, an application with its secret or an API key. What comes out is
//! the same: a sealed credential, and a profile for each organization it reaches.

use std::collections::BTreeSet;

use jiff::tz::TimeZone;
use serde_json::Value;

use super::{
    store::{Config, Identity, Organization, PRODUCTION, Profile, Secret, Vault, lost, random_name},
    workos::{self, Client, Wanted, end_session, is_organization},
};
use crate::{
    api::call::{peek, unreachable},
    failure::{Failure, Next, Reason, Result},
    terminal::{
        context::Context,
        output::{title, unaccented},
    },
};

/// Where somebody logs in, and what their profile is to be called.
pub struct Place {
    pub environment: String,
    pub api: String,
    pub named: Option<String>,
    /// Keep the key of the credentials in a file.
    pub insecure: bool,
}

/// Who logged in, and what it reaches.
struct Login {
    identity: Identity,
    secret: Secret,
    /// The organization it opened in, and whether the API was asked about it.
    organization: Organization,
    known: bool,
    /// All of a person's, when WorkOS says them.
    organizations: Option<Vec<Organization>>,
}

/// What a login left.
pub struct Kept {
    pub name: String,
    pub profile: Profile,
    pub current: bool,
    /// The profiles of the same login, this one included.
    pub reached: usize,
}

// ------------------------------------------------------------------------------------------------------- who

/// Have a person approve a session in their browser.
pub fn person(cx: &Context, mut place: Place, wanted: &Wanted) -> Result<Kept> {
    let client = workos::discover(cx, &place.api)?;
    let vault = vault(cx, &mut place)?;
    // The system's store is asked first, so that nobody approves a sign-in that cannot be kept.
    vault.check()?;
    if place.environment != PRODUCTION.0 {
        // Whoever approves it sees where the session will be sent.
        cx.row("Environment", &format!("{} ({})", title(&place.environment), place.api));
    }
    let signed = workos::sign_in(cx, &client, wanted)?;
    let session = signed.secret.session_id.clone();
    let token = signed.secret.fresh(&signed.organization.id).unwrap_or_default();
    let described = described(cx, &place.api, token, &signed.organization);
    let login = Login {
        identity: Identity::Person {
            user: signed.user,
            issuer: client.issuer.clone(),
            client_id: client.id.clone(),
        },
        secret: signed.secret,
        known: described.is_ok(),
        organization: described.unwrap_or(signed.organization),
        organizations: signed.organizations,
    };
    keep(cx, &vault, place, login).inspect_err(|_| {
        end_session(cx, &client, session.as_deref().unwrap_or_default());
    })
}

/// Log an application in with its secret: machine to machine.
pub fn machine(cx: &Context, mut place: Place, client_id: String, secret: String) -> Result<Kept> {
    let vault = vault(cx, &mut place)?;
    let token_endpoint = workos::token_endpoint(cx, &place.api)?;
    let (access, id) = workos::machine_token(cx, &token_endpoint, &client_id, &secret)?;
    let organization = Organization::unnamed(&id);
    let described = described(cx, &place.api, &access.token, &organization);
    let login = Login {
        identity: Identity::Machine { client_id, token_endpoint },
        secret: Secret { secret, access: [(id, access)].into(), ..Secret::default() },
        known: described.is_ok(),
        organization: described.unwrap_or(organization),
        organizations: None,
    };
    keep(cx, &vault, place, login)
}

/// Log in with an API key, whose organization only the API knows.
pub fn api_key(cx: &Context, mut place: Place, key: String) -> Result<Kept> {
    let vault = vault(cx, &mut place)?;
    let session = session(cx, &place.api, &key)?;
    let id = session["organizationId"].as_str().filter(|id| is_organization(id));
    let id =
        id.ok_or_else(|| Failure::new(Reason::LoginFailed, "The API named no organization for the key."))?;
    let organization = Organization::unnamed(id);
    let described = described(cx, &place.api, &key, &organization);
    let login = Login {
        identity: Identity::ApiKey,
        secret: Secret { secret: key, ..Secret::default() },
        known: described.is_ok(),
        organization: described.unwrap_or(organization),
        organizations: None,
    };
    keep(cx, &vault, place, login)
}

/// Where a login will be sealed. Where its key is stays as it is now, although a logout changes the configuration
/// while the person is in the browser.
fn vault(cx: &Context, place: &mut Place) -> Result<Vault> {
    let already = Config::read(cx)?.insecure_storage;
    place.insecure |= already;
    let vault = Vault::new(cx, place.insecure);
    // A file left by logins that ended would take the place of the key that opens the ones there are.
    if place.insecure && !already && vault.any() {
        return Err(lost(
            "The key of the saved logins is in the system's credential store, and not in a file.",
        ));
    }
    Ok(vault)
}

/// An organization with what the API says it is called and which hours it keeps. Whoever may not read it still works
/// there, and it stays as it was. It fails when the API could not be asked, and then it is worth asking again.
pub fn described(cx: &Context, api: &str, token: &str, organization: &Organization) -> Result<Organization> {
    match peek(cx, api, "saman organization get", token).map_err(|lost| unreachable(api, lost))? {
        (200, answer) => {
            let said = |key: &str| answer[key].as_str().and_then(workos::name);
            let time_zone = said("timeZone").filter(|zone| TimeZone::get(zone).is_ok());
            let name = organization.name.clone().or_else(|| said("name"));
            Ok(Organization { id: organization.id.clone(), name, time_zone })
        }
        (status @ (401 | 408 | 429 | 500..), _) => Err(failed(status)),
        _ => Ok(organization.clone()),
    }
}

/// What the API knows of a credential: its organization and its permissions.
pub fn session(cx: &Context, api: &str, token: &str) -> Result<Value> {
    match peek(cx, api, "saman session get", token) {
        Ok((200, session)) => Ok(session),
        Ok((status, _)) => Err(failed(status)),
        Err(lost) => Err(unreachable(api, lost)),
    }
}

/// What it means that the API does not say whose a credential is.
fn failed(status: u16) -> Box<Failure> {
    match status {
        401 | 403 => Failure::new(Reason::InvalidCredential, "The API refused the credential.")
            .needs_person()
            .row("Fix", "Check that it is right, not revoked, and of this environment."),
        429 => Failure::new(Reason::RateLimited, "Too many requests to the Arbol API. Try again later.")
            .retryable(true),
        _ => Failure::new(Reason::ApiError, format!("The API answered {status}."))
            .retryable(status >= 500 || status == 408),
    }
}

// ---------------------------------------------------------------------------------------------------- profiles

/// A free name for a profile: its organization's.
fn suggested(config: &Config, organization: &Organization, identity: &Identity) -> String {
    let text = organization.name.as_deref().unwrap_or("default").to_lowercase();
    let text: String = text.chars().map(unaccented).collect();
    let words: Vec<&str> =
        text.split(|c: char| !c.is_ascii_alphanumeric()).filter(|word| !word.is_empty()).collect();
    let mut base = words.join("-");
    base.truncate(32);
    let base = Some(base.trim_end_matches('-')).filter(|base| !base.is_empty()).unwrap_or("default");
    let kind = match identity {
        Identity::Person { .. } => "",
        Identity::Machine { .. } => "-app",
        Identity::ApiKey => "-key",
    };
    let names = (1..).map(|number| match number {
        1 => format!("{base}{kind}"),
        number => format!("{base}{kind}-{number}"),
    });
    names.into_iter().find(|name| !config.profiles.contains_key(name)).expect("an endless list")
}

pub fn taken(name: &str, profile: &Profile) -> Box<Failure> {
    let place =
        format!("{} in {} ({})", profile.identity.label(), profile.organization.label(), profile.environment);
    Failure::new(Reason::Conflict, format!("Profile {name} is already {place}. Nothing was saved."))
        .needs_action()
        .next(Next::new("Log in to a new profile", ["login"]))
}

/// Keep a login: sealed, with a profile for each organization it reaches, over the ones of the login it renews. A
/// person who logs in uses it from then on; an agent's login leaves the current profile as it was.
fn keep(cx: &Context, vault: &Vault, place: Place, login: Login) -> Result<Kept> {
    // Under a name of its own, so that a command that is renewing the old one never writes over it.
    let credential = random_name();
    vault.write(&credential, &login.secret)?;
    let profile = Profile {
        environment: place.environment,
        api: place.api,
        identity: login.identity,
        organization: login.organization,
        credential: credential.clone(),
        expired: false,
        known: login.known,
    };
    let is_here =
        |other: &Profile| other.same_login(&profile) && other.organization.id == profile.organization.id;
    let kept = Config::change(cx, |config| {
        let here = config.profiles.iter().find(|(_, other)| is_here(other));
        let here = here.map(|(name, other)| (name.clone(), other.clone()));
        let name = match place.named {
            Some(name) => match config.profiles.get(&name) {
                Some(other) if !is_here(other) => return Err(taken(&name, other)),
                _ => name,
            },
            None => here
                .as_ref()
                .map(|(name, _)| name.clone())
                .unwrap_or_else(|| suggested(config, &profile.organization, &profile.identity)),
        };
        let replaced: BTreeSet<String> = config
            .profiles
            .values()
            .filter(|other| other.same_login(&profile))
            .map(|other| other.credential.clone())
            .collect();
        // One login has one profile in each organization: another name renames it. What was known of it stays.
        let mut own = profile.clone();
        if let Some((before, other)) = here {
            config.profiles.remove(&before);
            own.organization.name = own.organization.name.or(other.organization.name);
            own.organization.time_zone = own.organization.time_zone.or(other.organization.time_zone);
            own.known |= other.known;
        }
        config.profiles.insert(name.clone(), own.clone());
        reach(config, &own, login.organizations.as_deref());
        config.insecure_storage |= place.insecure;
        let stands = config.current.as_ref().is_some_and(|current| config.profiles.contains_key(current));
        if !stands || !cx.unattended_agent() {
            config.current = Some(name.clone());
        }
        let current = config.current.as_ref() == Some(&name);
        let reached = config.profiles.values().filter(|other| other.credential == own.credential).count();
        Ok((Kept { name, profile: own, current, reached }, replaced))
    });
    let (kept, replaced) = kept.inspect_err(|_| drop(vault.delete(&credential)))?;
    for old in replaced {
        end(cx, vault, &kept.profile, &old)?;
    }
    if place.insecure {
        cx.warn(
            "insecure_storage",
            "The key of your logins is in a file, and not in the system's credential store.",
        );
    }
    Ok(kept)
}

/// Give a login a profile for each organization it reaches, and take away those of the ones it left. When nobody
/// says which they are, or leaves out the one it is in, it keeps the ones it had.
fn reach(config: &mut Config, login: &Profile, organizations: Option<&[Organization]>) {
    let is_own = |profile: &Profile| profile.same_login(login);
    let whole = organizations.filter(|all| all.iter().any(|it| it.id == login.organization.id));
    let Some(organizations) = whole else {
        for profile in config.profiles.values_mut().filter(|profile| is_own(profile)) {
            (profile.credential, profile.expired) = (login.credential.clone(), false);
        }
        return;
    };
    config.profiles.retain(|_, profile| {
        !is_own(profile) || organizations.iter().any(|it| it.id == profile.organization.id)
    });
    for organization in organizations {
        let mut own = config.profiles.values_mut().filter(|profile| is_own(profile));
        match own.find(|profile| profile.organization.id == organization.id) {
            Some(profile) => {
                (profile.credential, profile.expired) = (login.credential.clone(), false);
                profile.identity = login.identity.clone();
                profile.organization.name = organization.name.clone().or(profile.organization.name.take());
            }
            None => {
                let name = suggested(config, organization, &login.identity);
                let organization = organization.clone();
                config.profiles.insert(name, Profile { organization, known: false, ..login.clone() });
            }
        }
    }
    config.current = config.current.take().filter(|current| config.profiles.contains_key(current));
}

/// Bring the profiles of everybody signed in up to date with the organizations WorkOS says they belong to.
pub fn refresh(cx: &Context, config: Config) -> Result<Config> {
    let vault = Vault::new(cx, config.insecure_storage);
    let mut asked = BTreeSet::new();
    for (name, profile) in config.profiles.iter().filter(|(_, profile)| !profile.expired) {
        let Some((client, _)) = Client::of(profile).filter(|_| !asked.contains(&profile.credential)) else {
            continue;
        };
        let token = workos::access_token(cx, &vault, name, profile, false);
        // One organization may ask for more, and another of the same login answers. A login that ended does not.
        let goes_on = Config::read(cx)?.profiles.get(name).is_some_and(|now| !now.expired);
        let token = match token {
            Err(failure) if failure.reason == Reason::LoginRequired && goes_on => continue,
            token => token,
        };
        asked.insert(&profile.credential);
        let Ok(token) = token else { continue };
        if let Some(organizations) = workos::organizations(cx, &client, &token) {
            Config::change(cx, |config| {
                // Another command may have renewed the login meanwhile, and that one knows better.
                let now = config.profiles.get(name).filter(|now| now.credential == profile.credential);
                if let Some(now) = now.cloned() {
                    reach(config, &now, Some(&organizations));
                }
                Ok(())
            })?;
        }
    }
    Config::read(cx)
}

/// Ask what an organization is called and which hours it keeps the first time a profile is used, and remember it.
pub fn learn(cx: &Context, name: &str, profile: &Profile, token: &str) -> Result<Organization> {
    let organization = described(cx, &profile.api, token, &profile.organization)?;
    Config::change(cx, |config| {
        if let Some(profile) = config.profiles.get_mut(name) {
            (profile.organization, profile.known) = (organization.clone(), true);
        }
        Ok(())
    })?;
    Ok(organization)
}

// ------------------------------------------------------------------------------------------------------ tokens

/// What a profile's requests carry. A key is sent as it is; a session and an application give a token for a while.
/// `check` asks whether they still do.
pub fn token(cx: &Context, vault: &Vault, name: &str, profile: &Profile, check: bool) -> Result<String> {
    let missing = || {
        Failure::new(Reason::LoginRequired, "This machine has no credential for this profile.")
            .needs_person()
            .row("Profile", name)
    };
    // A token that is still good is read without the lock, which cannot be taken where nothing can be written.
    if !check
        && !profile.expired
        && let Some(kept) = vault.read(&profile.credential)?
        && let Some(token) = kept.fresh(&profile.organization.id)
    {
        return Ok(token.into());
    }
    match &profile.identity {
        Identity::Person { .. } => workos::access_token(cx, vault, name, profile, check),
        Identity::ApiKey => Ok(vault.read(&profile.credential)?.ok_or_else(missing)?.secret),
        Identity::Machine { client_id, token_endpoint } => vault.locked(&profile.credential, || {
            let mut kept = vault.read(&profile.credential)?.ok_or_else(missing)?;
            let organization = &profile.organization.id;
            if let Some(token) = kept.fresh(organization).filter(|_| !check) {
                return Ok(token.into());
            }
            let (access, now_of) = workos::machine_token(cx, token_endpoint, client_id, &kept.secret)?;
            if now_of != *organization {
                let message = format!("The application is not of {} any more.", profile.organization.label());
                return Err(Failure::new(Reason::InvalidCredential, message).needs_person());
            }
            let token = access.token.clone();
            kept.access = [(now_of, access)].into();
            vault.write(&profile.credential, &kept)?;
            Ok(token)
        }),
    }
}

// -------------------------------------------------------------------------------------------------------- end

/// End a credential: a session at WorkOS, which stops it everywhere, and what this machine keeps of it. Whether
/// nothing is left of it, as far as anybody can tell. A key and an application go on for whoever else has them.
pub fn end(cx: &Context, vault: &Vault, profile: &Profile, credential: &str) -> Result<bool> {
    let ended = match Client::of(profile) {
        None => true,
        Some((client, _)) => {
            let session = vault.read(credential).ok().flatten().and_then(|session| session.session_id);
            profile.expired || session.is_some_and(|session| end_session(cx, &client, &session))
        }
    };
    vault.delete(credential)?;
    Ok(ended)
}
