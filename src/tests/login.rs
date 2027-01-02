//! Logging in through WorkOS, staying logged in and logging out.

use std::sync::LazyLock;

use aws_lc_rs::{
    rand::SystemRandom,
    rsa::{KeyPair, KeySize},
    signature::{KeyPair as _, RSA_PKCS1_SHA256},
};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};

use super::*;
use crate::auth::workos::{discover, endpoints_of};

/// The key the tests sign tokens with, made anew in every run.
static KEY: LazyLock<KeyPair> = LazyLock::new(|| KeyPair::generate(KeySize::Rsa2048).unwrap());

fn jwks() -> Value {
    let public = KEY.public_key();
    let number = |bytes: &[u8]| URL_SAFE_NO_PAD.encode(bytes);
    let n = number(public.modulus().big_endian_without_leading_zero());
    let e = number(public.exponent().big_endian_without_leading_zero());
    json!({ "keys": [{ "kty": "RSA", "kid": "fixture", "alg": "RS256", "use": "sig", "n": n, "e": e }] })
}

/// A token as WorkOS signs one.
fn signed(claims: &Value) -> String {
    let part = |value: &Value| URL_SAFE_NO_PAD.encode(value.to_string());
    let header = json!({ "alg": "RS256", "typ": "JWT", "kid": "fixture" });
    let text = format!("{}.{}", part(&header), part(claims));
    let mut signature = vec![0; KEY.public_modulus_len()];
    KEY.sign(&RSA_PKCS1_SHA256, &SystemRandom::new(), text.as_bytes(), &mut signature).unwrap();
    format!("{text}.{}", URL_SAFE_NO_PAD.encode(signature))
}

/// WorkOS and the API, as the CLI sees them.
struct WorkOs {
    /// The one the person's browser is in.
    organization: String,
    /// All of theirs.
    organizations: Vec<&'static str>,
    /// Whether it says which they are.
    tells: bool,
    claims: Value,
    first_name: &'static str,
    /// Answers `authorization_pending` this many times.
    pending: u32,
    poll_error: Option<&'static str>,
    /// Loses the answer to this many renewals.
    lose: u32,
    /// Refuses every renewal with this code.
    refuse: Option<&'static str>,
    /// Asks for a sign-in of its own.
    strict: &'static str,
    forge: bool,
    keys_down: bool,
    renewals: Vec<String>,
    ended: Vec<String>,
    /// How many tokens applications got.
    machines: u32,
}

/// `org_First` as `Clínica First`.
fn named(id: &str) -> String {
    id.replace("org_", "Clínica ")
}

fn claims_of(sent: &Sent) -> Value {
    let token = sent.headers.get("authorization").map(String::as_str).unwrap_or_default();
    let claims = token.split('.').nth(1).and_then(|claims| URL_SAFE_NO_PAD.decode(claims).ok());
    claims.map(|claims| serde_json::from_slice(&claims).unwrap()).unwrap_or_default()
}

