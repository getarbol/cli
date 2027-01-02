//! Who and where a command acts: profiles, environments, and what an agent may assume.

use super::*;

fn used(ran: &Ran) -> String {
    ran.json()["data"][0]["id"].as_str().unwrap().trim_start_matches("token-").into()
}

/// Two clinics, the first one current.
fn two_clinics() -> Machine {
    let machine = Machine::with(whose);
    machine.logged_in("first", "A").logged_in("second", "B");
    machine
}

const LIST: &str = "caoba appointments list --json";

#[test]
fn whoami_says_where_every_command_acts_and_why() {
    let machine = Machine::new();
    let nobody = machine.run("whoami --json").failure();
    assert_eq!(
        (&nobody["reason"], &nobody["next"][0]["command"]),
        (&json!("login_required"), &json!("arbol login"))
    );
    machine.logged_in("first", "A").logged_in("second", "B");
    let who = machine.run("whoami --json").json();
    assert_eq!(
        who,
        json!({
            "name": "first", "current": true, "environment": { "name": "production", "api": API },
            "organization": { "id": "org_A", "name": "Clinic A", "timeZone": "America/Bogota" },
            "user": { "id": "user_fixture", "email": "ana@example.com", "name": "Ana Paz" },
            "status": "active", "credential": "person", "source": "current",
        })
    );
    let shown = machine.at(At::Terminal).run("whoami").out;
    for text in
        ["first (current)", "Ana Paz <ana@example.com>", "Clinic A (org_A)", "Production (https://uva"]
    {
        assert!(shown.contains(text), "{text}: {shown}");
    }
    let shown = machine.set("ARBOL_PROFILE", "second").run("whoami").out;
    assert!(shown.contains("second (from ARBOL_PROFILE)") && shown.contains("Clinic B"), "{shown}");
    assert!(machine.run("whoami --profile first").out.contains("Clinic A"));
}

#[test]
fn whoami_asks_the_api_when_only_it_knows() {
    let machine = Machine::with(|sent| {
        match sent.path().as_str() {
            "/v1/saman/session" => {
                ok(json!({ "actorId": "key_1", "organizationId": "org_Key", "permissions": ["a:b:read"] }))
            }
            // Its key may not read what the organization is called.
            _ => answer(403, &[], ""),
        }
    });
    machine.set("ARBOL_API_KEY", "sk_synthetic");
    let who = machine.run("whoami --json").json();
    assert_eq!((&who["organization"]["id"], &who["credential"]), (&json!("org_Key"), &json!("api_key")));
    assert_eq!((&who["permissions"], &who["source"]), (&json!(["a:b:read"]), &json!("ARBOL_API_KEY")));
    machine.answers(|_| ok(json!({ "organizationId": "org_Key", "permissions": ["a\u{9b}2J"] })));
    assert!(machine.run("whoami").out.contains("Permissions     a2J\n"));
    machine.answers(|_| answer(401, &[], ""));
    assert_eq!(machine.run("whoami --json").reason(), "invalid_credential");
    machine.answers(|_| Err(Lost::Unsent("The connection was refused".into())));
    assert_eq!(machine.run("whoami --json").reason(), "network_error");
}

#[test]
fn profiles_are_easy_to_see_and_to_change() {
    let machine = two_clinics();
    machine.set("NO_COLOR", "1").at(At::Terminal);
    let shown = machine.run("profiles").out;
    let rows: Vec<Vec<&str>> = shown
        .lines()
        .map(|line| line.split("  ").map(str::trim).filter(|cell| !cell.is_empty()).collect())
        .collect();
    assert_eq!(rows[0], ["Current", "Profile", "Organization", "Login", "Environment", "Status"]);
    assert_eq!(rows[1], ["*", "first", "Clinic A", "ana@example.com", "Production", "Active"]);
    assert_eq!(rows[2], ["second", "Clinic B", "ana@example.com", "Production", "Active"]);
    assert_eq!(machine.run("profile ls").out, shown);
    // A choice is a number for a screen reader, and Enter keeps the current one.
    machine.set("ARBOL_ACCESSIBLE", "1");
    let asked = machine.typing("2\n").run("switch");
    assert!(asked.err.contains("1. Clinic A (default)"), "{asked:?}");
    assert!(asked.err.contains("Switched Clinic B"));
    assert_eq!(machine.typing("cancel\n").run("switch").code, 130);
    assert_eq!(machine.typing("9\n").run("switch").code, 2);
    machine.at(At::Script);
    let again = machine.run("switch second --json").json();
    assert_eq!((&again["outcome"], &again["profile"]["name"]), (&json!("unchanged"), &json!("second")));
    assert_eq!(machine.run("switch first").out, "first\n");
    assert_eq!(machine.run("switch --json").reason(), "missing_input");
    let unknown = machine.run("switch nobody --json").failure();
    assert_eq!(
        (&unknown["reason"], &unknown["data"]["profiles"]),
        (&json!("organization_not_found"), &json!(["first", "second"]))
    );
    assert_eq!(machine.run("switch b --json").failure()["data"]["suggestion"], "Clinic B");
    let renamed = machine.run("profiles rename first main --json").json();
    assert_eq!((&renamed["profile"]["name"], &renamed["profile"]["current"]), (&json!("main"), &json!(true)));
    assert_eq!(machine.run("profiles rename main second --json").reason(), "conflict");
    assert_eq!(machine.run("profiles rename main Two\u{20}words --json").code, 2);
    let names: Vec<Value> = machine.run("profiles --json").json()["profiles"]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| p["name"].clone())
        .collect();
    assert_eq!(names, ["main", "second"]);
}

