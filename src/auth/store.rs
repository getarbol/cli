//! What a login leaves on this machine: the configuration, and one sealed credential per login.
//!
//! - `config.json`: the profiles, the current one and the environments. Names and identifiers, never secrets.
//! - `credentials/<id>.json`: a person's session, an application's secret or an API key, sealed with AES-256-GCM
//!   under a key the system keeps. A person's profiles share one.
//!
//! Everything is closed to everyone but its owner, replaced whole, and changed by one `arbol` at a time.

use std::{
    cell::OnceCell,
    collections::{BTreeMap, BTreeSet},
    fs::{self, File, OpenOptions},
    io::{ErrorKind, Write},
    path::{Path, PathBuf},
    rc::Rc,
    thread::sleep,
    time::{Duration, Instant},
};

use aes_gcm::{Aes256Gcm, KeyInit, aead::Aead, aead::Payload};
use base64::{Engine, engine::general_purpose::STANDARD as BASE64};
use serde::{Deserialize, Serialize};

use super::keys::{KeyStore, PlainFile};
use crate::{
    failure::{Explain, Failure, Reason, Result},
    terminal::{context::Context, output::unaccented},
};

/// Where Arbol answers, unless another environment is added and named.
pub const PRODUCTION: (&str, &str) = ("production", "https://uva.getarbol.com");

/// Where an administrator of an organization connects it to an insurer or another system, in production.
pub const NIDO: &str = "https://nido.getarbol.com/integrations";

/// One organization of one environment, and the credential that reaches it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub environment: String,
    /// The API it logged in to, and the only one its credential is ever sent to.
    pub api: String,
    pub identity: Identity,
    pub organization: Organization,
    /// The name of its sealed credential.
    pub credential: String,
    /// It is refused by now: only a new login can use the profile.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub expired: bool,
    /// The API was asked about the organization, whatever it said.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub known: bool,
}

/// Who a profile acts as.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", rename_all_fields = "camelCase")]
pub enum Identity {
    /// A person signed in through WorkOS, who may belong to many organizations.
    Person {
        user: User,
        /// Who signs the tokens, and the application the person signed in with.
        issuer: String,
        client_id: String,
    },
    /// An application of an organization, by OAuth 2.0 client credentials: machine to machine.
    Machine {
        client_id: String,
        /// Where its secret is exchanged for a token.
        token_endpoint: String,
    },
    ApiKey,
}

impl Identity {
    /// Its kind, for a program.
    pub fn kind(&self) -> &'static str {
        match self {
            Self::Person { .. } => "person",
            Self::Machine { .. } => "machine",
            Self::ApiKey => "api_key",
        }
    }

    pub fn label(&self) -> String {
        match self {
            Self::Person { user, .. } => user.label().into(),
            Self::Machine { client_id, .. } => client_id.clone(),
            Self::ApiKey => "API key".into(),
        }
    }

    /// Who it is, for a person, under what that is called.
    pub fn row(&self) -> (&'static str, String) {
        match self {
            Self::Person { user, .. } => {
                let name = user.name.as_ref().map(|name| format!("{name} "));
                ("User", format!("{}<{}>", name.unwrap_or_default(), user.label()))
            }
            Self::Machine { client_id, .. } => ("Application", client_id.clone()),
            Self::ApiKey => ("Credential", "API key".into()),
        }
    }

    /// Whether both are the same one, whatever was renewed since.
    fn is(&self, other: &Self) -> bool {
        match (self, other) {
            (Self::Person { user: a, .. }, Self::Person { user: b, .. }) => a.id == b.id,
            (Self::Machine { client_id: a, .. }, Self::Machine { client_id: b, .. }) => a == b,
            (a, b) => a == b,
        }
    }
}