fn workos(state: &Rc<RefCell<WorkOs>>) -> impl FnMut(&Sent) -> Answer + 'static {
    let state = state.clone();
    move |sent| {
        let mut it = state.borrow_mut();
        let path = sent.path();
        let claims = claims_of(sent);
        // An API key says nothing of itself: only the API knows it is of this one.
        let organization = claims["org_id"].as_str().unwrap_or("org_Key").to_string();
        match path.as_str() {
            "/v1/saman/organization" if organization == "org_Closed" => return answer(403, &[], ""),
            "/v1/saman/organization" => {
                let zone = "America/Bogota";
                return ok(json!({ "id": organization, "name": named(&organization), "timeZone": zone }));
            }
            "/v1/saman/session" if sent.headers["authorization"].ends_with("revoked") => {
                return answer(401, &[], "");
            }
            "/v1/saman/session" => {
                return ok(
                    json!({ "organizationId": organization, "permissions": ["saman:conversations:read"] }),
                );
            }
            path if path.starts_with("/v1/") => {
                return ok(json!({ "data": [{ "id": organization }], "pageInfo": { "hasNextPage": false } }));
            }
            "/client/graphql" => {
                assert!(sent.url.starts_with("https://api.workos.com/") && claims["sub"] == "user_fixture");
                let all = it.organizations.iter().map(|id| json!({ "id": id, "name": named(id) }));
                return match it.tells {
                    true => ok(json!({ "data": { "organizations": all.collect::<Vec<_>>() } })),
                    false => ok(json!({ "errors": [{ "message": "Unauthenticated" }], "data": null })),
                };
            }
            _ => {}
        }
        assert!(!sent.headers.contains_key("authorization"));
        let form = sent.form();
        let refused = |code: &str| answer(400, &[], json!({ "error": code }).to_string());
        match path.as_str() {
            "/.well-known/oauth-protected-resource" => {
                ok(json!({ "resource": API, "authorization_servers": ["https://auth.getarbol.com"] }))
            }
            "/oauth2/token" => {
                assert!(sent.url.starts_with("https://auth.getarbol.com/"));
                assert_eq!(form["grant_type"], "client_credentials");
                if form["client_secret"] != "machine-secret" {
                    return answer(401, &[], json!({ "error": "invalid_client" }).to_string());
                }
                it.machines += 1;
                let claims = json!({ "sub": form["client_id"], "org_id": "org_First", "n": it.machines });
                ok(json!({ "access_token": signed(&claims), "expires_in": 3600, "token_type": "bearer" }))
            }
            _ if form.contains_key("client_secret") => panic!("a person's sign-in has no secret"),
            "/.well-known/oauth-client/arbol-cli" => ok(json!({
                "client_id": CLIENT, "issuer": ISSUER, "application_type": "native", "token_endpoint_auth_method": "none",
                "grant_types": ["urn:ietf:params:oauth:grant-type:device_code", "refresh_token"],
            })),
            "/user_management/authorize/device" => ok(json!({
                "user_code": "FIXT-URE1", "device_code": "private-fixture", "expires_in": 30, "interval": 0.001,
                "verification_uri": "https://auth.example.com/device",
                "verification_uri_complete": "https://auth.example.com/device?user_code=FIXT-URE1",
            })),
            "/sso/jwks/client_env" if it.keys_down => answer(503, &[], ""),
            "/sso/jwks/client_env" => ok(jwks()),
            "/user_management/sessions/logout" => {
                it.ended.push(sent.url.split("session_id=").nth(1).unwrap().into());
                answer(302, &[("location", "https://getarbol.com")], "")
            }
            "/user_management/authenticate" => {
                let mut organization = it.organization.clone();
                if form["grant_type"] == "refresh_token" {
                    organization = form["organization_id"].clone();
                    it.renewals.push(organization.clone());
                    match it.refuse {
                        Some(code) => return refused(code),
                        None if organization == it.strict => return refused("sso_required"),
                        None if !it.organizations.contains(&organization.as_str()) => {
                            return refused("not_a_member");
                        }
                        None => {}
                    }
                    if it.lose > 0 {
                        it.lose -= 1;
                        return Err(Lost::Unknown("the answer was lost".into()));
                    }
                } else if let Some(code) = it.poll_error {
                    return refused(code);
                } else if it.pending > 0 {
                    it.pending -= 1;
                    return refused("authorization_pending");
                }
                let seconds = now() / 1000;
                let mut claims = json!({
                    "iss": ISSUER, "sub": "user_fixture", "sid": format!("session_{}", it.ended.len()),
                    "org_id": organization, "client_id": CLIENT, "permissions": ["saman:conversations:read"],
                    "iat": seconds, "exp": seconds + 300,
                });
                for (name, value) in it.claims.as_object().unwrap() {
                    claims[name] = value.clone();
                }
                let mut token = signed(&claims);
                if it.forge {
                    let (signed, signature) = token.rsplit_once('.').unwrap();
                    let other = if signature.starts_with('A') { 'B' } else { 'A' };
                    token = format!("{signed}.{other}{}", &signature[1..]);
                }
                let user = json!({ "id": "user_fixture", "email": "ana@example.com", "first_name": it.first_name, "last_name": "Paz" });
                let refresh = format!("refresh-{}", it.renewals.len());
                ok(json!({ "access_token": token, "refresh_token": refresh, "user": user }))
            }
            other => panic!("unexpected request to {other}"),
        }
    }
}

fn signing_in() -> (Machine, Rc<RefCell<WorkOs>>) {
    let state = Rc::new(RefCell::new(WorkOs {
        organization: "org_First".into(),
        organizations: vec!["org_First", "org_Second", "org_Third"],
        tells: true,
        claims: json!({}),
        first_name: "Ana",
        pending: 0,
        poll_error: None,
        lose: 0,
        refuse: None,
        strict: "",
        forge: false,
        keys_down: false,
        renewals: vec![],
        ended: vec![],
        machines: 0,
    }));
    (Machine::with(workos(&state)), state)
}

fn names(machine: &Machine) -> Vec<String> {
    machine.config().profiles.into_keys().collect()
}

/// The files that hold a credential.
fn sealed(machine: &Machine) -> usize {
    let files = fs::read_dir(machine.folder().join("credentials")).unwrap();
    files.filter(|file| file.as_ref().unwrap().path().extension().is_some_and(|kind| kind == "json")).count()
}

/// The organization a command acted in.
fn acted(machine: &Machine, options: &str) -> Value {
    machine.run(&format!("caoba appointments list --json {options}")).json()["data"][0]["id"].clone()
}

