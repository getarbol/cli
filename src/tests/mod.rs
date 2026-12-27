//! The CLI as a person, a script and an agent run it, against a server, a credential store and a terminal of
//! its own. Every test types a command and reads its two streams and its exit code.

mod answers;
mod commands;
mod login;
mod requests;
mod upgrade;
mod who;

use std::{
    cell::{Cell, RefCell},
    collections::HashMap,
    fs,
    io::{Cursor, Read, Write},
    path::PathBuf,
    rc::Rc,
};

use serde_json::{Value, json};

use crate::{
    api::http::{Http, Lost, Request, Response},
    auth::{
        keys::KeyStore,
        store::{Access, Config, Identity, Organization, PRODUCTION, Profile, Secret, User, Vault},
        workos::now,
    },
    failure::Result,
    run,
    terminal::context::{Context, Options, Terminals},
};

pub const API: &str = PRODUCTION.1;
pub const ISSUER: &str = "https://api.workos.com/user_management/client_env";
pub const CLIENT: &str = "client_cli";
pub const APPOINTMENT: &str = "eng_00000000-0000-4000-8000-000000000001";
pub const BULLETIN: &str = "bul_01m45h8q2rf3t9w6y7z0b1c2d3";

/// The system's credential store, in memory.
#[derive(Default)]
pub struct Memory {
    pub key: RefCell<Option<String>>,
    pub created: Cell<u32>,
}

impl KeyStore for Memory {
    fn read(&self) -> Result<Option<String>> {
        Ok(self.key.borrow().clone())
    }
    fn create(&self, key: &str) -> Result<()> {
        self.created.set(self.created.get() + 1);
        *self.key.borrow_mut() = Some(key.into());
        Ok(())
    }
}

pub type Answer = std::result::Result<Response, Lost>;

#[derive(Clone)]
pub struct Sent {
    pub method: String,
    pub url: String,
    pub headers: HashMap<String, String>,
    pub body: Vec<u8>,
}

impl Sent {
    pub fn json(&self) -> Value {
        serde_json::from_slice(&self.body).unwrap_or_default()
    }
    pub fn form(&self) -> HashMap<String, String> {
        url::form_urlencoded::parse(&self.body).into_owned().collect()
    }
    pub fn path(&self) -> String {
        url::Url::parse(&self.url).unwrap().path().into()
    }
    pub fn query(&self, name: &str) -> Option<String> {
        let url = url::Url::parse(&self.url).unwrap();
        url.query_pairs().find(|(key, _)| key == name).map(|(_, value)| value.into())
    }
}

type Answers = Box<dyn FnMut(&Sent) -> Answer>;

pub struct Server {
    answer: RefCell<Answers>,
    sent: RefCell<Vec<Sent>>,
}

impl Http for Server {
    fn send(&self, request: &Request) -> Answer {
        let sent = Sent {
            method: request.method.clone(),
            url: request.url.clone(),
            headers: request.headers.iter().cloned().collect(),
            body: request.body.clone().unwrap_or_default(),
        };
        self.sent.borrow_mut().push(sent.clone());
        (self.answer.borrow_mut())(&sent)
    }
}

pub fn answer(status: u16, headers: &[(&str, &str)], body: impl Into<Vec<u8>>) -> Answer {
    let headers = headers.iter().map(|(name, value)| (name.to_string(), value.to_string())).collect();
    Ok(Response { status, headers, body: Box::new(Cursor::new(body.into())) })
}

/// An answer whose connection ends before it does.
pub fn halfway(status: u16) -> Answer {
    struct Reset;
    impl Read for Reset {
        fn read(&mut self, _: &mut [u8]) -> std::io::Result<usize> {
            Err(std::io::ErrorKind::ConnectionReset.into())
        }
    }
    let body = Cursor::new(b"{\"id\":").chain(Reset);
    Ok(Response { status, headers: vec![], body: Box::new(body) })
}