impl Profile {
    /// Whether both came from the same login: a person has one in each environment, whatever organizations it
    /// reaches, and a key or an application belongs to one organization.
    pub fn same_login(&self, other: &Self) -> bool {
        let person = matches!(self.identity, Identity::Person { .. });
        self.environment == other.environment
            && self.identity.is(&other.identity)
            && (person || self.organization.id == other.organization.id)
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct User {
    pub id: String,
    pub email: Option<String>,
    pub name: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Organization {
    pub id: String,
    pub name: Option<String>,
    /// Its IANA time zone, which its days and hours are in.
    #[serde(default)]
    pub time_zone: Option<String>,
}

impl User {
    pub fn label(&self) -> &str {
        self.email.as_deref().unwrap_or(&self.id)
    }
}

impl Organization {
    /// One of which only the id is known.
    pub fn unnamed(id: &str) -> Self {
        Self { id: id.into(), name: None, time_zone: None }
    }

    pub fn label(&self) -> &str {
        self.name.as_deref().unwrap_or(&self.id)
    }

    /// Its name as one word, which is easy to type and names it as well: `clinica-sur`.
    pub fn slug(&self) -> String {
        let name = self.name.as_deref().map(plain).filter(|name| !name.is_empty());
        name.map_or_else(|| self.id.clone(), |name| name.replace(' ', "-"))
    }

    /// Whether this is the one somebody named: by its id, or by its name however they wrote it. `clinica-sur`
    /// is `Clínica Sur`.
    pub fn is(&self, wanted: &str) -> bool {
        self.id == wanted || self.name.as_ref().is_some_and(|name| plain(name) == plain(wanted))
    }
}

/// A name as people compare it: its words, without accents, capitals or marks.
fn plain(name: &str) -> String {
    let letters = name.to_lowercase().chars().map(unaccented).collect::<String>();
    let words = letters.split(|c: char| !c.is_alphanumeric()).filter(|word| !word.is_empty());
    words.collect::<Vec<_>>().join(" ")
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Config {
    version: u8,
    /// The profile a person's commands use.
    pub current: Option<String>,
    /// The environments a person added, by name.
    #[serde(default)]
    pub environments: BTreeMap<String, String>,
    #[serde(default)]
    pub profiles: BTreeMap<String, Profile>,
    /// The key is in a file, because a person asked for it.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub insecure_storage: bool,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            version: 1,
            current: None,
            environments: BTreeMap::new(),
            profiles: BTreeMap::new(),
            insecure_storage: false,
        }
    }
}

impl Config {
    fn path(cx: &Context) -> PathBuf {
        cx.config.join("config.json")
    }

    /// The configuration of whoever runs this, when it can be read: what a shell completes words with.
    pub fn here() -> Option<Self> {
        let path = directory(|name| std::env::var(name).ok()).join("config.json");
        serde_json::from_str(&fs::read_to_string(path).ok()?).ok()
    }

    pub fn read(cx: &Context) -> Result<Self> {
        let path = Self::path(cx);
        let text = match fs::read_to_string(&path) {
            Err(error) if error.kind() == ErrorKind::NotFound => return Ok(Self::default()),
            text => text.explain(Reason::InvalidConfig, &format!("Couldn't read {}", path.display()))?,
        };
        let cause = match serde_json::from_str::<Self>(&text) {
            Ok(config) if config.version == 1 => return Ok(config),
            Ok(config) => format!("Its version is {}, and this CLI reads version 1.", config.version),
            // Where it is wrong, and not what is there: it holds names and emails.
            Err(error) if error.is_data() => {
                format!("A field is missing or wrong, at line {}, column {}.", error.line(), error.column())
            }
            Err(error) => format!("It is not JSON, at line {}, column {}.", error.line(), error.column()),
        };
        let message = format!("{} is not a configuration of this CLI.", path.display());
        Err(Failure::new(Reason::InvalidConfig, message)
            .because(cause)
            .row("Fix", "Delete it and sign in again."))
    }

    /// The organization somebody may have meant by a name nobody has: the only one with it in its own, or the one
    /// that looks most like it.
    pub fn close_to(&self, wanted: &str) -> Option<&str> {
        let wanted = plain(wanted);
        let names: BTreeSet<&str> = self.profiles.values().map(|it| it.organization.label()).collect();
        let holding: Vec<&&str> = names.iter().filter(|name| plain(name).contains(&wanted)).collect();
        let likeness = |name: &str| strsim::normalized_damerau_levenshtein(&wanted, &plain(name));
        match holding.as_slice() {
            _ if wanted.is_empty() => None,
            [only] => Some(only),
            [] => {
                let close = names.iter().map(|name| (likeness(name), *name)).filter(|(like, _)| *like >= 0.7);
                close.max_by(|a, b| a.0.total_cmp(&b.0)).map(|(_, name)| name)
            }
            _ => None,
        }
    }

    /// In how many places these profiles are: an organization of an environment is one, whoever acts in it.
    pub fn places<'a>(&self, names: impl Iterator<Item = &'a String>) -> usize {
        let place = |profile: &Profile| (profile.environment.clone(), profile.organization.id.clone());
        names.filter_map(|name| self.profiles.get(name)).map(place).collect::<BTreeSet<_>>().len()
    }

    /// Read, change and replace the configuration, so that two commands at once never lose each other's change.
    pub fn change<T>(cx: &Context, change: impl FnOnce(&mut Self) -> Result<T>) -> Result<T> {
        private_directory(&cx.config)?;
        locked(&cx.config.join("config.lock"), || {
            let mut config = Self::read(cx)?;
            let changed = change(&mut config)?;
            write_private(&Self::path(cx), &serde_json::to_string_pretty(&config).expect("JSON"))?;
            Ok(changed)
        })
    }

    /// Where an environment answers.
    pub fn api(&self, environment: &str) -> Result<String> {
        let (production, api) = PRODUCTION;
        let found = if environment == production {
            Some(api)
        } else {
            self.environments.get(environment).map(String::as_str)
        };
        found.map(String::from).ok_or_else(|| {
            let known: Vec<&str> =
                std::iter::once(production).chain(self.environments.keys().map(String::as_str)).collect();
            Failure::new(Reason::EnvironmentNotFound, format!("There is no environment {environment}."))
                .row("Environments", known.join(", "))
                .data("environments", serde_json::json!(known))
        })
    }

    pub fn profile(&self, name: &str) -> Result<&Profile> {
        self.profiles.get(name).ok_or_else(|| {
            let known: Vec<&String> = self.profiles.keys().collect();
            Failure::new(Reason::ProfileNotFound, format!("There is no profile {name}."))
                .data("profiles", serde_json::json!(known))
                .next(crate::failure::Next::new("See your profiles", ["profiles", "list"]))
        })
    }
}

/// Where the configuration is: ARBOL_CONFIG_DIR, or the place the system keeps such things.
pub fn directory(variable: impl Fn(&str) -> Option<String>) -> PathBuf {
    let set = |name: &str| variable(name).filter(|path| !path.is_empty()).map(PathBuf::from);
    let home = || std::env::home_dir().unwrap_or_else(|| PathBuf::from("."));
    set("ARBOL_CONFIG_DIR").unwrap_or_else(|| match cfg!(windows) {
        true => set("APPDATA").unwrap_or_else(home).join("Arbol CLI"),
        false => set("XDG_CONFIG_HOME").unwrap_or_else(|| home().join(".config")).join("arbol"),
    })
}

/// Lowercase, as people type it: `clinic`, `staging-2`.
pub fn is_name(name: &str) -> bool {
    let plain = |c: char| c.is_ascii_lowercase() || c.is_ascii_digit();
    name.len() <= 40 && name.starts_with(plain) && name.chars().all(|c| plain(c) || c == '-')
}

pub fn name(text: &str) -> Result<&str> {
    is_name(text).then_some(text).ok_or_else(|| {
        Failure::usage("Names use lowercase letters, digits and hyphens, up to 40 characters.")
    })
}

// ---------------------------------------------------------------------------------------------- credentials

/// What a login is kept as.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Secret {
    /// A session's refresh token, an application's secret, or the API key itself.
    pub secret: String,
    /// WorkOS's id of a person's session, which logging out ends.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub session_id: Option<String>,
    /// A renewal was sent whose answer has not arrived.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub renewing: bool,
    /// The access tokens it gave, by organization.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub access: BTreeMap<String, Access>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Access {
    pub token: String,
    /// Milliseconds since 1970.
    pub expires_at: i64,
}