#[test]
fn one_login_reaches_every_organization() {
    let (machine, workos) = signing_in();
    workos.borrow_mut().pending = 2;
    let login = machine.run("login --no-open");
    assert_eq!(login.code, 0, "{login:?}");
    assert!(login.err.contains("FIXT-URE1") && !login.err.contains("private-fixture"));
    for text in
        ["Logged in Clínica First", "clinica-first (current)", "Ana Paz <ana@example.com>", "arbol switch"]
    {
        assert!(login.err.contains(text), "{text}: {login:?}");
    }
    assert_eq!(names(&machine), ["clinica-first", "clinica-second", "clinica-third"]);
    assert_eq!(sealed(&machine), 1);
    // Another organization takes a new token of the same session, once, and no browser.
    let before = workos.borrow().renewals.len();
    let switched = machine.args(&["switch", "clinica second"]);
    assert!(
        switched.err.contains("Switched Clínica Second") && switched.out == "clinica-second\n",
        "{switched:?}"
    );
    assert_eq!(acted(&machine, ""), "org_Second");
    assert_eq!(acted(&machine, "--organization org_Third"), "org_Third");
    for option in ["", "--profile clinica-first", "--organization org_Third"] {
        acted(&machine, option);
    }
    assert_eq!(workos.borrow().renewals[before..], ["org_Second", "org_Third"]);
    assert_eq!(machine.sent().iter().filter(|sent| sent.path().ends_with("/device")).count(), 1);
    let who = machine.run("whoami --json").json();
    let organization = json!({ "id": "org_Second", "name": "Clínica Second", "timeZone": "America/Bogota" });
    assert_eq!((&who["organization"], &who["credential"]), (&organization, &json!("person")));
}

#[test]
fn a_browser_opens_only_for_a_person_at_this_machine() {
    let page = "https://auth.example.com/device?user_code=FIXT-URE1";
    let opened = |place: At, command: &str, variable: Option<&str>| {
        let (machine, _) = signing_in();
        if let Some(name) = variable {
            machine.set(name, "1");
        }
        let login = machine.at(place).run(command);
        assert_eq!(login.code, 0, "{login:?}");
        assert!(login.err.contains("FIXT-URE1") && !login.err.contains("Couldn't open"), "{login:?}");
        machine.opened.take()
    };
    assert_eq!(opened(At::Terminal, "login", None), [page]);
    let nobody = [(At::Terminal, "login --no-open", None), (At::Terminal, "login", Some("SSH_CONNECTION"))];
    for (place, command, variable) in nobody.into_iter().chain([(At::Script, "login", None)]) {
        assert!(opened(place, command, variable).is_empty(), "{command} {variable:?}");
    }
    let (machine, _) = signing_in();
    machine.browser.set(false);
    let login = machine.at(At::Terminal).run("login");
    assert!(login.code == 0 && login.err.contains("Couldn't open a browser."), "{login:?}");
}

#[test]
fn debug_says_every_request_of_a_login_and_nothing_it_carries() {
    let (machine, _) = signing_in();
    let login = machine.run("login --no-open --debug");
    assert_eq!(login.code, 0, "{login:?}");
    let said: Vec<&str> = login.err.lines().filter(|line| line.starts_with("debug: ")).collect();
    for request in [
        "debug: GET uva.getarbol.com/.well-known/oauth-client/arbol-cli",
        "debug: POST api.workos.com/user_management/authorize/device",
        "debug: POST api.workos.com/user_management/authenticate",
    ] {
        assert!(said.contains(&request), "{request}: {said:#?}");
    }
    // One line for what is sent and one for its answer.
    assert_eq!(said.len(), 2 * machine.sent().len());
    for secret in ["private-fixture", "refresh-", "eyJ", CLIENT] {
        assert!(!said.join("\n").contains(secret), "{secret}: {said:#?}");
    }
}

#[test]
fn a_new_login_renews_the_old_one_and_follows_the_organizations() {
    let (machine, workos) = signing_in();
    assert_eq!(machine.run("login").code, 0);
    assert_eq!(machine.run("profiles rename clinica-second mine").code, 0);
    // Of the three, one was left and another joined since. The names somebody chose stay.
    workos.borrow_mut().organizations = vec!["org_First", "org_Second", "org_Fourth"];
    workos.borrow_mut().organization = "org_Second".into();
    assert_eq!(machine.run("login").code, 0);
    assert_eq!(names(&machine), ["clinica-first", "clinica-fourth", "mine"]);
    assert_eq!(machine.config().current.as_deref(), Some("mine"));
    assert_eq!((workos.borrow().ended.as_slice(), sealed(&machine)), (&["session_0".to_string()][..], 1));
    // One joined after the login is found by its name, by whoever names it.
    workos.borrow_mut().organizations.push("org_Fifth");
    let named = ["caoba", "appointments", "list", "--json", "--organization", "Clínica Fifth"];
    assert_eq!(machine.args(&named).json()["data"][0]["id"], "org_Fifth");
    assert!(names(&machine).contains(&"clinica-fifth".to_string()));
    let missing = machine.run("caoba appointments list --organization org_Never --json").failure();
    assert_eq!(missing["reason"], "organization_not_found");
    // When WorkOS does not say which they are, a login keeps the ones it knew.
    workos.borrow_mut().tells = false;
    assert_eq!(machine.run("login --profile mine").code, 0);
    assert_eq!(names(&machine).len(), 4);
    // The name of a profile that is another place is refused, before anybody approves anything.
    let before = machine.sent().len();
    let refused = machine.run("login --profile mine --environment staging --json");
    assert_eq!((refused.code, machine.sent().len()), (1, before));
    // A new name for the same place renames it.
    assert_eq!(machine.run("login --organization org_First --profile first").code, 0);
    assert!(names(&machine).contains(&"first".to_string()) && names(&machine).len() == 4);
}