#[test]
fn a_profile_or_an_organization_can_be_named_for_one_command() {
    let machine = two_clinics();
    assert_eq!(used(&machine.run(LIST)), "A");
    assert_eq!(used(&machine.run(&format!("{LIST} --profile second"))), "B");
    assert_eq!(used(&machine.run(&format!("--organization org_B {LIST}"))), "B");
    assert_eq!(
        used(&machine.args(&["caoba", "appointments", "list", "--json", "--organization", "Clinic B"])),
        "B"
    );
    machine.set("ARBOL_ORGANIZATION", "org_B");
    assert_eq!(used(&machine.run(LIST)), "B");
    assert_eq!(used(&machine.run(&format!("{LIST} --organization org_A"))), "A");
    machine.unset("ARBOL_ORGANIZATION");
    // Two that disagree are an error, never a guess.
    assert_eq!(
        machine.run(&format!("{LIST} --profile first --organization org_B")).reason(),
        "invalid_arguments"
    );
    let missing = machine.run(&format!("{LIST} --organization org_Missing")).failure();
    assert_eq!(
        (&missing["reason"], &missing["userActionRequired"]),
        (&json!("organization_not_found"), &json!(true))
    );
    assert_eq!(missing["next"][0]["command"], "arbol login --organization org_Missing");
    // Part of a name, or one with a mistake, leads to the one it may be, and is never used for it.
    for wanted in ["b", "clinik b"] {
        let close =
            machine.args(&["caoba", "appointments", "list", "--organization", wanted, "--json"]).failure();
        assert_eq!(close["data"]["suggestion"], "Clinic B", "{close}");
        let next = "arbol caoba appointments list --organization \"Clinic B\" --json";
        assert_eq!(close["next"][0]["command"], next);
    }
    assert_eq!(machine.run(&format!("{LIST} --organization clinic")).reason(), "organization_not_found");
    assert_eq!(machine.run(&format!("{LIST} --profile nobody")).reason(), "profile_not_found");
    machine.logged_in("third", "B");
    assert_eq!(machine.run(&format!("{LIST} --organization org_B")).reason(), "ambiguous_profile");
}

#[test]
fn a_session_is_only_sent_to_the_environment_it_belongs_to() {
    let staging = "https://api.staging.example.com";
    let machine = Machine::with(whose);
    machine.logged_in("clinic", "A").logged_in_to("trial", "S", "staging", staging);
    let host = |line: &str| {
        machine.run(line).json();
        let url = machine.sent().pop().unwrap().url;
        url.split("/v1/").next().unwrap().to_string()
    };
    assert_eq!(host(LIST), API);
    assert_eq!(host(&format!("{LIST} --profile trial")), staging);
    // Nothing redirects a session: not even the environment's address changing.
    assert_eq!(machine.run(&format!("{LIST} --profile clinic -e staging")).code, 1);
    let (cx, ..) = machine.context(&[]);
    let elsewhere = |config: &mut Config| {
        config.environments.insert("staging".into(), "https://elsewhere.example.com".into());
        Ok(())
    };
    Config::change(&cx, elsewhere).unwrap();
    assert_eq!(machine.run(&format!("{LIST} --profile clinic -e staging")).reason(), "invalid_arguments");
    assert_eq!(host(&format!("{LIST} -e staging")), staging);
    machine.set("ARBOL_ENVIRONMENT", "staging");
    assert_eq!(host(LIST), staging);
    machine.set("ARBOL_API_KEY", "sk_synthetic");
    assert_eq!(host(LIST), "https://elsewhere.example.com");
    assert_eq!(machine.set("ARBOL_ENVIRONMENT", "nowhere").run(LIST).reason(), "environment_not_found");
}