impl Secret {
    /// The token for an organization, while it has a minute left and no renewal waits for its answer.
    pub fn fresh(&self, organization: &str) -> Option<&str> {
        let access = self.access.get(organization).filter(|_| !self.renewing)?;
        (access.expires_at > super::workos::now() + 60_000).then_some(access.token.as_str())
    }
}

#[derive(Serialize, Deserialize)]
struct SealedFile {
    nonce: String,
    data: String,
}

/// The sealed credentials of this machine. Each is bound to its name, so one cannot be passed off as another.
pub struct Vault {
    directory: PathBuf,
    keys: Rc<dyn KeyStore>,
    cipher: OnceCell<Aes256Gcm>,
}

pub fn random_name() -> String {
    hex(&random::<16>())
}

impl Vault {
    pub fn new(cx: &Context, insecure: bool) -> Self {
        let keys = match insecure {
            true => Rc::new(PlainFile(cx.config.join("credentials.key"))),
            false => cx.keys.clone(),
        };
        Self { directory: cx.config.join("credentials"), keys, cipher: OnceCell::new() }
    }

    /// The key, asked of the system once per command. It is created once, and never while credentials exist: a
    /// key missing then means the system lost it, and a new one would orphan them all.
    fn cipher(&self) -> Result<&Aes256Gcm> {
        if let Some(cipher) = self.cipher.get() {
            return Ok(cipher);
        }
        let key = match self.keys.read()? {
            Some(key) => Some(key),
            None => {
                private_directory(&self.directory)?;
                locked(&self.directory.join("key.lock"), || match self.keys.read()? {
                    Some(key) => Ok(Some(key)),
                    None if self.any() => {
                        Err(lost("The key of the saved logins is missing from the credential store."))
                    }
                    None => {
                        self.keys.create(&hex(&random::<32>()))?;
                        self.keys.read()
                    }
                })?
            }
        };
        let key = key.as_deref().and_then(unhex);
        let key = key.ok_or_else(|| lost("The key in the credential store is not one of this CLI."))?;
        Ok(self.cipher.get_or_init(|| Aes256Gcm::new(&key.into())))
    }

