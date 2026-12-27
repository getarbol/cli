//! The system's own store for the key that seals logins, asked through the system's own tools.
//!
//! On macOS the key is a Keychain item that `/usr/bin/security` creates and reads. The Keychain trusts the
//! program that created an item, and that one is Apple's and never changes, so an upgrade of this CLI does
//! not ask for a password again. Linux uses Secret Service through `secret-tool`, and Windows DPAPI through
//! PowerShell. A machine with none of them, such as a server, can keep the key in a file only its owner
//! reads, when a person asks for it. The key never appears in a command line, which other people on the
//! machine can read.

use std::{
    io::{ErrorKind, Read, Write},
    path::{Path, PathBuf},
    process::{Command, Stdio},
    rc::Rc,
    thread,
    time::{Duration, Instant},
};

use crate::failure::{Explain, Failure, Next, Reason, Result};

/// The key logins are sealed under, as 64 hex characters, kept for this person.
pub trait KeyStore {
    /// None only when it was never created: a store that cannot answer is an error.
    fn read(&self) -> Result<Option<String>>;
    fn create(&self, key: &str) -> Result<()>;
}

const SERVICE: &str = "arbol-cli";
const ACCOUNT: &str = "login-key";

struct Answer {
    code: Option<i32>,
    stdout: String,
    stderr: String,
}