#[test]
fn environments_are_added_by_address_and_removed_when_nobody_uses_them() {
    let machine = Machine::with(|sent| match sent.url.starts_with("https://api.staging.example.com/") {
        true => ok(json!({
            "client_id": CLIENT, "issuer": ISSUER, "application_type": "native", "token_endpoint_auth_method": "none",
            "grant_types": ["urn:ietf:params:oauth:grant-type:device_code", "refresh_token"],
        })),
        false => answer(404, &[], ""),
    });
    let add = "environments add staging https://api.staging.example.com --json";
    assert_eq!(machine.run(add).json()["outcome"], "added");
    assert_eq!(machine.run(add).json()["outcome"], "unchanged");
    assert_eq!(machine.run("environments add staging https://other.example.com --json").reason(), "conflict");
    // One nobody could log in to, or that is not an address, is not added.
    assert_eq!(machine.run("environments add broken https://other.example.com --json").code, 1);
    for address in
        ["http://api.example.com", "https://a.example.com/path", "https://u:p@a.example.com", "nothing"]
    {
        assert_eq!(machine.run(&format!("environments add bad {address} --json")).code, 2, "{address}");
    }
    let listed = machine.run("environments --json").json();
    assert_eq!(
        listed["environments"][0],
        json!({ "name": "production", "current": true, "api": API, "profiles": 0 })
    );
    assert_eq!(listed["environments"][1]["name"], "staging");
    machine.logged_in_to("trial", "S", "staging", "https://api.staging.example.com");
    assert_eq!(machine.run("environments remove staging --json").reason(), "conflict");
    assert_eq!(machine.run("environments remove production --json").reason(), "conflict");
    let (cx, ..) = machine.context(&[]);
    Config::change(&cx, |config| {
        config.profiles.clear();
        Ok(())
    })
    .unwrap();
    assert_eq!(machine.run("environments rm staging --json").json()["outcome"], "removed");
}

// ------------------------------------------------------------------------------------------------- agents

#[test]
fn an_agent_with_several_organizations_must_name_one() {
    let machine = two_clinics();
    for agent in ["CLAUDECODE", "CODEX_THREAD_ID", "CURSOR_AGENT", "GEMINI_CLI", "AI_AGENT"] {
        machine.set(agent, "1");
        let before = machine.sent().len();
        for line in [LIST, "caoba appointments list --dry-run --json", "whoami --json", "logout --json"] {
            let ran = machine.run(line);
            let failure = ran.failure();
            assert_eq!((ran.code, &failure["reason"]), (2, &json!("missing_organization")), "{line}");
            assert_eq!(
                (&failure["status"], &failure["userActionRequired"]),
                (&json!("action_required"), &json!(true))
            );
            // It is told which there are, and not which one the person uses.
            let profiles = failure["data"]["profiles"].as_array().unwrap();
            assert_eq!(profiles.len(), 2);
            assert_eq!(
                profiles[1]["organization"],
                json!({ "id": "org_B", "name": "Clinic B", "timeZone": "America/Bogota" })
            );
            assert!(!contains(&failure, "current"));
            let next = failure["next"][0]["command"].as_str().unwrap();
            assert!(next.ends_with("--organization <ORGANIZATION>"), "{next}");
        }
        // Nor does the list of them.
        assert!(!machine.run("profiles --json").out.contains("current"), "{agent}");
        assert!(machine.run("profiles").out.starts_with("Profile\t"), "{agent}");
        assert_eq!(machine.sent().len(), before, "{agent}: nothing was sent");
        assert_eq!(used(&machine.run(&format!("{LIST} --profile second"))), "B");
        assert_eq!(used(&machine.run(&format!("{LIST} --organization org_A"))), "A");
        machine.unset(agent);
    }
}

#[test]
fn an_agent_with_one_organization_needs_to_name_nothing() {
    let machine = Machine::with(whose);
    machine.set("CLAUDECODE", "1").logged_in("clinic", "A");
    assert_eq!(used(&machine.run(LIST)), "A");
    // The same organization for another person is still one place.
    machine.logged_in("other", "A");
    assert_eq!(used(&machine.run(LIST)), "A");
    machine.logged_in_to("trial", "A", "staging", "https://api.staging.example.com");
    assert_eq!(machine.run(LIST).reason(), "missing_organization");
}