pub fn ok(body: Value) -> Answer {
    answer(200, &[], body.to_string())
}

/// A page of one appointment whose id is the token that asked for it.
pub fn whose(sent: &Sent) -> Answer {
    let token = sent.headers["authorization"].trim_start_matches("Bearer ").to_string();
    ok(json!({ "data": [{ "id": token }], "pageInfo": { "hasNextPage": false } }))
}

#[derive(Clone, Default)]
struct Shared(Rc<RefCell<Vec<u8>>>);

impl Write for Shared {
    fn write(&mut self, bytes: &[u8]) -> std::io::Result<usize> {
        self.0.borrow_mut().extend_from_slice(bytes);
        Ok(bytes.len())
    }
    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}

/// Where a command runs.
#[derive(Clone, Copy, PartialEq)]
pub enum At {
    /// A person's terminal.
    Terminal,
    /// A terminal whose stdout goes to a pipe or a file.
    Redirected,
    /// Nobody is there.
    Script,
}

pub struct Machine {
    pub home: tempfile::TempDir,
    pub keys: Rc<Memory>,
    pub server: Rc<Server>,
    pub variables: RefCell<HashMap<String, String>>,
    pub at: Cell<At>,
    pub typed: RefCell<String>,
    pub width: Cell<usize>,
    pub version: Cell<&'static str>,
    /// What the browser was asked to open, and whether there is one.
    pub opened: Rc<RefCell<Vec<String>>>,
    pub browser: Cell<bool>,
}

#[derive(Debug)]
pub struct Ran {
    pub code: u8,
    pub out: String,
    pub err: String,
}

impl Ran {
    pub fn json(&self) -> Value {
        assert_eq!(self.code, 0, "{self:?}");
        serde_json::from_str(&self.out).unwrap_or_else(|_| panic!("{self:?}"))
    }
    /// The error document, which is all that a failure with `--json` writes.
    pub fn failure(&self) -> Value {
        assert_ne!(self.code, 0, "{self:?}");
        assert_eq!(self.out, "", "{self:?}");
        assert_eq!(self.err.lines().count(), 1, "{self:?}");
        serde_json::from_str(&self.err).unwrap_or_else(|_| panic!("{self:?}"))
    }
    pub fn reason(&self) -> String {
        self.failure()["reason"].as_str().unwrap().into()
    }
}

impl Machine {
    pub fn new() -> Self {
        Self::with(|sent| panic!("unexpected request to {}", sent.url))
    }

    pub fn with(answer: impl FnMut(&Sent) -> Answer + 'static) -> Self {
        Self {
            home: tempfile::tempdir().unwrap(),
            keys: Rc::default(),
            server: Rc::new(Server { answer: RefCell::new(Box::new(answer)), sent: RefCell::default() }),
            variables: RefCell::default(),
            at: Cell::new(At::Script),
            typed: RefCell::default(),
            width: Cell::new(100),
            version: Cell::new("dev"),
            opened: Rc::default(),
            browser: Cell::new(true),
        }
    }

    pub fn answers(&self, answer: impl FnMut(&Sent) -> Answer + 'static) -> &Self {
        *self.server.answer.borrow_mut() = Box::new(answer);
        self
    }

    pub fn set(&self, name: &str, value: &str) -> &Self {
        self.variables.borrow_mut().insert(name.into(), value.into());
        self
    }

    pub fn unset(&self, name: &str) -> &Self {
        self.variables.borrow_mut().remove(name);
        self
    }

    pub fn at(&self, place: At) -> &Self {
        self.at.set(place);
        self
    }

    pub fn typing(&self, text: &str) -> &Self {
        self.typed.replace(text.into());
        self
    }

    pub fn sent(&self) -> Vec<Sent> {
        self.server.sent.borrow().clone()
    }