#[test]
fn a_login_can_ask_for_its_organization() {
    let (machine, workos) = signing_in();
    for wanted in ["org_Second", "clinica-second", "Clínica Second"] {
        assert_eq!(machine.args(&["login", "--organization", wanted]).code, 0, "{wanted}");
        assert_eq!(machine.config().current.as_deref(), Some("clinica-second"));
    }
    // One they are not in is refused, and that session ends.
    let ended = workos.borrow().ended.len();
    for wanted in ["Clínica Tenth", "org_Tenth"] {
        let refused = machine.args(&["login", "--organization", wanted]);
        assert_eq!(refused.code, 1, "{refused:?}");
    }
    assert_eq!(workos.borrow().ended.len(), ended + 2);
    assert_eq!(machine.config().profiles.len(), 3);
    // A browser in no organization leaves the choice to the person.
    workos.borrow_mut().claims = json!({ "org_id": null });
    assert_eq!(machine.run("login").code, 1);
}

#[test]
fn an_organization_that_asks_for_more_stops_nobody_in_the_others() {
    let (machine, workos) = signing_in();
    workos.borrow_mut().strict = "org_Second";
    assert_eq!(machine.run("login").code, 0);
    let refused = machine.run("caoba appointments list --profile clinica-second --json").failure();
    assert_eq!(refused["message"], "Clínica Second asks for a sign-in of its own.");
    assert_eq!(refused["next"][0]["command"], "arbol login --organization org_Second");
    assert_eq!(acted(&machine, ""), "org_First");
    assert!(machine.config().profiles.values().all(|profile| !profile.expired));
    // One the person was taken out of is only that one.
    workos.borrow_mut().organizations.pop();
    assert_eq!(machine.run("switch clinica-third --json").reason(), "login_required");
    assert!(machine.config().profiles["clinica-third"].expired);
    assert_eq!(acted(&machine, ""), "org_First");
}

#[test]
fn a_person_whose_login_ended_logs_in_right_there_and_goes_on() {
    let (machine, workos) = signing_in();
    assert_eq!(machine.run("login").code, 0);
    let expire = || {
        let credential = machine.config().profiles["clinica-first"].credential.clone();
        let mut session = machine.vault().read(&credential).unwrap().unwrap();
        session.access.clear();
        machine.vault().write(&credential, &session).unwrap();
    };
    expire();
    workos.borrow_mut().refuse = Some("invalid_grant");
    let list = "caoba appointments list";
    // Looking for an organization asks it once, whatever organizations it reached.
    assert_eq!(
        machine.run(&format!("{list} --organization nobody --json")).reason(),
        "organization_not_found"
    );
    assert_eq!(workos.borrow().renewals.len(), 1);
    assert_eq!(machine.run(&format!("{list} --json")).reason(), "login_required");
    // The session is one: it ended for every organization.
    assert!(machine.config().profiles.values().all(|profile| profile.expired));
    // Known to have ended, nobody asks WorkOS again for each of them.
    let before = workos.borrow().renewals.len();
    assert_eq!(
        machine.run(&format!("{list} --organization nobody --json")).reason(),
        "organization_not_found"
    );
    assert_eq!(workos.borrow().renewals.len(), before);
    workos.borrow_mut().refuse = None;
    let again = machine.at(At::Terminal).set("NO_COLOR", "1").run(list);
    assert_eq!(again.code, 0, "{again:?}");
    assert!(again.err.contains("Your login expired.") && again.err.contains("FIXT-URE1"), "{again:?}");
    assert!(again.out.contains("org_First"));
    assert!(machine.config().profiles.values().all(|profile| !profile.expired));
}

