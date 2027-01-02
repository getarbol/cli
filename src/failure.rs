//! What a run says when it fails: one closed list of reasons, and one shape for a terminal and for `--json`.

use serde_json::{Map, Value, json};

pub type Result<T> = std::result::Result<T, Box<Failure>>;

/// Every reason a command fails for, with its exit code and what it means. A program reads the code; the
/// message is for a person and may change.
macro_rules! reasons {
    ($($name:ident $code:literal $exit:literal $meaning:literal)*) => {
        #[derive(Debug, Clone, Copy, PartialEq)]
        pub enum Reason { $($name),* }

        impl Reason {
            pub const ALL: &[Reason] = &[$(Reason::$name),*];

            pub fn code(self) -> &'static str {
                match self { $(Self::$name => $code),* }
            }
            pub fn exit(self) -> u8 {
                match self { $(Self::$name => $exit),* }
            }
            pub fn meaning(self) -> &'static str {
                match self { $(Self::$name => $meaning),* }
            }
        }
    };
}

reasons! {
    InvalidArguments "invalid_arguments" 2 "The command was typed wrong, or its input breaks a rule of the API"
    UnknownCommand "unknown_command" 2 "There is no such command"
    UnknownOption "unknown_option" 2 "The command has no such option"
    InvalidEnvironment "invalid_environment" 2 "An environment variable has a value it cannot have"
    MissingInput "missing_input" 2 "The command needs something it was not given"
    MissingOrganization "missing_organization" 2 "There are several organizations and none was named"
    AmbiguousProfile "ambiguous_profile" 2 "Several profiles fit and none was named"
    MissingConnection "missing_connection" 2 "The organization has several accounts of that insurer or system, and none was named"
    ConfirmationRequired "confirmation_required" 2 "The command needs a person's approval first"
    PersonRequired "person_required" 2 "Only a person does this, not an agent"
    LoginRequired "login_required" 1 "Nobody is logged in, or the login ended"
    LoginFailed "login_failed" 1 "The sign-in was denied, expired or could not be verified"
    InvalidCredential "invalid_credential" 1 "The API key or the application was refused"
    PermissionDenied "permission_denied" 1 "The credential lacks a permission"
    NotFound "not_found" 1 "The resource does not exist in this organization"
    NotConnected "integration_not_connected" 1 "The organization has no working connection to that insurer or system"
    ProfileNotFound "profile_not_found" 1 "There is no such profile"
    OrganizationNotFound "organization_not_found" 1 "The login reaches no such organization"
    EnvironmentNotFound "environment_not_found" 1 "There is no such environment"
    Conflict "conflict" 1 "The current state does not allow it"
    InvalidRequest "invalid_request" 1 "The API refused the input"
    RateLimited "rate_limited" 1 "Too many requests; nothing was done"
    NetworkError "network_error" 1 "The server could not be reached; nothing was done"
    Timeout "timeout" 1 "The answer took too long"
    ApiError "api_error" 1 "The API failed"
    InvalidResponse "invalid_response" 1 "The answer cannot be read"
    UnknownOutcome "unknown_outcome" 1 "The change may have been made; check before repeating it"
    InvalidConfig "invalid_config" 1 "The CLI's configuration cannot be read"
    CredentialStoreUnavailable "credential_store_unavailable" 1 "The system's credential store cannot be used"
    UpgradeFailed "upgrade_failed" 1 "The CLI could not replace itself"
    Failed "failed" 1 "Something on this machine failed"
    InternalError "internal_error" 1 "A bug in the CLI"
    Canceled "canceled" 130 "A person canceled it"
}

/// A command that goes on from here, and when to use it.
#[derive(Debug, Clone, PartialEq)]
pub struct Next {
    pub argv: Vec<String>,
    /// What it does, for a person: `Sign in`.
    pub label: String,
    /// The condition to meet first, or how to fill its placeholders.
    pub when: Option<String>,
}

impl Next {
    pub fn new<T: AsRef<str>>(label: &str, words: impl IntoIterator<Item = T>) -> Self {
        let argv = std::iter::once("arbol".to_string());
        let argv = argv.chain(words.into_iter().map(|word| word.as_ref().to_string())).collect();
        Self { argv, label: label.into(), when: None }
    }

    /// The same command with these words after it, such as the options that say where it acts.
    pub fn with(mut self, words: Vec<String>) -> Self {
        self.argv.extend(words);
        self
    }

    pub fn when(mut self, condition: impl Into<String>) -> Self {
        self.when = Some(condition.into());
        self
    }

    /// The command as it is typed, each word quoted when a shell would read more than its text.
    pub fn command(&self) -> String {
        let plain = |word: &str| {
            !word.is_empty() && word.chars().all(|c| c.is_alphanumeric() || "_./:=@,+-".contains(c))
        };
        // A blank to fill in, such as `<ORGANIZATION>`, is replaced before it is run, so it needs no quotes.
        let blank = |word: &str| {
            let name = word.strip_prefix('<').and_then(|rest| rest.strip_suffix('>')).unwrap_or_default();
            !name.is_empty() && name.chars().all(|c| c.is_ascii_uppercase())
        };
        let quoted = |word: &String| match word {
            word if plain(word) || blank(word) => word.clone(),
            word if !word.contains(['"', '$', '`', '\\', '%', '!']) => format!("\"{word}\""),
            word if cfg!(windows) => format!("'{}'", word.replace('\'', "''")),
            word => format!("'{}'", word.replace('\'', "'\\''")),
        };
        self.argv.iter().map(quoted).collect::<Vec<_>>().join(" ")
    }