#[test]
fn only_a_person_changes_the_current_profile() {
    let machine = two_clinics();
    machine.set("CLAUDECODE", "1");
    for line in ["switch second --json", "profiles switch second --json"] {
        let failure = machine.run(line).failure();
        assert_eq!(
            (&failure["reason"], &failure["userActionRequired"]),
            (&json!("person_required"), &json!(true))
        );
    }
    assert_eq!(machine.config().current.as_deref(), Some("first"));
    // A person in an agent's terminal can still answer for themselves.
    assert_eq!(machine.at(At::Terminal).run("switch second --non-interactive=false").code, 0);
    assert_eq!(machine.config().current.as_deref(), Some("second"));
}

// ----------------------------------------------------------------------------------------- on this machine

#[test]
fn a_login_is_sealed_private_and_bound_to_its_name() {
    let machine = Machine::with(whose);
    machine.logged_in("first", "A").logged_in_to("trial", "S", "staging", "https://api.staging.example.com");
    assert_eq!(machine.keys.created.get(), 1);
    let folder = machine.folder();
    let file = |name: &str| folder.join(format!("credentials/{name}-login.json"));
    assert!(!fs::read_to_string(file("production")).unwrap().contains("token-A"));
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = |path: PathBuf| fs::metadata(path).unwrap().permissions().mode() & 0o777;
        assert_eq!((mode(file("production")), mode(folder.join("credentials"))), (0o600, 0o700));
        assert_eq!((mode(folder.join("config.json")), mode(folder.clone())), (0o600, 0o700));
    }
    let config = fs::read_to_string(folder.join("config.json")).unwrap();
    assert!(!config.contains("token-") && !config.contains("refresh"));
    // One login passed off as another opens for nobody.
    fs::copy(file("production"), file("staging")).unwrap();
    assert_eq!(machine.run(&format!("{LIST} --profile trial")).reason(), "login_required");
    // A lost key is never replaced while there are logins to lose, and logging out of all starts again.
    machine.keys.key.replace(None);
    assert_eq!(machine.run(&format!("{LIST} --profile first")).reason(), "credential_store_unavailable");
    assert_eq!(machine.keys.created.get(), 1);
    assert_eq!(machine.run("logout --all --json").reason(), "unknown_outcome");
    assert!(machine.config().profiles.is_empty());
    fs::write(folder.join("config.json"), "{\"version\":9}").unwrap();
    let broken = machine.run("profiles --json").failure();
    assert!(broken["reason"] == "invalid_config" && contains(&broken["message"], "config.json"));
    // One that cannot be read at all is named too.
    fs::write(folder.join("config.json"), [0xff]).unwrap();
    let unread = machine.run("whoami --json").failure();
    assert!(unread["reason"] == "invalid_config" && contains(&unread["message"], "config.json"), "{unread}");
}

#[test]
fn a_configuration_that_cannot_be_read_says_where_and_not_what() {
    let machine = two_clinics();
    let path = machine.folder().join("config.json");
    for (text, cause) in [
        ("{\n  ana@example.com", "not JSON, at line 2"),
        (r#"{"version": "ana@example.com"}"#, "missing or wrong, at line 1"),
    ] {
        fs::write(&path, text).unwrap();
        let failure = machine.run("whoami --json").failure();
        assert_eq!(failure["reason"], "invalid_config");
        assert!(failure["data"]["cause"].as_str().unwrap().contains(cause), "{failure}");
        assert!(!contains(&failure, "ana@example.com"), "{failure}");
    }
}

#[test]
fn two_commands_at_once_keep_both_changes() {
    let machine = Machine::new();
    let folder = machine.folder();
    let writers: Vec<_> = (0..8)
        .map(|number| {
            let folder = folder.clone();
            std::thread::spawn(move || {
                let other = Machine::new();
                let (mut cx, ..) = other.context(&[]);
                cx.config = folder;
                let add = |config: &mut Config| {
                    config.environments.insert(format!("env-{number}"), "https://a.example.com".into());
                    Ok(())
                };
                Config::change(&cx, add).unwrap();
            })
        })
        .collect();
    writers.into_iter().for_each(|writer| writer.join().unwrap());
    assert_eq!(machine.config().environments.len(), 8);
}