/// Run a tool of the system with `input` on stdin, for as long as a person needs to unlock a keychain.
fn run(program: &Path, args: &[&str], input: &str, missing: &str) -> Result<Answer> {
    let spawned = Command::new(program)
        .args(args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn();
    let mut child = match spawned {
        Err(error) if error.kind() == ErrorKind::NotFound => {
            return Err(Failure::new(Reason::CredentialStoreUnavailable, missing));
        }
        child => child?,
    };
    // A tool that exits early closes its stdin, which is no failure of its own.
    let _ = child.stdin.take().expect("piped").write_all(input.as_bytes());
    let collect = |mut pipe: Box<dyn Read + Send>| {
        thread::spawn(move || {
            let mut text = Vec::new();
            let _ = pipe.read_to_end(&mut text);
            String::from_utf8_lossy(&text).trim().to_string()
        })
    };
    let stdout = collect(Box::new(child.stdout.take().expect("piped")));
    let stderr = collect(Box::new(child.stderr.take().expect("piped")));
    let deadline = Instant::now() + Duration::from_secs(120);
    let status = loop {
        match child.try_wait()? {
            Some(status) => break status,
            None if Instant::now() >= deadline => {
                child.kill()?;
                break child.wait()?;
            }
            None => thread::sleep(Duration::from_millis(5)),
        }
    };
    let text = |thread: thread::JoinHandle<String>| thread.join().unwrap_or_default();
    Ok(Answer { code: status.code(), stdout: text(stdout), stderr: text(stderr) })
}

fn refused(what: &str, answer: &Answer) -> Box<Failure> {
    let cause = match (answer.stderr.as_str(), answer.code) {
        ("", Some(code)) => format!("exit {code}"),
        ("", None) => "it did not answer".into(),
        (cause, _) => cause.into(),
    };
    Failure::new(Reason::CredentialStoreUnavailable, format!("{what}. {cause}."))
}

/// The login keychain, or another one by path.
pub struct Keychain(pub Option<String>);

impl KeyStore for Keychain {
    fn read(&self) -> Result<Option<String>> {
        let mut args = vec!["find-generic-password", "-s", SERVICE, "-a", ACCOUNT, "-w"];
        args.extend(self.0.as_deref());
        let answer = run(Path::new("/usr/bin/security"), &args, "", "/usr/bin/security is missing.")?;
        match answer.code {
            Some(0) => Ok(Some(answer.stdout)),
            // errSecItemNotFound
            Some(44) => Ok(None),
            _ => Err(refused("Couldn't read the Arbol CLI key from the Keychain", &answer)),
        }
    }

    fn create(&self, key: &str) -> Result<()> {
        let keychain = self.0.as_ref().map(|path| format!(" \"{path}\"")).unwrap_or_default();
        // The interactive mode reads its command from stdin.
        let command = format!(
            "add-generic-password -s {SERVICE} -a {ACCOUNT} -l \"Arbol CLI\" -j \"Encrypts the logins of the Arbol CLI\" -w {key}{keychain}\n"
        );
        let answer = run(Path::new("/usr/bin/security"), &["-i"], &command, "/usr/bin/security is missing.")?;
        match answer.code {
            // errSecDuplicateItem: another command created it first.
            Some(0 | 45) => Ok(()),
            _ => Err(refused("Couldn't save the Arbol CLI key in the Keychain", &answer)),
        }
    }
}

pub struct SecretService(pub PathBuf);

impl SecretService {
    fn run(&self, args: &[&str], input: &str) -> Result<Answer> {
        run(&self.0, args, input, "This machine has no credential store.").map_err(|failure| {
            failure
                .row("Fix", "Install secret-tool (libsecret-tools), or use an API key in ARBOL_API_KEY.")
                .next(Next::new("Keep it in a file only you can read", ["login", "--insecure-storage"]))
        })
    }
}

impl KeyStore for SecretService {
    fn read(&self) -> Result<Option<String>> {
        let answer = self.run(&["lookup", "service", SERVICE, "account", ACCOUNT], "")?;
        match (answer.code, answer.stderr.as_str()) {
            (Some(0), _) => Ok(Some(answer.stdout)),
            // It says nothing for no such item. Anything else is a failure, never a key to replace.
            (Some(1), "") => Ok(None),
            _ => Err(refused("Couldn't read the Arbol CLI key from Secret Service", &answer)),
        }
    }

    fn create(&self, key: &str) -> Result<()> {
        let args = ["store", "--label=Arbol CLI", "service", SERVICE, "account", ACCOUNT];
        let answer = self.run(&args, key)?;
        match answer.code {
            Some(0) => Ok(()),
            _ => Err(refused("Couldn't save the Arbol CLI key in Secret Service", &answer)),
        }
    }
}

/// The key sealed by DPAPI for this Windows user, in a file of the configuration.
pub struct Dpapi(PathBuf);

impl Dpapi {
    fn run(&self, operation: &str, input: &str) -> Result<String> {
        let script = format!(
            "Add-Type -AssemblyName System.Security; $in = [Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()); [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::{operation}($in, $null, 'CurrentUser'))"
        );
        // By its absolute path: a bare name would run a powershell.exe of the current directory first.
        let system = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
        let powershell = Path::new(&system).join(r"System32\WindowsPowerShell\v1.0\powershell.exe");
        let args = ["-NoProfile", "-NonInteractive", "-Command", &script];
        let answer = run(&powershell, &args, input, "Windows PowerShell is missing.")?;
        match answer.code {
            Some(0) => Ok(answer.stdout),
            _ => Err(refused("Windows couldn't protect the Arbol CLI key", &answer)),
        }
    }
}

impl KeyStore for Dpapi {
    fn read(&self) -> Result<Option<String>> {
        use base64::{Engine, engine::general_purpose::STANDARD as BASE64};
        let sealed = match std::fs::read_to_string(&self.0) {
            Err(error) if error.kind() == ErrorKind::NotFound => return Ok(None),
            sealed => sealed.explain(
                Reason::CredentialStoreUnavailable,
                &format!("Couldn't read {}", self.0.display()),
            )?,
        };
        let opened = BASE64.decode(self.run("Unprotect", sealed.trim())?).unwrap_or_default();
        Ok(Some(String::from_utf8_lossy(&opened).into()))
    }

    fn create(&self, key: &str) -> Result<()> {
        use base64::{Engine, engine::general_purpose::STANDARD as BASE64};
        let sealed = self.run("Protect", &BASE64.encode(key))?;
        super::store::write_private(&self.0, &sealed)
    }
}

/// The key in a file only its owner reads: what `arbol login --insecure-storage` asks for.
pub struct PlainFile(pub PathBuf);

impl KeyStore for PlainFile {
    fn read(&self) -> Result<Option<String>> {
        match std::fs::read_to_string(&self.0) {
            Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
            key => Ok(Some(key?.trim().into())),
        }
    }

    fn create(&self, key: &str) -> Result<()> {
        super::store::write_private(&self.0, key)
    }
}

pub fn system(config: &Path) -> Rc<dyn KeyStore> {
    match std::env::consts::OS {
        "macos" => Rc::new(Keychain(None)),
        "windows" => Rc::new(Dpapi(config.join("login-key.dpapi"))),
        _ => Rc::new(SecretService("secret-tool".into())),
    }
}

#[cfg(all(test, unix))]
mod tests {
    use std::{fs, os::unix::fs::PermissionsExt};

    use super::*;

    #[test]
    fn no_key_is_only_what_secret_tool_says_is_none() {
        let folder = tempfile::tempdir().unwrap();
        let store = |script: &str| {
            let path = folder.path().join("secret-tool");
            fs::write(&path, format!("#!/bin/sh\n{script}\n")).unwrap();
            fs::set_permissions(&path, fs::Permissions::from_mode(0o755)).unwrap();
            SecretService(path)
        };
        assert_eq!(store("printf 'abc\\n'").read().unwrap().as_deref(), Some("abc"));
        assert_eq!(store("exit 1").read().unwrap(), None);
        let locked = store("echo 'Cannot unlock the keyring' >&2; exit 1").read().unwrap_err();
        assert!(locked.message.ends_with("Cannot unlock the keyring."), "{locked:?}");
        assert!(store("exit 2").read().unwrap_err().message.ends_with("exit 2."));
        // The key goes through stdin, never in the command line.
        let saved = folder.path().join("saved");
        store(&format!("cat > {0}; echo \"$@\" >> {0}", saved.display())).create("the-key").unwrap();
        let saved = fs::read_to_string(saved).unwrap();
        assert!(saved.starts_with("the-key") && saved.matches("the-key").count() == 1, "{saved}");
        let missing = SecretService(folder.path().join("nothing")).read().unwrap_err();
        assert_eq!(missing.next[0].command(), "arbol login --insecure-storage");
    }

    #[test]
    fn a_dpapi_key_that_cannot_be_read_is_not_one_never_created() {
        let folder = tempfile::tempdir().unwrap();
        assert_eq!(Dpapi(folder.path().join("nothing")).read().unwrap(), None);
        let unread = Dpapi(folder.path().into()).read().unwrap_err();
        assert_eq!(unread.reason, Reason::CredentialStoreUnavailable);
    }

    /// The real Keychain, in one of its own that this test deletes. It asks for ARBOL_TEST_MACOS_KEYCHAIN=1,
    /// because until then the new keychain is in the person's search list.
    #[cfg(target_os = "macos")]
    #[test]
    fn macos_keeps_the_key_through_its_own_tool() {
        if std::env::var_os("ARBOL_TEST_MACOS_KEYCHAIN").is_none() {
            return;
        }
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("test.keychain-db").to_str().unwrap().to_string();
        let security = |args: &[&str]| {
            assert!(Command::new("/usr/bin/security").args(args).status().unwrap().success());
        };
        security(&["create-keychain", "-p", "test", &path]);
        security(&["unlock-keychain", "-p", "test", &path]);
        let store = Keychain(Some(path.clone()));
        assert_eq!(store.read().unwrap(), None);
        store.create(&"a".repeat(64)).unwrap();
        store.create(&"b".repeat(64)).unwrap();
        assert_eq!(store.read().unwrap(), Some("a".repeat(64)));
        security(&["delete-keychain", &path]);
    }
}