    pub fn json(&self) -> Value {
        let mut value = json!({ "command": self.command(), "argv": self.argv });
        if let Some(when) = &self.when {
            value["when"] = json!(when);
        }
        value
    }
}

#[derive(Debug)]
pub struct Failure {
    pub reason: Reason,
    pub message: String,
    /// Nothing happened yet, and an input, an approval or a person's step lets the command run.
    pub action_required: bool,
    /// The step is a person's: an approval, a browser, a choice of organization.
    pub user_action: bool,
    pub retryable: Option<bool>,
    pub retry_after: Option<u64>,
    pub request_id: Option<String>,
    pub data: Map<String, Value>,
    /// Detail for a person, as aligned rows.
    pub rows: Vec<(String, String)>,
    pub next: Vec<Next>,
}

impl Failure {
    pub fn new(reason: Reason, message: impl Into<String>) -> Box<Self> {
        Box::new(Self {
            reason,
            message: message.into(),
            action_required: false,
            user_action: false,
            retryable: None,
            retry_after: None,
            request_id: None,
            data: Map::new(),
            rows: vec![],
            next: vec![],
        })
    }

    pub fn usage(message: impl Into<String>) -> Box<Self> {
        Self::new(Reason::InvalidArguments, message)
    }

    /// An option or an argument with a wrong value, or with none, named for a program in `data.issues`.
    pub fn wrong(option: &str, message: &str) -> Box<Self> {
        Self::usage(format!("{option} {message}."))
            .data("issues", json!([{ "option": option, "message": message }]))
    }

    pub fn canceled() -> Box<Self> {
        Self::new(Reason::Canceled, "Canceled. Nothing was changed.").data("remote", json!("none"))
    }

    pub fn needs_action(mut self: Box<Self>) -> Box<Self> {
        self.action_required = true;
        self
    }

    pub fn needs_person(mut self: Box<Self>) -> Box<Self> {
        self.user_action = true;
        self.needs_action()
    }

    pub fn retryable(mut self: Box<Self>, safe: bool) -> Box<Self> {
        self.retryable = Some(safe);
        self
    }

    pub fn next(mut self: Box<Self>, next: Next) -> Box<Self> {
        self.next.push(next);
        self
    }

    pub fn data(mut self: Box<Self>, key: &str, value: Value) -> Box<Self> {
        self.data.insert(key.into(), value);
        self
    }

    pub fn row(mut self: Box<Self>, label: impl Into<String>, value: impl Into<String>) -> Box<Self> {
        self.rows.push((label.into(), value.into()));
        self
    }

    /// What made it fail, for a person and for a program: never a value of the input or of the answer.
    pub fn because(self: Box<Self>, cause: impl Into<String>) -> Box<Self> {
        let cause = cause.into();
        self.data("cause", json!(cause)).row("Cause", cause)
    }

    /// The one document `--json` writes on stderr. Optional fields appear only when they apply.
    pub fn json(&self) -> Value {
        let fix = self.rows.iter().find(|(label, _)| label == "Fix");
        let optional = [
            ("fix", fix.map(|(_, fix)| json!(fix))),
            ("userActionRequired", self.user_action.then(|| json!(true))),
            ("retryable", self.retryable.map(|safe| json!(safe))),
            ("retryAfter", self.retry_after.map(|seconds| json!(seconds))),
            ("requestId", self.request_id.as_ref().map(|id| json!(id))),
            ("data", (!self.data.is_empty()).then(|| Value::Object(self.data.clone()))),
            ("next", (!self.next.is_empty()).then(|| self.next.iter().map(Next::json).collect())),
        ];
        let status = if self.action_required { "action_required" } else { "error" };
        let mut value = json!({ "status": status, "reason": self.reason.code(), "message": self.message });
        for (key, field) in optional {
            if let Some(field) = field {
                value[key] = field;
            }
        }
        value
    }
}

/// What the system says of an error, without its number: `No such file or directory`.
pub fn cause(error: &std::io::Error) -> String {
    let said = error.to_string();
    said.split(" (os error").next().unwrap_or(&said).to_string()
}

impl From<std::io::Error> for Box<Failure> {
    fn from(error: std::io::Error) -> Self {
        Failure::new(Reason::Failed, format!("{}.", cause(&error)))
    }
}

/// Turn any other error into a failure that says what was being done.
pub trait Explain<T> {
    fn explain(self, reason: Reason, what: &str) -> Result<T>;
}

impl<T, E: std::fmt::Display> Explain<T> for std::result::Result<T, E> {
    fn explain(self, reason: Reason, what: &str) -> Result<T> {
        self.map_err(|error| Failure::new(reason, format!("{what}. {error}.")))
    }
}