#[test]
fn an_agents_login_leaves_the_current_profile_as_it_was() {
    let (machine, workos) = signing_in();
    machine.set("CLAUDECODE", "1");
    assert_eq!(machine.run("login").code, 0);
    assert_eq!(machine.config().current.as_deref(), Some("clinica-first"));
    workos.borrow_mut().organization = "org_Second".into();
    let second = machine.run("login");
    assert!(second.code == 0 && second.err.contains("clinica-second\n"), "{second:?}");
    assert_eq!(machine.config().current.as_deref(), Some("clinica-first"));
    // The person has several organizations, whichever were used here: the agent names one.
    assert_eq!(machine.run("caoba appointments list --json").reason(), "missing_organization");
    // A program cannot approve one: it is told what a person runs.
    let failure = machine.run("login --json").failure();
    assert_eq!(
        (&failure["reason"], &failure["userActionRequired"]),
        (&json!("login_required"), &json!(true))
    );
}

#[test]
fn a_logout_ends_the_login_and_all_it_reached() {
    let (machine, workos) = signing_in();
    assert_eq!(machine.run("logout --json").reason(), "login_required");
    assert_eq!(machine.run("login").code, 0);
    machine.typing("sk_synthetic\n");
    assert_eq!(machine.run("login --api-key-stdin --json").code, 0);
    let out = machine.run("logout --profile clinica-first --json").json();
    let person = json!(["clinica-first", "clinica-second", "clinica-third"]);
    assert_eq!((&out["profiles"], &out["current"]), (&person, &json!("clinica-key-key")));
    assert_eq!((workos.borrow().ended.as_slice(), sealed(&machine)), (&["session_0".to_string()][..], 1));
    assert_eq!(machine.run("logout --all --json").json()["current"], json!(null));
    assert!(machine.config().profiles.is_empty() && sealed(&machine) == 0);
}

#[test]
fn a_key_in_a_file_is_said_at_every_login_and_ends_with_the_last_one() {
    let (machine, _) = signing_in();
    let key_login = |options: &str| {
        let ran = machine.typing("sk_synthetic").run(&format!("login --api-key-stdin --json {options}"));
        ran.json()["warnings"][0]["reason"].clone()
    };
    assert_eq!(key_login("--insecure-storage"), "insecure_storage");
    let person = machine.run("login");
    assert!(person.err.contains("not in the system's credential store"), "{person:?}");
    // With another login left, its key is still the one in the file.
    assert_eq!(machine.run("logout --profile clinica-first").code, 0);
    assert_eq!((key_login(""), machine.keys.created.get()), (json!("insecure_storage"), 0));
    assert_eq!(machine.run("logout --all").code, 0);
    assert_eq!((key_login(""), machine.keys.created.get()), (json!(null), 1));
    assert_eq!(acted(&machine, ""), "org_Key");
    // The old file does not take over while a login has its key in the system's store.
    let refused = machine.run("login --insecure-storage");
    assert!(refused.code != 0 && refused.err.contains("logout --all"), "{refused:?}");
    assert_eq!(acted(&machine, ""), "org_Key");
}