    /// Whether it holds any credential.
    pub fn any(&self) -> bool {
        let entries = fs::read_dir(&self.directory).into_iter().flatten().flatten();
        entries
            .map(|entry| entry.path())
            .any(|path| path.extension().is_some_and(|extension| extension == "json"))
    }

    /// Ask the system for the key before a person approves anything.
    pub fn check(&self) -> Result<()> {
        self.cipher().map(drop)
    }

    fn path(&self, name: &str) -> PathBuf {
        self.directory.join(format!("{name}.json"))
    }

    /// A credential; none when there is none, or when this machine's key does not open it.
    pub fn read(&self, name: &str) -> Result<Option<Secret>> {
        let cipher = self.cipher()?;
        let open = || {
            let sealed: SealedFile = serde_json::from_str(&fs::read_to_string(self.path(name)).ok()?).ok()?;
            let nonce: [u8; 12] = BASE64.decode(sealed.nonce).ok()?.try_into().ok()?;
            let msg = BASE64.decode(sealed.data).ok()?;
            let opened = cipher.decrypt(&nonce.into(), Payload { msg: &msg, aad: name.as_bytes() }).ok()?;
            serde_json::from_slice(&opened).ok()
        };
        Ok(open())
    }

    pub fn write(&self, name: &str, secret: &Secret) -> Result<()> {
        private_directory(&self.directory)?;
        let nonce = random::<12>();
        let text = serde_json::to_vec(secret).expect("JSON");
        let sealed = self.cipher()?.encrypt(&nonce.into(), Payload { msg: &text, aad: name.as_bytes() });
        let sealed = sealed.explain(Reason::Failed, "Couldn't seal the login")?;
        let file = SealedFile { nonce: BASE64.encode(nonce), data: BASE64.encode(sealed) };
        write_private(&self.path(name), &serde_json::to_string(&file).expect("JSON"))
    }