    fn context(&self, arguments: &[&str]) -> (Context, Shared, Shared) {
        let (out, err) = (Shared::default(), Shared::default());
        let at = self.at.get();
        let (opened, browser) = (self.opened.clone(), self.browser.get());
        let cx = Context {
            arguments: arguments.iter().map(|word| word.to_string()).collect(),
            variables: self.variables.borrow().clone(),
            config: self.home.path().join("arbol"),
            terminals: Terminals {
                stdin: at != At::Script,
                stdout: at == At::Terminal,
                stderr: at != At::Script,
            },
            width: self.width.get(),
            http: self.server.clone(),
            keys: self.keys.clone(),
            browser: Rc::new(move |url| {
                opened.borrow_mut().push(url.into());
                browser
            }),
            version: self.version.get().into(),
            program: self.home.path().join("bin/arbol"),
            stdin: RefCell::new(Box::new(Cursor::new(self.typed.take().into_bytes()))),
            stdout: RefCell::new(Box::new(out.clone())),
            stderr: RefCell::new(Box::new(err.clone())),
            options: RefCell::new(Options::default()),
            patience: 0.0,
            payload: Cell::new(false),
            zone: RefCell::default(),
            times: RefCell::default(),
            warnings: RefCell::default(),
            animate: false,
        };
        (cx, out, err)
    }

    pub fn run(&self, line: &str) -> Ran {
        self.args(&line.split(' ').filter(|word| !word.is_empty()).collect::<Vec<_>>())
    }

    pub fn args(&self, arguments: &[&str]) -> Ran {
        let (cx, out, err) = self.context(arguments);
        let code = run(&cx);
        let text = |shared: Shared| String::from_utf8(shared.0.take()).unwrap();
        Ran { code, out: text(out), err: text(err) }
    }

    pub fn config(&self) -> Config {
        Config::read(&self.context(&[]).0).unwrap()
    }

    pub fn vault(&self) -> Vault {
        Vault::new(&self.context(&[]).0, self.config().insecure_storage)
    }

    /// A profile of somebody already logged in, with a token that needs no renewal. The first one is current.
    pub fn logged_in(&self, name: &str, organization: &str) -> &Self {
        self.logged_in_to(name, organization, "production", API)
    }

    pub fn logged_in_to(&self, name: &str, organization: &str, environment: &str, api: &str) -> &Self {
        let (cx, ..) = self.context(&[]);
        let user = User {
            id: "user_fixture".into(),
            email: Some("ana@example.com".into()),
            name: Some("Ana Paz".into()),
        };
        let profile = Profile {
            environment: environment.into(),
            api: api.into(),
            identity: Identity::Person { user, issuer: ISSUER.into(), client_id: CLIENT.into() },
            organization: Organization {
                id: format!("org_{organization}"),
                name: Some(format!("Clinic {organization}")),
                time_zone: Some("America/Bogota".into()),
            },
            credential: format!("{environment}-login"),
            expired: false,
            known: true,
        };
        let vault = self.vault();
        let mut session = vault.read(&profile.credential).unwrap().unwrap_or_else(session);
        session.access.insert(profile.organization.id.clone(), access(organization));
        vault.write(&profile.credential, &session).unwrap();
        Config::change(&cx, |config| {
            config.profiles.insert(name.into(), profile);
            config.current.get_or_insert_with(|| name.into());
            Ok(())
        })
        .unwrap();
        self
    }

    pub fn save(&self, name: &str, bytes: &[u8]) -> String {
        let path = self.home.path().join(name);
        fs::write(&path, bytes).unwrap();
        path.to_str().unwrap().into()
    }

    pub fn folder(&self) -> PathBuf {
        self.home.path().join("arbol")
    }
}

/// Ana's session, with no token yet.
pub fn session() -> Secret {
    Secret { secret: "refresh".into(), session_id: Some("session_fixture".into()), ..Secret::default() }
}

pub fn access(organization: &str) -> Access {
    Access { token: format!("token-{organization}"), expires_at: now() + 3_600_000 }
}

pub fn contains(value: &Value, text: &str) -> bool {
    value.to_string().contains(text)
}