#[test]
fn a_logout_during_a_login_leaves_the_new_one_its_key() {
    let (machine, workos) = signing_in();
    machine.typing("sk_synthetic");
    assert_eq!(machine.run("login --api-key-stdin --insecure-storage").code, 0);
    // What a logout leaves in the configuration, while the person is still in the browser.
    let path = machine.folder().join("config.json");
    let mut answers = self::workos(&workos);
    machine.answers(move |sent| {
        if sent.path() == "/user_management/authenticate" {
            fs::write(&path, r#"{"version":1,"current":null}"#).unwrap();
        }
        answers(sent)
    });
    assert_eq!(machine.run("login").code, 0);
    assert!(machine.config().insecure_storage);
    assert_eq!(acted(&machine, ""), "org_First");
}

#[test]
fn whoami_can_ask_whether_the_session_goes_on() {
    let (machine, workos) = signing_in();
    assert_eq!(machine.run("login").code, 0);
    let checked = machine.run("whoami --check --json").json();
    assert_eq!(
        (&checked["permissions"], workos.borrow().renewals.len()),
        (&json!(["saman:conversations:read"]), 1)
    );
    workos.borrow_mut().refuse = Some("invalid_grant");
    assert_eq!(machine.run("whoami --check --json").reason(), "login_required");
    // Known to have ended, it is said without asking again.
    let who = machine.run("whoami --json").json();
    assert_eq!((&who["status"], workos.borrow().renewals.len()), (&json!("expired"), 2));
    let shown = machine.at(At::Terminal).set("NO_COLOR", "1").run("whoami");
    assert!(
        shown.out.contains("Expired") && shown.err.contains("arbol login --profile clinica-first"),
        "{shown:?}"
    );
}

#[test]
fn a_persons_name_is_never_more_than_a_name() {
    let (machine, workos) = signing_in();
    workos.borrow_mut().first_name = "Ana\u{1b}[2J\nOrganization    Other";
    machine.at(At::Terminal);
    let login = machine.run("login --no-open").err;
    let who = machine.run("whoami").out;
    for said in [login, who] {
        assert!(said.contains("Ana[2J\\nOrganization    Other Paz <ana@example.com>"), "{said:?}");
    }
}

// ------------------------------------------------------------------------------------------------- machines

#[test]
fn an_application_logs_in_with_its_secret_and_renews_itself() {
    let (machine, workos) = signing_in();
    let login = "login --client-id client_01MACHINE --client-secret-stdin --json";
    let kept = machine.typing("machine-secret\n").run(login).json();
    assert_eq!(
        (&kept["profile"]["name"], &kept["outcome"]),
        (&json!("clinica-first-app"), &json!("logged_in"))
    );
    assert_eq!(kept["profile"]["credential"], "machine");
    assert_eq!(kept["profile"]["clientId"], "client_01MACHINE");
    assert_eq!((acted(&machine, ""), acted(&machine, "")), (json!("org_First"), json!("org_First")));
    assert_eq!(workos.borrow().machines, 1, "its token serves while it lasts");
    let credential = machine.config().profiles["clinica-first-app"].credential.clone();
    let mut secret = machine.vault().read(&credential).unwrap().unwrap();
    secret.access.clear();
    machine.vault().write(&credential, &secret).unwrap();
    assert_eq!((acted(&machine, ""), workos.borrow().machines), (json!("org_First"), 2));
    let file = machine.folder().join(format!("credentials/{credential}.json"));
    assert!(!fs::read_to_string(file).unwrap().contains("machine-secret"));
    // A wrong secret keeps nothing.
    let wrong = machine.typing("other\n").run(login).failure();
    assert_eq!(wrong["reason"], "invalid_credential");
    assert_eq!(machine.config().profiles.len(), 1);
    assert_eq!(machine.run("login --client-id client_01MACHINE --json").reason(), "missing_input");
}

#[test]
fn a_variable_holds_an_application_or_a_key_and_saves_nothing() {
    let (machine, workos) = signing_in();
    machine.set("ARBOL_CLIENT_ID", "client_01MACHINE");
    assert_eq!(machine.run("whoami --json").reason(), "invalid_environment");
    machine.set("ARBOL_CLIENT_SECRET", "machine-secret");
    assert_eq!(acted(&machine, ""), "org_First");
    let who = machine.run("whoami --json").json();
    assert_eq!(
        (&who["credential"], &who["clientId"], &who["organization"]["id"], &who["source"]),
        (&json!("machine"), &json!("client_01MACHINE"), &json!("org_First"), &json!("ARBOL_CLIENT_ID"))
    );
    assert_eq!(machine.run("caoba appointments list --organization org_First --json").code, 2);
    machine.set("ARBOL_API_KEY", "sk_synthetic");
    assert_eq!(machine.run("whoami --json").reason(), "invalid_arguments");
    machine.unset("ARBOL_CLIENT_ID").unset("ARBOL_CLIENT_SECRET");
    assert_eq!(machine.run("whoami --json").json()["organization"]["id"], "org_Key");
    assert!(machine.config().profiles.is_empty());
    assert_eq!(workos.borrow().machines, 2);
}

#[test]
fn an_api_key_is_kept_as_a_profile_like_any_other() {
    let (machine, _) = signing_in();
    let kept = machine.typing("sk_first\n").run("login --api-key-stdin --profile bot --json").json();
    assert_eq!(kept["profile"]["organization"]["name"], "Clínica Key");
    assert_eq!(acted(&machine, "--profile bot"), "org_Key");
    assert_eq!(machine.sent().pop().unwrap().headers["authorization"], "Bearer sk_first");
    // Another key in its place, and one that is refused.
    assert_eq!(machine.typing("sk_second").run("login --api-key-stdin --profile bot --json").code, 0);
    acted(&machine, "");
    assert_eq!(machine.sent().pop().unwrap().headers["authorization"], "Bearer sk_second");
    assert_eq!((names(&machine), sealed(&machine)), (vec!["bot".to_string()], 1));
    assert_eq!(machine.typing("revoked").run("login --api-key-stdin --json").reason(), "invalid_credential");
    assert_eq!(machine.run("login --profile bot --no-open").code, 1, "a person is not that key");
    let shown = machine.at(At::Terminal).set("NO_COLOR", "1").run("profiles").out;
    assert!(shown.contains("API key"), "{shown}");
}

#[test]
fn only_a_direct_session_for_this_cli_is_kept() {
    let (machine, workos) = signing_in();
    for claims in [
        json!({ "client_id": "client_another" }),
        json!({ "aud": "client_other" }),
        json!({ "sub": "machine" }),
        json!({ "act": {} }),
        json!({ "impersonator": {} }),
        json!({ "sid": "" }),
        json!({ "permissions": [false] }),
        json!({ "iat": now() / 1000 + 3_600, "exp": now() / 1000 + 7_200 }),
        json!({ "exp": 1 }),
        json!({ "iss": "https://other.invalid" }),
    ] {
        workos.borrow_mut().claims = claims.clone();
        let ran = machine.run("login");
        assert_eq!(ran.code, 1, "{claims}");
        assert!(!ran.err.contains("client_another") && !ran.err.contains("other.invalid"), "{ran:?}");
    }
    // What is wrong with it is named.
    for (claims, cause) in [
        (json!({ "iss": "https://other.invalid" }), "Another issuer gave it"),
        (json!({ "sid": "" }), "sid"),
        (json!({ "act": {} }), "impersonator"),
    ] {
        workos.borrow_mut().claims = claims;
        let ran = machine.run("login");
        assert!(ran.err.contains(cause), "{cause}: {ran:?}");
    }
    // One of another time is of a machine whose clock is wrong, and says so.
    workos.borrow_mut().claims = json!({ "exp": 1 });
    assert!(machine.run("login").err.contains("clock"));
    // Whoever may do nothing there still logs in: the API says what they may not do.
    workos.borrow_mut().claims = json!({ "permissions": null });
    assert_eq!((machine.run("login").code, machine.run("logout --all").code), (0, 0));
    workos.borrow_mut().claims = json!({});
    workos.borrow_mut().forge = true;
    assert!(
        machine.run("login").err.contains("signature is not WorkOS's. It does not match the published key")
    );
    workos.borrow_mut().forge = false;
    for (code, message) in [("access_denied", "denied"), ("expired_token", "expired")] {
        workos.borrow_mut().poll_error = Some(code);
        assert!(machine.run("login").err.contains(message));
    }
    assert!(machine.config().profiles.is_empty() && sealed(&machine) == 0);
}

#[test]
fn a_lost_renewal_never_leaves_a_profile_stuck() {
    let (machine, workos) = signing_in();
    machine.logged_in("clinic", "First");
    let vault = machine.vault();
    let expire = |renewing: bool| {
        vault.write("production-login", &Secret { secret: "kept".into(), renewing, ..session() }).unwrap();
    };
    let kept = || vault.read("production-login").unwrap().unwrap();
    let read = || machine.run("saman agents list --json");
    // Lost once, it is sent again at once.
    workos.borrow_mut().lose = 1;
    expire(false);
    assert_eq!(read().code, 0);
    assert_eq!(workos.borrow().renewals.len(), 2);
    // Lost every time, or its signature unverifiable: the session keeps its token and its mark.
    for keys_down in [false, true] {
        workos.borrow_mut().lose = if keys_down { 0 } else { u32::MAX };
        workos.borrow_mut().keys_down = keys_down;
        expire(false);
        let failure = read().failure();
        assert_eq!((&failure["reason"], &failure["retryable"]), (&json!("network_error"), &json!(true)));
        // An answer that came and could not be checked carried the session's newest token: it is the one to send next.
        let newest =
            if keys_down { format!("refresh-{}", workos.borrow().renewals.len()) } else { "kept".into() };
        assert!(kept().secret == newest && kept().renewing);
    }
    workos.borrow_mut().lose = 0;
    workos.borrow_mut().keys_down = false;
    // The page of a proxy or a firewall is not WorkOS's word, and neither is half an answer.
    for (status, page) in [(200, "<html>"), (200, "{\"access"), (302, ""), (403, "<html>"), (404, "")] {
        machine.answers(move |_| answer(status, &[], page));
        expire(false);
        let failure = read().failure();
        assert_eq!(failure["reason"], "network_error", "{status}");
        assert!(failure["data"]["cause"].as_str().unwrap().starts_with("WorkOS answered"), "{failure}");
        assert!(kept().secret == "kept" && kept().renewing && !machine.config().profiles["clinic"].expired);
    }
    machine.answers(self::workos(&workos));
    assert_eq!((read().code, kept().renewing), (0, false));
    // A marked one is renewed before anything else, even with a token that is still good.
    machine.logged_in("clinic", "First");
    vault.write("production-login", &Secret { renewing: true, ..kept() }).unwrap();
    let before = workos.borrow().renewals.len();
    assert_eq!(read().code, 0);
    assert_eq!((kept().renewing, workos.borrow().renewals.len()), (false, before + 1));
    // A renewal that answers another user or organization is final.
    for change in [json!({ "sub": "user_other" }), json!({ "org_id": "org_Other" })] {
        workos.borrow_mut().claims = change;
        machine.logged_in("clinic", "First");
        expire(false);
        assert_eq!(read().reason(), "login_required");
        assert!(machine.config().profiles["clinic"].expired);
    }
}

#[test]
fn a_token_that_is_still_good_needs_nothing_written() {
    let (machine, workos) = signing_in();
    machine.typing("machine-secret");
    assert_eq!(machine.run("login --client-id client_01MACHINE --client-secret-stdin").code, 0);
    machine.logged_in("clinic", "First");
    // A folder in the place of each lock: nobody can open it to write, whoever runs this.
    let locks = machine.config().profiles.into_values().map(|profile| format!("{}.lock", profile.credential));
    let locks: Vec<_> = locks.map(|lock| machine.folder().join("credentials").join(lock)).collect();
    for lock in &locks {
        let _ = fs::remove_file(lock);
        fs::create_dir(lock).unwrap();
    }
    for profile in ["clinic", "clinica-first-app"] {
        let ran = machine.run(&format!("caoba appointments list --profile {profile} --json"));
        assert_eq!(ran.code, 0, "{ran:?}");
    }
    assert_eq!((locks.len(), workos.borrow().machines, workos.borrow().renewals.len()), (2, 1, 0));
    // One that ended is renewed, and what cannot be written is said by its name.
    machine.vault().write("production-login", &session()).unwrap();
    let failure = machine.run("caoba appointments list --profile clinic --json").failure();
    assert!(failure["message"].as_str().unwrap().contains("production-login.lock"), "{failure}");
}

#[test]
fn the_sign_in_of_production_is_only_for_its_api() {
    let offers = |issuer: &'static str| {
        move |_: &Sent| {
            ok(json!({
                "client_id": CLIENT, "issuer": issuer, "application_type": "native", "token_endpoint_auth_method": "none",
                "grant_types": ["urn:ietf:params:oauth:grant-type:device_code", "refresh_token"],
            }))
        }
    };
    let production = "https://mango.getarbol.com/user_management/client_01ENVIRONMENT";
    let machine = Machine::with(offers(production));
    let add = "environments add staging https://elsewhere.example.com --json";
    assert_eq!(machine.run(add).reason(), "login_failed");
    assert!(machine.config().environments.is_empty());
    // Nor may one that was added with a sign-in of its own offer it later: no code is asked for.
    assert_eq!(machine.answers(offers(ISSUER)).run(add).code, 0);
    machine.answers(offers(production));
    let before = machine.sent().len();
    assert!(machine.run("login --environment staging").err.contains("production's sign-in"));
    assert_eq!(machine.sent().len(), before + 1);
    // Production itself does.
    assert!(discover(&machine.context(&[]).0, API).is_ok());
}