    pub fn delete(&self, name: &str) -> Result<()> {
        // Its name is never used again, and neither is its lock.
        let _ = fs::remove_file(self.directory.join(format!("{name}.lock")));
        match fs::remove_file(self.path(name)) {
            Err(error) if error.kind() != ErrorKind::NotFound => Err(error.into()),
            _ => Ok(()),
        }
    }

    /// One change to a credential at a time, across every arbol running.
    pub fn locked<T>(&self, name: &str, work: impl FnOnce() -> Result<T>) -> Result<T> {
        private_directory(&self.directory)?;
        locked(&self.directory.join(format!("{name}.lock")), work)
    }
}

pub fn lost(message: &str) -> Box<Failure> {
    Failure::new(Reason::CredentialStoreUnavailable, message)
        .row("Fix", "Unlock or restore the credential store, or sign out of every profile and sign in again.")
        .next(crate::failure::Next::new("Sign out of every profile", ["logout", "--all"]))
}

// ---------------------------------------------------------------------------------------------------- files

fn random<const N: usize>() -> [u8; N] {
    let mut bytes = [0; N];
    getrandom::fill(&mut bytes).expect("the system's random source");
    bytes
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn unhex(text: &str) -> Option<[u8; 32]> {
    let pairs = (0..text.len()).step_by(2).map(|at| u8::from_str_radix(text.get(at..at + 2)?, 16).ok());
    pairs.collect::<Option<Vec<u8>>>()?.try_into().ok()
}

/// Replace a file at once, readable only by its owner, never leaving half of it.
pub fn write_private(path: &Path, text: &str) -> Result<()> {
    let temporary = path.with_extension(format!("{}.tmp", random_name()));
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    let written = options
        .open(&temporary)
        .and_then(|mut file| file.write_all(format!("{text}\n").as_bytes()))
        .and_then(|()| fs::rename(&temporary, path));
    if written.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    written.explain(Reason::Failed, &format!("Couldn't write {}", path.display()))
}

/// A directory owned by the person and closed to everyone else.
fn private_directory(path: &Path) -> Result<()> {
    let mut builder = fs::DirBuilder::new();
    builder.recursive(true);
    #[cfg(unix)]
    std::os::unix::fs::DirBuilderExt::mode(&mut builder, 0o700);
    builder.create(path).explain(Reason::Failed, &format!("Couldn't create {}", path.display()))?;
    let found = fs::symlink_metadata(path)?;
    #[cfg(unix)]
    let private = {
        use std::os::unix::fs::MetadataExt;
        found.mode() & 0o077 == 0 && found.uid() == rustix::process::getuid().as_raw()
    };
    #[cfg(not(unix))]
    let private = true;
    match found.is_dir() && private {
        true => Ok(()),
        false => Err(Failure::new(
            Reason::InvalidConfig,
            format!("{} must be a directory of yours, closed to everyone else (mode 0700).", path.display()),
        )),
    }
}

/// Hold `path` while `work` runs. The system releases it when the command ends, however it ends.
fn locked<T>(path: &Path, work: impl FnOnce() -> Result<T>) -> Result<T> {
    let file = File::options().create(true).truncate(false).write(true).open(path);
    let file = file.explain(Reason::Failed, &format!("Couldn't write {}", path.display()))?;
    let deadline = Instant::now() + Duration::from_secs(30);
    while let Err(error) = file.try_lock() {
        match error {
            fs::TryLockError::Error(error) => return Err(error.into()),
            fs::TryLockError::WouldBlock if Instant::now() >= deadline => {
                return Err(Failure::new(
                    Reason::Failed,
                    "Another arbol command is still using this profile.",
                ));
            }
            fs::TryLockError::WouldBlock => sleep(Duration::from_millis(50)),
        }
    }
    work()
}