#[test]
fn only_workos_is_trusted_to_sign_in() {
    let good = "https://mango.getarbol.com/user_management/client_01ENVIRONMENT";
    assert!(endpoints_of(good).is_some() && endpoints_of(ISSUER).is_some());
    for issuer in [
        "https://mango.getarbol.com.example.org/user_management/client_01ENVIRONMENT",
        "https://auth.getarbol.com",
        "http://mango.getarbol.com/user_management/client_01ENVIRONMENT",
        "https://user@mango.getarbol.com/user_management/client_01ENVIRONMENT",
        "https://mango.getarbol.com/user_management/client_01ENVIRONMENT?x=1",
        "https://mango.getarbol.com/user_management/client_01ENVIRONMENT/",
    ] {
        assert!(endpoints_of(issuer).is_none(), "{issuer}");
    }
    let grants = json!(["urn:ietf:params:oauth:grant-type:device_code", "refresh_token"]);
    let client = json!({
        "client_id": CLIENT, "issuer": good, "application_type": "native", "grant_types": grants,
        "token_endpoint_auth_method": "none",
    });
    for (field, value) in [
        ("issuer", json!("https://auth.getarbol.com")),
        ("client_id", json!("cliClient01")),
        ("client_secret", json!("synthetic")),
        ("application_type", json!("web")),
        ("token_endpoint_auth_method", json!("client_secret_basic")),
        ("grant_types", json!(["refresh_token"])),
        ("grant_types", json!([grants[0], grants[1], "client_credentials"])),
    ] {
        let mut changed = client.clone();
        changed[field] = value;
        let machine = Machine::with(move |_| ok(changed.clone()));
        assert_eq!(machine.run("login").code, 1, "{field}");
        assert_eq!(machine.sent().len(), 1, "{field}: no code was asked for");
    }
    // An application's secret only goes to Arbol's server, or to one WorkOS hosts.
    for (server, good) in [
        ("https://auth.getarbol.com", true),
        ("https://staging-1.authkit.app", true),
        ("https://auth.getarbol.com.example.org", false),
        ("https://a.example.org/.authkit.app", false),
        ("http://staging-1.authkit.app", false),
    ] {
        let machine = Machine::with(move |sent| match sent.path().as_str() {
            "/.well-known/oauth-protected-resource" => ok(json!({ "authorization_servers": [server] })),
            _ => answer(401, &[], "{}"),
        });
        machine.set("ARBOL_CLIENT_ID", "client_1").set("ARBOL_CLIENT_SECRET", "secret-1");
        assert_eq!(machine.run("whoami --json").code, 1, "{server}");
        let asked = machine.sent().iter().any(|sent| sent.path() == "/oauth2/token");
        assert_eq!(asked, good, "{server}");
    }
}
