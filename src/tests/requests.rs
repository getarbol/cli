//! What is sent, what is never sent, and what happens when it does not arrive.

use std::{io::Read, net::TcpListener, time::Duration};

use super::*;
use crate::api::{call::CONNECTIONS, catalog};

fn plan(machine: &Machine, line: &str) -> Value {
    machine.run(&format!("{line} --dry-run --json")).json()
}

const SLOT: &str = "a-signed-slot-token-of-the-api";

#[test]
fn an_api_key_has_its_organization_and_is_never_shown() {
    let key = "sk_synthetic_key";
    let list = json!({ "success": true, "data": { "data": [{ "id": "demo" }] }, "error": null });
    let machine = Machine::with(move |_| ok(list.clone()));
    machine.set("ARBOL_API_KEY", key);
    let command = "oficlinic payers list --json";
    for extra in ["--organization org_Other", "--profile other", "--api-key-stdin"] {
        assert_eq!(machine.run(&format!("{command} {extra}")).code, 2, "{extra}");
    }
    let preview = machine.run(&format!("{command} --dry-run"));
    assert!(!preview.out.contains(key));
    assert_eq!(preview.json()["as"]["credential"], "api_key");
    assert!(machine.sent().is_empty());
    assert_eq!(machine.run(command).json()["data"][0]["id"], "demo");
    let sent = &machine.sent()[0];
    assert_eq!(sent.url, format!("{API}/v1/integrations/oficlinic/payers"));
    assert_eq!(sent.headers["authorization"], format!("Bearer {key}"));
    machine.unset("ARBOL_API_KEY").typing(&format!("{key}\n"));
    assert_eq!(machine.run(&format!("{command} --api-key-stdin")).json()["data"][0]["id"], "demo");
    // A key typed as an option is refused before anything reads it, and is not said again.
    let refused = machine.args(&["saman", "agents", "list", &format!("--api-key={key}")]);
    assert!(refused.code == 2 && !refused.err.contains(key), "{refused:?}");
}

#[test]
fn a_command_for_people_takes_a_key_that_may_be_their_own_and_no_application() {
    let machine = Machine::with(|_| ok(json!({ "data": [{ "id": "admin" }] })));
    let command = "amate roles list --json";
    machine.set("ARBOL_API_KEY", "sk_synthetic");
    assert_eq!(machine.run(command).json()["data"][0]["id"], "admin");
    assert_eq!(machine.sent()[0].headers["authorization"], "Bearer sk_synthetic");
    machine.unset("ARBOL_API_KEY").set("ARBOL_CLIENT_ID", "client_1").set("ARBOL_CLIENT_SECRET", "secret-1");
    let refused = machine.run(command).failure();
    assert_eq!(refused["reason"], "login_required");
    assert_eq!(refused["message"], "arbol amate roles list needs a person's login, not an application.");
    assert_eq!(machine.sent().len(), 1);
}

#[test]
fn a_dry_run_shows_the_request_and_sends_nothing() {
    let machine = Machine::new();
    assert_eq!(
        plan(&machine, "visoft appointments cancel --document-number DEMO01 --appointment synthetic"),
        json!({
            "operation": "integrations.visoft.appointments.cancel",
            "method": "POST",
            "url": format!("{API}/v1/integrations/visoft/appointments/cancel"),
            "body": { "documentNumber": "DEMO01", "appointmentId": "synthetic" },
            "approval": "A person approves it first, and then it takes --yes. Cancel an appointment of a patient, by the id that it has in their agenda: `arbol visoft appointments list` with `--document-number`.",
            "as": null,
            "outcome": "planned",
        })
    );
    // Several arguments in the path, in its order, and options by their short names.
    let url = |line: &str| plan(&machine, line)["url"].as_str().unwrap().to_string();
    assert_eq!(
        url("manglar catalogs providers list co reps -q clínica --active -n 5"),
        format!("{API}/v1/manglar/catalogs/co/reps/providers?limit=5&q=cl%C3%ADnica&active=true")
    );
    assert!(url("manglar catalogs providers list co reps --no-active").ends_with("?active=false"));
    assert!(url("manglar catalogs providers list co reps --active=false").ends_with("?active=false"));
    assert_eq!(machine.run("manglar catalogs providers list co reps --active --no-active --json").code, 2);
    let [one, two] = [1, 2].map(|number| format!("srs_00000000-0000-4000-8000-00000000000{number}"));
    let agendas = url(&format!("caoba appointments list --resources {one},{two}"));
    assert!(agendas.ends_with(&format!("?resources={one}%2C{two}")), "{agendas}");
    machine.logged_in("clinic", "A").at(At::Terminal);
    let shown = machine.run("saman agents get agt_01m45h8q2rf3t9w6y7z0b1c2d3 --dry-run");
    assert!(shown.err.contains("Nothing was sent") && shown.err.contains("Clinic A"), "{shown:?}");
    assert_eq!(shown.out, format!("GET {API}/v1/saman/agents/agt_01m45h8q2rf3t9w6y7z0b1c2d3\n"));
}

#[test]
fn an_input_is_checked_whole_and_its_values_are_never_repeated() {
    let machine = Machine::new();
    let failure = machine.run("saman agents list --limit 0 --query privado --status nothing --json");
    assert!(!failure.err.contains("privado") && !failure.err.contains("nothing"), "{failure:?}");
    let failure = machine.run("caoba blocks create --resource x --starts-at ayer-privado --ends-at x --json");
    let failure = failure.failure();
    assert_eq!(failure["reason"], "invalid_arguments");
    assert_eq!(failure["data"]["issues"].as_array().unwrap().len(), 3, "{failure}");
    assert!(!contains(&failure, "privado"));
    let data = json!({ "patient": "private-value", "slotToken": SLOT }).to_string();
    let missing = machine.args(&["caoba", "appointments", "create", "--data", &data]);
    assert!(missing.err.contains("--patient must be a complete id, which starts with pat_."), "{missing:?}");
    assert!(!missing.err.contains("private"), "{missing:?}");
    let broken = machine.save("broken.json", b"{\"name\": private");
    let failure = machine.run(&format!("caoba appointments create --input {broken} --json")).failure();
    assert_eq!(failure["message"], "--input must hold JSON. It stops being JSON at line 1, column 10.");
    let unknown = machine.run("caoba appointments list --fields id,nope --json").failure();
    assert!(contains(&unknown["data"]["fields"], "startsAt"));
}

#[test]
fn a_name_typed_for_an_id_leads_to_the_list_it_is_in() {
    let machine = Machine::new();
    let list = "arbol saman agents list";
    for (line, wrong, find) in [
        ("saman agents get Reception", "<agent> must be a complete id, which starts with agt_.", list),
        (
            "saman conversations list --agent Reception",
            "--agent must be a complete id, which starts with agt_.",
            list,
        ),
        (
            "saman conversations list --channel Reception --organization org_Other",
            "--channel must be a complete id, which starts with chn_.",
            "arbol saman channels list --organization org_Other",
        ),
        (
            "caoba appointments list --resources Reception",
            "--resources (0) must be a complete id, which starts with srs_.",
            "arbol caoba resources list",
        ),
        ("amate consultations create", "--template is required.", "arbol amate templates list"),
    ] {
        let failure = machine.run(&format!("{line} --json")).failure();
        assert_eq!(failure["message"], wrong);
        assert_eq!(failure["next"][0]["command"], find, "{failure}");
        assert!(contains(&failure["next"][1]["command"], "--help"), "{failure}");
        assert!(!contains(&failure, "Reception"), "{failure}");
    }
    // A phone number is said as one. Any other pattern stays as it is.
    let phone = machine.run("saman suppressions list --phone 3001112233 --json").failure();
    assert_eq!(
        phone["message"],
        "--phone must be a phone number with its country code, such as +573001112233."
    );
    let prefix =
        machine.run("saman suppressions create --phone-prefix 57 --kind phone_prefix --json").failure();
    assert!(contains(&prefix, "must match ^\\\\+"), "{prefix}");
}

#[test]
fn a_program_reads_which_option_is_wrong_and_the_fix_a_person_sees() {
    let machine = Machine::new();
    for (line, option, message) in [
        ("caoba appointments list --limit 0", "--limit", "must be at least 1"),
        ("saman agents list --limit abc", "--limit", "must be a whole number"),
        ("saman agents list --limit", "--limit", "needs a value"),
        ("saman agents list --timeout x", "--timeout", "must be from 1s to 1h, such as 30s or 5m"),
        ("caoba appointments list --status confimed", "--status", "must be one of tentative, "),
        ("caoba appointments list --since 24h --until 48h", "--until", "comes before --since, "),
        ("saman contacts create --metadata x", "--metadata", "must be KEY=VALUE"),
        ("saman contacts create --data []", "--data", "must hold one JSON object"),
        ("saman contacts create --data {", "--data", "must hold JSON. It stops being JSON at line 1"),
        (
            "saman integrations create --authentication {\"type\":\"bearer\",\"token\":\"x\"}",
            "--authentication",
            "is a credential.",
        ),
        ("api /v1/saman/agents --field x", "--field", "takes <KEY=VALUE>"),
        ("completion nope", "<shell>", "must be one of bash, "),
    ] {
        let failure = machine.run(&format!("{line} --json")).failure();
        let issue = &failure["data"]["issues"][0];
        let said = issue["message"].as_str().unwrap_or_default();
        assert!(issue["option"] == option && said.starts_with(message), "{line}: {failure}");
        assert_eq!(failure["message"], format!("{option} {said}."), "{line}");
    }
    machine.set("ARBOL_API_KEY", "sk_synthetic").answers(|_| answer(401, &[], ""));
    let header = machine.run("api /v1/saman/agents --header x --json").failure();
    assert_eq!(header["data"]["issues"][0]["option"], "--header");
    let refused = machine.run("saman agents list --json").failure();
    assert_eq!(refused["fix"], "Check that it is right, not revoked, and of this environment.");
    assert!(machine.run("saman agents list").err.contains(refused["fix"].as_str().unwrap()));
}

#[test]
fn a_dash_reads_a_pipe_once_and_a_credential_only_from_there() {
    let machine = Machine::new();
    machine.typing("select *\nfrom patients\n");
    let sql = plan(&machine, "manglar sql run --sql -");
    assert_eq!(sql["body"]["sql"], "select *\nfrom patients");
    let two = machine.run("manglar sql run --sql - --data - --json").failure();
    assert!(two["message"].as_str().unwrap().contains("--data and --sql"), "{two}");
    let typed = machine
        .run("saman integrations create --authentication {\"type\":\"bearer\",\"token\":\"hunter2\"} --json");
    assert!(
        typed.code == 2 && !typed.err.contains("hunter2") && typed.err.contains("--authentication -"),
        "{typed:?}"
    );
    let nobody = machine.at(At::Terminal).run("manglar sql run --sql - --dry-run --json").failure();
    assert!(contains(&nobody["message"], "nothing is piped"));
}

#[test]
fn json_text_and_keys_are_read_as_windows_powershell_writes_them() {
    let machine = Machine::with(whose);
    let bulletin = "\u{feff}{\"text\":\"Atención\"}";
    let wide = |write: fn(u16) -> [u8; 2]| -> Vec<u8> { bulletin.encode_utf16().flat_map(write).collect() };
    for bytes in [bulletin.as_bytes().to_vec(), wide(u16::to_le_bytes), wide(u16::to_be_bytes)] {
        let path = machine.save("bulletin.json", &bytes);
        for input in [format!("--input {path}"), format!("--data @{path}")] {
            assert_eq!(
                plan(&machine, &format!("saman bulletins create {input}"))["body"]["text"],
                "Atención"
            );
        }
    }
    machine.typing(bulletin);
    assert_eq!(plan(&machine, "saman bulletins create --input -")["body"]["text"], "Atención");
    machine.typing("\u{feff}select 1\r\n");
    assert_eq!(plan(&machine, "manglar sql run --sql -")["body"]["sql"], "select 1");
    machine.typing("\u{feff}sk_synthetic_key\r\n").run("caoba appointments list --api-key-stdin");
    assert_eq!(machine.sent()[0].headers["authorization"], "Bearer sk_synthetic_key");
    // Half a character is refused, and never replaced by another.
    let broken = machine.save("broken.json", &[&wide(u16::to_le_bytes)[..], &[0]].concat());
    let failure = machine.run(&format!("saman bulletins create --input {broken} --json")).failure();
    assert!(contains(&failure["message"], "must hold JSON"), "{failure}");
}

#[test]
fn a_file_travels_whole_with_its_type_and_its_name() {
    let machine = Machine::with(|sent| match sent.method.as_str() {
        "POST" => answer(201, &[], json!({ "id": "doc_1" }).to_string()),
        _ => answer(200, &[("content-type", "application/octet-stream")], vec![0, 159, 146, 150]),
    });
    machine.logged_in("clinic", "A");
    let path = machine.save("Historia clínica.pdf", &[37, 80, 68, 70, 45, 0, 255]);
    let created = machine.args(&["amate", "arbi", "documents", "create", "--file", &path, "--json"]).json();
    assert_eq!((&created["id"], &created["outcome"]), (&json!("doc_1"), &json!("created")));
    let sent = &machine.sent()[0];
    assert_eq!(sent.body, [37, 80, 68, 70, 45, 0, 255]);
    assert_eq!(sent.headers["content-type"], "application/pdf");
    assert_eq!(sent.headers["x-file-name"], "Historia%20cl%C3%ADnica.pdf");
    let target = machine.home.path().join("catalog.csv");
    let download = "manglar catalogs files get co reps providers";
    let saved = machine.run(&format!("{download} -o {} --json", target.display())).json();
    assert_eq!((&saved["bytes"], fs::read(&target).unwrap()), (&json!(4), vec![0, 159, 146, 150]));
    // What is there is never replaced unasked.
    assert_eq!(machine.run(&format!("{download} -o {} --json", target.display())).reason(), "conflict");
    assert_eq!(machine.run(&format!("{download} -o {} --force", target.display())).code, 0);
    assert_eq!(machine.run(&format!("{download} --json")).reason(), "missing_input");
    let folder = machine.home.path().join("saved");
    fs::create_dir(&folder).unwrap();
    // It is written as it comes, and one that stops halfway leaves nothing.
    machine.answers(|_| halfway(200));
    let half = folder.join("half.csv");
    assert_eq!(machine.run(&format!("{download} -o {} --json", half.display())).reason(), "failed");
    assert_eq!(fs::read_dir(&folder).unwrap().count(), 0);
    // In a folder it keeps the name it travels with, which is a name and never a path.
    for (disposition, name) in [
        ("attachment; filename=\"cups.csv.gz\"", "cups.csv.gz"),
        ("attachment; filename=\"x\"; filename*=UTF-8''Historia%20cl%C3%ADnica.pdf", "Historia clínica.pdf"),
        ("attachment; filename=\"../../evil.sh\"", "evil.sh"),
        ("attachment; filename=\"..\"", "download"),
    ] {
        machine.answers(move |_| answer(200, &[("content-disposition", disposition)], "x"));
        assert_eq!(machine.run(&format!("{download} -o {} --json", folder.display())).code, 0, "{name}");
        assert!(folder.join(name).is_file(), "{name}");
    }
    assert_eq!(machine.run(&format!("{download} -o {} --json", folder.display())).reason(), "conflict");
    assert_eq!(machine.run("amate arbi documents create --json").reason(), "missing_input");
}

#[test]
fn a_file_inside_the_json_is_named_by_its_path() {
    let machine = Machine::with(|_| answer(201, &[], json!({ "id": "fil_1" }).to_string()));
    machine.logged_in("clinic", "A");
    let guide = machine.save("Guía de ayuno.pdf", b"%PDF-1.7 synthetic");
    let sent = |arguments: &[&str]| {
        assert_eq!(machine.args(arguments).code, 0, "{arguments:?}");
        machine.sent().pop().unwrap().json()
    };
    let bytes = "JVBERi0xLjcgc3ludGhldGlj";
    let file = json!({ "data": bytes, "mediaType": "application/pdf", "name": "Guía de ayuno.pdf" });
    let create = ["saman", "files", "create", "--title", "Ayuno", "--file", &guide];
    assert_eq!(sent(&create), json!({ "title": "Ayuno", "file": file }));
    // What somebody says of it wins, and the same path goes anywhere in the JSON, in a list too.
    let named = [&create[..], &["--data", r#"{"file":{"name":"ayuno.pdf"}}"#]].concat();
    assert_eq!(sent(&named)["file"]["name"], "ayuno.pdf");
    let deep =
        json!({ "recipients": [{ "address": "+573001234567", "header": { "data": format!("@{guide}") } }] });
    let campaign = "saman campaigns recipients create cmp_01m45h8q2rf3t9w6y7z0b1c2d3 --data";
    let campaign: Vec<&str> = campaign.split(' ').collect();
    let header = sent(&[&campaign[..], &[&deep.to_string()]].concat())["recipients"][0]["header"].clone();
    assert_eq!(
        header,
        json!({ "data": bytes, "mediaType": "application/pdf", "fileName": "Guía de ayuno.pdf" })
    );
    // A message is its parts: a text and a file.
    let conversation =
        "saman conversations messages create cnv_01m45h8q2rf3t9w6y7z0b1c2d3 --text Adjunto --file";
    let conversation: Vec<&str> = conversation.split(' ').chain([guide.as_str()]).collect();
    let parts = sent(&conversation)["parts"].clone();
    assert_eq!(
        (&parts[0], &parts[1]["type"]),
        (&json!({ "type": "text", "text": "Adjunto" }), &json!("file"))
    );
    // A dry run names the file, and never writes its bytes.
    let planned = machine.args(&[&create[..], &["--dry-run", "--json"]].concat()).json();
    assert_eq!(planned["body"]["file"]["data"], format!("@{guide}"));
    // What it does not take is refused before anything is sent.
    let before = machine.sent().len();
    let large = machine.save("large.pdf", &[b"%PDF-".as_slice(), &vec![0; 9_000_000]].concat());
    for (path, message) in [
        (machine.save("notes.docx", b"PK"), "This doesn't take notes.docx."),
        (machine.save("unknown.xyz", b"?"), "This doesn't take unknown.xyz."),
        (machine.save("empty.pdf", b""), "empty.pdf is empty."),
        (machine.save("renamed.pdf", b"PK\x03\x04"), "This doesn't take renamed.pdf."),
        (large, "large.pdf is 8.6 MiB, and this takes 8.0 MiB at most."),
    ] {
        let failure =
            machine.args(&["saman", "files", "create", "--title", "x", "--file", &path, "--json"]).failure();
        assert_eq!((&failure["reason"], &failure["message"]), (&json!("invalid_arguments"), &json!(message)));
    }
    assert_eq!(
        machine.run("saman files create --title x --json").failure()["message"],
        "--file is required."
    );
    assert_eq!(machine.sent().len(), before);
}

#[test]
fn what_an_object_holds_has_options_of_its_own() {
    const SERVICE: &str = "svc_00000000-0000-4000-8000-000000000001";
    let machine = Machine::new();
    let body = |arguments: &[&str]| {
        let planned = machine.args(&[arguments, &["--dry-run", "--json"]].concat());
        planned.json()["body"].clone()
    };
    let join = ["caoba", "waitlist", "join", "--reason", "manual", "--service", SERVICE];
    let patient = ["--patient-identity-name", "Ana Paz", "--patient-identity-document-number", "123"];
    let more = r#"{"patientIdentity":{"documentType":"CC","name":"x"}}"#;
    let joined = body(&[&join[..], &patient, &["--data", more]].concat());
    assert_eq!(
        joined["patientIdentity"],
        json!({ "documentType": "CC", "name": "Ana Paz", "documentNumber": "123" })
    );
    // What is missing is said by the option that gives it.
    let missing = machine.args(&[&join[..], &["--dry-run", "--json"]].concat()).failure();
    let options: Vec<&Value> =
        missing["data"]["issues"].as_array().unwrap().iter().map(|it| &it["option"]).collect();
    assert_eq!(options, ["--patient-identity-document-number", "--patient-identity-name"]);
    // The entries of a map keep the type they read as, unless the API takes only text.
    let query =
        body(&["manglar", "sql", "run", "--sql", "x", "--parameters", "city=Cali", "--parameters", "age=30"]);
    assert_eq!(query["parameters"], json!({ "city": "Cali", "age": 30 }));
    let labeled = body(&["saman", "contacts", "create", "--given-name", "Ana", "--metadata", "age=30"]);
    assert_eq!(labeled["metadata"], json!({ "age": "30" }));
    // A list is separated by commas, or JSON when one of its values holds one.
    let start = "saman conversations messages create cnv_01m45h8q2rf3t9w6y7z0b1c2d3 --template-name t --template-language es";
    for (typed, parameters) in
        [("Marta,9:00", ["Marta", "9:00"]), (r#"["Marta","9:00, a. m."]"#, ["Marta", "9:00, a. m."])]
    {
        let words: Vec<&str> = start.split(' ').chain(["--template-parameters", typed]).collect();
        assert_eq!(body(&words)["template"]["parameters"], json!(parameters));
    }
    let broken = machine.run("saman contacts create --metadata nothing --json").failure();
    assert_eq!(broken["message"], "--metadata must be KEY=VALUE.");
    // What is too deep for options of its own is JSON, typed or in a file.
    let file = machine.save("hours.json", br#"[{"days":["MO"],"from":"08:00","to":"12:00"}]"#);
    for typed in [r#"[{"days":["MO"],"from":"08:00","to":"12:00"}]"#, &format!("@{file}")] {
        let update =
            ["saman", "campaigns", "update", "cmp_01m45h8q2rf3t9w6y7z0b1c2d3", "--contact-hours", typed];
        assert_eq!(body(&update)["contactHours"][0]["from"], "08:00");
    }
    let day = r#"[{"days":["monday"],"from":"08:00","to":"12:00"}]"#;
    let wrong = machine.args(&[
        "saman",
        "campaigns",
        "update",
        "cmp_01m45h8q2rf3t9w6y7z0b1c2d3",
        "--contact-hours",
        day,
    ]);
    assert!(wrong.err.contains("--contact-hours (0.days.0) must be one of MO, TU"), "{wrong:?}");
    let broken = machine.run("saman agents create --settings {privado --json").failure();
    assert_eq!(broken["message"], "--settings must hold JSON. It stops being JSON at line 1, column 2.");
    // A union takes the options of each of its branches, and is checked as a whole.
    let blocked = body(&[
        "saman",
        "suppressions",
        "create",
        "--kind",
        "country",
        "--country-code",
        "CO",
        "--reason",
        "x",
    ]);
    assert_eq!(blocked, json!({ "kind": "country", "countryCode": "CO", "reason": "x" }));
    let failure = machine.run("saman suppressions create --kind phone --reason x --json").failure();
    assert_eq!(failure["message"], "--phone is required.");
}

#[test]
fn what_is_wrong_in_a_union_is_said_of_the_branch_that_was_meant() {
    let machine = Machine::new();
    let said = |settings: &str| {
        let words =
            ["saman", "agents", "create", "--name", "x", "--modality", "voice", "--dry-run", "--json"];
        machine.args(&[&words[..], &["--settings", settings]].concat()).err
    };
    // An object that may also be null is not told to be null.
    assert!(!said(r#"{"voice":{}}"#).contains("null"), "{}", said(r#"{"voice":{}}"#));
    // One that says which kind it is, is missing what that kind needs.
    let greeting = said(r#"{"greeting":{"type":"instructions","message":"Hola"}}"#);
    assert!(greeting.contains("greeting/instructions") && !greeting.contains("was expected"), "{greeting}");
    // One of no known kind is told which there are.
    let unknown = said(r#"{"greeting":{"type":"nothing"}}"#);
    assert!(unknown.contains("must be one of") && unknown.contains("instructions"), "{unknown}");
}

#[test]
fn a_lost_change_says_why_and_where_to_look() {
    let machine = Machine::with(|_| Err(Lost::Unknown("The connection was reset".into())));
    machine.logged_in("clinic", "A");
    let guide = machine.save("guide.pdf", b"%PDF-1.7");
    let create = ["saman", "files", "create", "--title", "x", "--file", &guide];
    let lost = machine.args(&create);
    assert!(lost.err.contains("Cause           The connection was reset."), "{lost:?}");
    assert!(lost.err.contains("arbol saman files list"), "{lost:?}");
}

/// A program reads `data`, and a person the rows.
#[test]
fn a_change_that_may_have_been_made_says_what_the_api_answered() {
    let machine = Machine::new();
    machine.logged_in("clinic", "A");
    let line = "api /v1/saman/agents/1 -X PATCH -F a=1 --json";
    machine.answers(|_| Err(Lost::Unknown("The connection was reset".into())));
    let lost = machine.run(line).failure();
    assert_eq!(
        (&lost["reason"], &lost["data"]["cause"]),
        (&json!("unknown_outcome"), &json!("The connection was reset."))
    );
    let delete = format!("saman bulletins delete {BULLETIN} --yes");
    let problem = json!({ "status": 503, "code": "DATABASE_BUSY", "title": "Busy." });
    machine.answers(move |_| answer(503, &[("x-request-id", "req_1")], problem.to_string()));
    let failure = machine.run(&format!("{delete} --json")).failure();
    assert_eq!((&failure["reason"], &failure["requestId"]), (&json!("unknown_outcome"), &json!("req_1")));
    for (field, value) in [
        ("httpStatus", json!(503)),
        ("code", json!("DATABASE_BUSY")),
        ("remoteMessage", json!("Busy.")),
        ("cause", json!("The API answered 503.")),
    ] {
        assert_eq!(failure["data"][field], value, "{field}");
    }
    let shown = machine.run(&delete).err;
    for said in ["The API answered 503.", "Arbol API: Busy.", "DATABASE_BUSY", "req_1"] {
        assert!(shown.contains(said), "{said}: {shown}");
    }
}

#[test]
fn an_answer_that_is_not_json_says_what_it_is_and_not_what_it_says() {
    let machine = Machine::new();
    machine.logged_in("clinic", "A");
    let page = "<p>1234567</p>";
    for status in [200, 403, 502] {
        machine.answers(move |_| answer(status, &[("content-type", "text/html")], page));
        let failure = machine.run(&format!("caoba appointments get {APPOINTMENT} --json")).failure();
        let cause = failure["data"]["cause"].as_str().unwrap();
        assert!(cause.contains("14 bytes that are not JSON (text/html)"), "{status}: {failure}");
        assert!(!contains(&failure, "1234567"), "{failure}");
    }
}

#[test]
fn a_file_of_authorities_that_cannot_be_used_is_said_once() {
    let machine = Machine::with(whose);
    let line = "caoba appointments list --limit 1";
    let empty = machine.save("empty.pem", b"nothing");
    machine.set("ARBOL_API_KEY", "key");
    for (path, cause) in [("/nowhere/office.pem", "Couldn't read"), (empty.as_str(), "no certificate in PEM")]
    {
        let shown = machine.set("SSL_CERT_FILE", path).run(line).err;
        assert_eq!(shown.matches("Warning: SSL_CERT_FILE is not used.").count(), 1, "{shown}");
        assert!(shown.contains(cause), "{shown}");
        let document = machine.run(&format!("{line} --json")).json();
        assert_eq!(document["warnings"][0]["reason"], "authorities_ignored");
    }
    assert!(!machine.unset("SSL_CERT_FILE").run(line).err.contains("SSL_CERT_FILE"));
}

#[test]
fn a_value_goes_in_its_option_and_a_field_is_one_the_answer_has() {
    let machine = Machine::new();
    for (line, option) in [("manglar sql run x", "--sql"), ("saman files create people.csv", "--file")] {
        let failure = machine.run(&format!("{line} --json")).failure();
        assert!(contains(&failure["message"], option), "{failure}");
        assert!(!contains(&failure, "people.csv"), "{failure}");
    }
    let list = "caoba appointments list --dry-run --json --fields";
    let unknown = machine.run(&format!("{list} id,patient.nombre")).failure();
    assert_eq!(unknown["message"], "The answer has no field patient.nombre.");
    assert!(contains(&unknown["data"]["fields"], "patient.name"), "{unknown}");
    machine.run(&format!("{list} id,patient.name")).json();
}

#[test]
fn a_command_that_goes_on_keeps_the_times_of_the_first() {
    let page = json!({ "object": "list", "data": [{ "id": "a" }], "hasMore": true });
    let machine = Machine::with(move |_| ok(page.clone()));
    machine.logged_in("clinic", "A").set("AI_AGENT", "1");
    for typed in ["--since today --until +7d", "--since=today -u +7d", "-stoday -u+7d"] {
        let list = machine.run(&format!("caoba appointments list {typed} --limit 1"));
        let first = &machine.sent()[0];
        let (since, until) = (first.query("startsAt[gte]").unwrap(), first.query("startsAt[lte]").unwrap());
        assert!(until > since && since.len() == 10, "{since} {until}");
        let next =
            format!("arbol caoba appointments list --since={since} --until={until} --limit 1 --next a");
        assert!(list.err.contains(&next), "{list:?}");
    }
}

#[test]
fn a_read_is_tried_again_and_a_change_never_is() {
    let attempts = Rc::new(Cell::new(0));
    let count = attempts.clone();
    let machine = Machine::with(move |sent| {
        count.set(count.get() + 1);
        match count.get() {
            1 => Err(Lost::Unknown("reset".into())),
            2 => answer(503, &[("retry-after", "1")], ""),
            _ => whose(sent),
        }
    });
    machine.logged_in("clinic", "A");
    assert_eq!(machine.run("caoba appointments list --json").code, 0);
    assert_eq!(attempts.get(), 3);
    let change = format!(
        "caoba appointments change-status {APPOINTMENT} --status confirmed --expected-version 1 --json"
    );
    for lost in [Lost::Unknown("reset".into()), Lost::TimedOut] {
        machine.answers(move |_| Err(lost.clone()));
        let before = machine.sent().len();
        let failure = machine.run(&change).failure();
        assert_eq!((&failure["reason"], &failure["retryable"]), (&json!("unknown_outcome"), &json!(false)));
        assert_eq!(failure["next"][0]["command"], format!("arbol caoba appointments get {APPOINTMENT}"));
        assert_eq!(machine.sent().len(), before + 1);
    }
    machine.answers(|_| answer(500, &[], ""));
    assert_eq!(machine.run(&change).reason(), "unknown_outcome");
    // An answer that stops halfway is as lost as one that never came, unless its status says enough.
    let raw = "api /v1/saman/contacts -F name=Ana --json";
    machine.answers(|_| halfway(201));
    assert_eq!(machine.run(&change).reason(), "unknown_outcome");
    assert_eq!(machine.run(raw).reason(), "unknown_outcome");
    machine.answers(|_| halfway(400));
    assert_eq!(machine.run(&change).reason(), "invalid_request");
    let mut first = true;
    machine.answers(move |sent| if std::mem::take(&mut first) { halfway(200) } else { whose(sent) });
    assert_eq!(machine.run("caoba appointments list --json").code, 0);
    machine.answers(|_| answer(429, &[("retry-after", "7")], ""));
    let failure = machine.run(&change).failure();
    assert_eq!(
        (&failure["reason"], &failure["retryable"], &failure["retryAfter"]),
        (&json!("rate_limited"), &json!(true), &json!(7))
    );
    machine.answers(|_| Err(Lost::Unsent("The connection was refused".into())));
    assert_eq!(machine.run(&change).reason(), "network_error");
}

#[test]
fn a_socks_proxy_carries_the_requests() {
    let proxy = TcpListener::bind("127.0.0.1:0").unwrap();
    proxy.set_nonblocking(true).unwrap();
    let address = format!("socks5h://{}", proxy.local_addr().unwrap());
    let config = ureq::Agent::config_builder()
        .proxy(Some(ureq::Proxy::new(&address).unwrap()))
        .timeout_global(Some(Duration::from_secs(1)));
    assert!(ureq::Agent::from(config.build()).get("https://api.invalid/").call().is_err());
    let mut version = [0];
    proxy.accept().expect("a connection").0.read_exact(&mut version).unwrap();
    assert_eq!(version, [5]);
}

#[test]
fn a_proxy_that_cannot_be_used_is_said_once() {
    let line = "caoba appointments list --limit 1";
    let run = |variables: &[(&str, &str)], line: &str| {
        let tries = Cell::new(0);
        // The first try is lost, so that there are two.
        let machine = Machine::with(move |sent| match tries.replace(1) {
            0 => Err(Lost::Unknown("reset".into())),
            _ => whose(sent),
        });
        for (name, value) in variables {
            machine.set(name, value);
        }
        machine.set("ARBOL_API_KEY", "key").run(line)
    };
    for address in
        ["ftp://ana:hidden@proxy.example.com", "http://ana:hidden@bad host", "proxy.example.com:80/"]
    {
        let bad = ("HTTPS_PROXY", address);
        let shown = run(&[bad], line).err;
        assert_eq!(shown.matches("Warning: HTTPS_PROXY is not a proxy's address").count(), 1, "{shown}");
        assert!(!shown.contains("hidden"), "{shown}");
        let document = run(&[bad], &format!("{line} --json")).json();
        assert_eq!(document["warnings"].as_array().unwrap().len(), 1);
        assert_eq!(document["warnings"][0]["reason"], "proxy_ignored");
        // It sends nothing.
        assert!(!run(&[bad], &format!("{line} --dry-run")).err.contains("PROXY"));
        // Another variable names one that is used.
        assert!(!run(&[bad, ("HTTP_PROXY", "http://proxy.example.com")], line).err.contains("PROXY"));
    }
    for address in ["socks5://127.0.0.1:1080", "https://proxy.example.com", "proxy.example.com:8080", ""] {
        assert!(!run(&[("ALL_PROXY", address)], line).err.contains("PROXY"), "{address}");
    }
}

#[test]
fn what_the_api_refuses_is_said_in_this_clis_words() {
    let machine = Machine::new();
    machine.logged_in("clinic", "A");
    let refuse = |status: u16| {
        let problem = json!({
            "type": "https://docs.getarbol.com/problems/x", "status": status, "code": "THE_CODE",
            "title": "What the API says.\u{1b}[31m", "detail": "private detail",
        });
        machine.answers(move |_| answer(status, &[("x-request-id", "req_fixture")], problem.to_string()));
        machine.run(&format!("caoba appointments get {APPOINTMENT} --json")).failure()
    };
    for (status, reason) in [
        (400, "invalid_request"),
        (401, "login_required"),
        (403, "permission_denied"),
        (404, "not_found"),
        (409, "conflict"),
        (422, "invalid_request"),
        (429, "rate_limited"),
        (500, "api_error"),
    ] {
        let failure = refuse(status);
        assert_eq!(failure["reason"], reason, "{status}");
        assert!(!failure["message"].as_str().unwrap().contains("What the API says"), "{failure}");
        assert_eq!(failure["data"]["remoteMessage"], "What the API says.[31m");
        assert_eq!(
            (&failure["data"]["code"], &failure["requestId"]),
            (&json!("THE_CODE"), &json!("req_fixture"))
        );
        assert!(!contains(&failure, "private detail"));
    }
    assert_eq!(refuse(404)["message"], format!("Couldn't find appointment {APPOINTMENT} in Clinic A."));
    let shown = machine.run(&format!("caoba appointments get {APPOINTMENT}")).err;
    assert!(shown.contains("Detail") && shown.contains("Arbol API: What the API says."), "{shown}");
    assert!(shown.contains("Request ID      req_fixture"), "{shown}");
    // A person asks for the permission. A key may have it, and the operation be only for people.
    machine.answers(|_| answer(403, &[], ""));
    let get = format!("caoba appointments get {APPOINTMENT}");
    assert!(machine.run(&get).err.contains("Ask an administrator of the organization"));
    machine.set("ARBOL_API_KEY", "sk_synthetic");
    assert!(machine.run(&get).err.contains("only a person runs this command"));
}

#[test]
fn a_permission_is_missing_only_when_the_api_says_so() {
    let machine = Machine::new();
    machine.logged_in("clinic", "A");
    let refuse = |code: &str| {
        let problem = json!({ "status": 403, "code": code, "title": "What the API says." }).to_string();
        machine.answers(move |_| answer(403, &[], problem.clone()));
        machine.run(&format!("caoba appointments get {APPOINTMENT} --json")).failure()
    };
    assert_eq!(refuse("FORBIDDEN")["data"]["permissions"], json!(["caoba:viewer:read"]));
    let failure = refuse("PROVIDER_ACCESS_DENIED");
    assert_eq!(failure["reason"], "permission_denied");
    assert_eq!(failure["message"], "The API refused to run arbol caoba appointments get.");
    assert_eq!(failure["data"]["remoteMessage"], "What the API says.");
    assert!(failure["data"]["permissions"].is_null(), "{failure}");
}

#[test]
fn a_refused_input_says_which_options_to_correct() {
    let machine = Machine::new();
    machine.logged_in("clinic", "A");
    let problem = json!({
        "status": 400, "code": "INVALID_INPUT", "title": "What the API says.", "detail": "private detail",
        "errors": [
            { "pointer": "", "detail": "Provide holdId or slotToken", "code": "CUSTOM" },
            { "pointer": "/patientIdentity/documentType", "detail": "Expected one of CC, TI" },
            { "pointer": "/patientIdentity/other", "detail": "Unexpected property" },
            { "path": "of another shape" },
        ],
    });
    machine.answers(move |_| answer(400, &[], problem.to_string()));
    let create = &format!("caoba appointments create --title Control --slot-token {SLOT}");
    let failure = machine.run(&format!("{create} --json")).failure();
    assert_eq!(failure["reason"], "invalid_request");
    assert_eq!(
        failure["data"]["issues"],
        json!([
            { "field": "", "message": "Provide holdId or slotToken" },
            {
                "field": "/patientIdentity/documentType", "message": "Expected one of CC, TI",
                "option": "--patient-identity-document-type",
            },
            { "field": "/patientIdentity/other", "message": "Unexpected property" },
        ])
    );
    assert_eq!(failure["next"][0]["command"], "arbol caoba appointments create --help");
    assert!(!contains(&failure, "private detail"));
    let shown = machine.run(create).err;
    for (label, message) in [
        ("The input", "Provide holdId or slotToken"),
        ("--patient-identity-document-type", "Expected one of CC, TI"),
        ("patientIdentity.other", "Unexpected property"),
    ] {
        let said = |line: &str| line.trim().starts_with(label) && line.ends_with(message);
        assert!(shown.lines().any(said), "{label}: {shown}");
    }
}

#[test]
fn names_with_commas_are_checked_and_sent_as_the_api_takes_them() {
    let machine = Machine::with(whose);
    machine.logged_in("clinic", "A");
    // One text for some operations, and a list for others.
    assert_eq!(machine.run("saman conversations list --channel-type voice,whatsapp --json").code, 0);
    assert_eq!(machine.sent()[0].query("channelType").as_deref(), Some("voice,whatsapp"));
    assert_eq!(machine.run("amate recordings get rec_1 --expand transcript,processing --json").code, 0);
    assert_eq!(machine.sent()[1].query("expand").as_deref(), Some("transcript,processing"));
    let failure = machine.run("saman conversations list --channel-type voice,fax --json").failure();
    assert_eq!(failure["message"], "--channel-type must be one of voice, whatsapp, web.");
    assert_eq!(machine.sent().len(), 2);
}

#[test]
fn a_range_is_asked_for_by_its_bounds_and_expand_by_several_names() {
    let machine = Machine::with(whose);
    machine.logged_in("clinic", "A");
    let url = |line: &str| {
        let planned = plan(&machine, line)["url"].as_str().unwrap().to_string();
        let url = url::Url::parse(&planned).unwrap();
        url.query_pairs().map(|(name, value)| format!("{name}={value}")).collect::<Vec<_>>()
    };
    // A day stays a day: the API counts all of it. An hour is an instant.
    assert_eq!(
        url("saman conversations list --since 2026-12-20 --until 2026-12-23"),
        ["startedAt[gte]=2026-12-20", "startedAt[lte]=2026-12-23"]
    );
    assert_eq!(
        url("saman conversations list --started-at-gt 2026-12-20T08:00 --started-at-lt 2026-12-23"),
        ["startedAt[gt]=2026-12-20T08:00:00-05:00", "startedAt[lt]=2026-12-23"]
    );
    assert_eq!(
        url("saman conversations search --query x --expand data.contact,data.agent --expand totalCount"),
        ["query=x", "expand=data.contact,data.agent,totalCount"]
    );
    let many = "saman conversations list --message-count-gte 3 --duration-seconds-lt 60 --expand data.contact --data";
    assert_eq!(
        url(&format!("{many} {{\"messageCount\":{{\"lte\":9}}}}")),
        ["durationSeconds[lt]=60", "messageCount[lte]=9", "messageCount[gte]=3", "expand=data.contact"]
    );
    assert_eq!(
        url("saman reports get --name usage_daily --since 2026-12-01 --until 2026-12-31"),
        ["date[gte]=2026-12-01", "date[lte]=2026-12-31", "name=usage_daily"]
    );
    // What is planned is what is sent, and the page after it is of the same days.
    let day = jiff::Timestamp::now().in_tz("America/Bogota").unwrap().date();
    machine.answers(|_| ok(json!({ "data": [{ "id": "cnv_1" }], "hasMore": true })));
    let list = machine.run("saman conversations list --since today --json").json();
    assert_eq!(machine.sent()[0].query("startedAt[gte]"), Some(day.to_string()));
    let next = format!("arbol saman conversations list --since={day} --json --next cnv_1");
    assert_eq!(list["next"][0]["command"], next);
    for (line, wrong) in [
        ("--since 2026-12-24 --until 2026-12-23", "--until comes before --since, or at the same time."),
        ("--message-count-gte many", "--message-count-gte must be a whole number."),
        ("--expand data.agent,nothing", "--expand must be one of data.agent, "),
    ] {
        let failure = machine.run(&format!("saman conversations list {line} --json")).failure();
        assert!(failure["message"].as_str().unwrap().starts_with(wrong), "{failure}");
    }
    for option in ["--since", "--started-at-lt"] {
        let refused = machine.run(&format!("saman conversations list {option} someday --json")).failure();
        assert!(contains(&refused["message"], &format!("{option} must be a time, such as")), "{refused}");
    }
    assert_eq!(machine.sent().len(), 1);
}

#[test]
fn a_deletion_says_in_its_address_which_version_it_is_of() {
    let machine = Machine::with(|sent| match sent.method.as_str() {
        "GET" => ok(json!({ "id": "agt_1", "name": "Recepción" })),
        _ => ok(json!({ "id": "agt_1", "deleted": true })),
    });
    machine.logged_in("clinic", "A");
    let delete = "saman agents delete agt_01m45h8q2rf3t9w6y7z0b1c2d3 --expected-version 4";
    let address = format!("{API}/v1/saman/agents/agt_01m45h8q2rf3t9w6y7z0b1c2d3?expectedVersion=4");
    let planned = plan(&machine, delete);
    assert_eq!((&planned["method"], &planned["url"]), (&json!("DELETE"), &json!(address)));
    assert!(planned.get("body").is_none(), "{planned}");
    assert_eq!(machine.run(&format!("{delete} --yes --json")).json()["outcome"], "deleted");
    let sent = machine.sent().pop().unwrap();
    assert_eq!((sent.method.as_str(), sent.url, sent.body), ("DELETE", address, vec![]));
}

#[test]
fn a_resource_inside_another_is_a_command_inside_its_own() {
    let machine = Machine::new();
    let (conversation, agent) = ("cnv_01m45h8q2rf3t9w6y7z0b1c2d3", "agt_01m45h8q2rf3t9w6y7z0b1c2d3");
    let version = "agv_01m45h8q2rf3t9w6y7z0b1c2d3";
    for (line, operation, method, path) in [
        ("conversations list".into(), "conversations.list", "GET", "conversations".into()),
        (
            format!("conversations messages list {conversation}"),
            "conversations.messages.list",
            "GET",
            format!("conversations/{conversation}/messages"),
        ),
        (
            format!("agents versions restore {agent} {version}"),
            "agents.versions.restore",
            "POST",
            format!("agents/{agent}/versions/{version}/restore"),
        ),
        ("reports send-daily".into(), "reports.sendDaily", "POST", "reports/send-daily".into()),
    ] {
        let planned = plan(&machine, &format!("saman {line}"));
        assert_eq!(
            (&planned["operation"], &planned["method"], &planned["url"]),
            (&json!(format!("saman.{operation}")), &json!(method), &json!(format!("{API}/v1/saman/{path}")))
        );
    }
    // What is inside another is found in the list of the one that holds it.
    let failure = machine.run(&format!("saman agents versions get {agent} Friday --json")).failure();
    let list = format!("arbol saman agents versions list {agent}");
    assert_eq!(failure["next"][0]["command"], list, "{failure}");
    let failure = machine.run("saman agents versions get Reception Friday --json").failure();
    assert_eq!(failure["next"][0]["command"], "arbol saman agents list", "{failure}");
    let failure = machine.run("saman agents versions get Reception --compare-to Friday --json").failure();
    assert!(!contains(&failure, "Reception") && !contains(&failure, "Friday"), "{failure}");
    machine.logged_in("clinic", "A").answers(|_| answer(404, &[], ""));
    let failure = machine.run(&format!("saman agents versions get {agent} {version} --json")).failure();
    assert_eq!((&failure["reason"], &failure["next"][0]["command"]), (&json!("not_found"), &json!(list)));
}

#[test]
fn an_integration_nobody_connected_says_who_connects_it_and_where() {
    let machine = Machine::new();
    machine.logged_in("clinic", "A");
    let ask = "sura affiliations lookup --document-type CC --document-number 123 --json";
    let refuse = |status: u16, code: &str, command: &str| {
        let problem = json!({ "status": status, "code": code, "title": "What the API says." }).to_string();
        machine.answers(move |_| answer(status, &[], problem.clone()));
        machine.run(command).failure()
    };
    // Each service has its own way to say it.
    for (status, code) in [
        (404, "CONNECTION_NOT_FOUND"),
        (403, "FEATURE_NOT_ENABLED"),
        (409, "CONNECTION_NOT_CONFIGURED"),
        (502, "ACCESS_UNAVAILABLE"),
        (403, "CREDENTIALS_REJECTED"),
        (409, "CREDENTIALS_REJECTED"),
        (422, "CREDENTIALS_REJECTED"),
        (422, "LOGIN_FORM_RETURNED"),
        (409, "PASSWORD_CHANGE_REQUIRED"),
        (502, "PORTAL_CREDENTIALS_REJECTED"),
        (422, "PROVIDER_ACCOUNT_INACTIVE"),
        (409, "REAUTHENTICATION_REQUIRED"),
    ] {
        let failure = refuse(status, code, ask);
        assert_eq!(failure["reason"], "integration_not_connected", "{code}");
        assert_eq!(failure["message"], "There is no working connection to sura in Clinic A.");
        assert_eq!(
            (&failure["status"], &failure["userActionRequired"]),
            (&json!("action_required"), &json!(true))
        );
        assert_eq!(failure["data"]["integration"], "sura");
        assert_eq!(failure["data"]["url"], "https://nido.getarbol.com/integrations?open=sura");
        assert_eq!(
            (&failure["data"]["code"], &failure["data"]["httpStatus"]),
            (&json!(code), &json!(status))
        );
    }
    let shown = machine.run(ask.trim_end_matches(" --json")).err;
    assert!(
        shown.contains("An administrator of Clinic A connects it in https://nido.getarbol.com"),
        "{shown}"
    );
    // What else is missing is still what it was, and so is a product's own connection.
    assert_eq!(refuse(404, "NOT_FOUND", ask)["reason"], "not_found");
    let product = format!("caoba appointments get {APPOINTMENT} --json");
    assert_eq!(refuse(404, "CONNECTION_NOT_FOUND", &product)["reason"], "not_found");
}

#[test]
fn an_account_the_insurer_refused_is_asked_once() {
    let machine = Machine::new();
    machine.logged_in("clinic", "A");
    let refuse = |code: &'static str, command: &str| {
        machine.answers(move |_| answer(502, &[], json!({ "code": code }).to_string()));
        let before = machine.sent().len();
        let failure = machine.run(command).failure();
        (failure["reason"].clone(), failure["retryable"].clone(), machine.sent().len() - before)
    };
    let read = "sura services list --json";
    let change = "sura appointments cancel --document-type CC --document-number 00000 --starts-at 2030-01-02T08:00:00-05:00 --yes --json";
    let not_connected = (json!("integration_not_connected"), Value::Null, 1);
    assert_eq!(refuse("PORTAL_CREDENTIALS_REJECTED", read), not_connected);
    assert_eq!(refuse("PORTAL_CREDENTIALS_REJECTED", change), not_connected);
    // The same status with another code is still a failure of the moment.
    assert_eq!(refuse("PORTAL_UNAVAILABLE", read), (json!("api_error"), json!(true), 3));
    assert_eq!(refuse("PORTAL_UNAVAILABLE", change), (json!("unknown_outcome"), json!(false), 1));
}

#[test]
fn a_failure_that_says_not_to_repeat_it_is_asked_once() {
    let machine = Machine::new();
    machine.logged_in("clinic", "A");
    let ask = "sanitas affiliations lookup --document-type CC --document-number 1234567 --json";
    // A sign-in whose answer was lost: another one may lock the account of the insurer.
    for (retryable, sent) in [(false, 1), (true, 3)] {
        let problem = json!({ "status": 502, "code": "SIGN_IN_OUTCOME_UNKNOWN", "retryable": retryable });
        machine.answers(move |_| answer(502, &[], problem.to_string()));
        let before = machine.sent().len();
        let failure = machine.run(ask).failure();
        assert_eq!(
            (&failure["reason"], &failure["retryable"], machine.sent().len() - before),
            (&json!("api_error"), &json!(retryable), sent)
        );
    }
}

#[test]
fn with_several_accounts_of_an_insurer_somebody_chooses_one() {
    // A lookup sends it in the address, or in the body when it is a POST.
    let account_of = |sent: &Sent| {
        sent.query("connectionId").or_else(|| sent.json()["connectionId"].as_str().map(String::from))
    };
    let account = |id: &str, name: &str| json!({ "id": id, "name": name, "ready": true });
    let serve = |agenda: Value| {
        let sura = json!([account("res_north", "Sede Norte"), account("res_south", "Sede Sur")]);
        let integrations = json!({ "data": [
            { "id": "sura", "name": "SURA", "accounts": sura },
            { "id": "sura-agenda", "name": "SURA Agenda", "accounts": agenda },
        ] });
        move |sent: &Sent| match account_of(sent).as_deref() {
            _ if sent.path() == "/v1/integrations" => ok(integrations.clone()),
            Some(id @ ("res_north" | "res_south")) => ok(json!({ "connectionId": id })),
            Some(_) => answer(404, &[], json!({ "code": "CONNECTION_NOT_FOUND" }).to_string()),
            None => {
                answer(409, &[], json!({ "code": "CONNECTION_REQUIRED", "title": "Several." }).to_string())
            }
        }
    };
    let machine = Machine::with(serve(json!([account("res_agenda", "Agenda")])));
    machine.logged_in("clinic", "A");
    let ask = "sura affiliations lookup --document-type CC --document-number 123";
    // The catalogue may still be of a release of the API without the list of what is connected.
    let is_listed = catalog::command(CONNECTIONS).is_some();

    // Nobody takes one for whoever cannot be asked: it says which there are, and the same command with a blank.
    let refused = machine.run(&format!("{ask} --json"));
    let failure = refused.failure();
    assert_eq!((refused.code, &failure["reason"]), (2, &json!("missing_connection")));
    assert_eq!(failure["message"], "There are several accounts of sura in Clinic A.");
    let connections = &failure["data"]["connections"];
    if is_listed {
        assert_eq!(
            connections[1],
            json!({ "id": "res_south", "name": "Sede Sur", "ready": true, "integration": "SURA" })
        );
    }
    assert_eq!(connections.as_array().map(Vec::len), is_listed.then_some(2));
    let next = failure["next"].as_array().unwrap().last().unwrap();
    assert_eq!(next["command"], format!("arbol {ask} --json --connection <CONNECTION>"));

    // Naming it is one request, and one that is not of the organization is said by its id.
    let before = machine.sent().len();
    let named = machine.run(&format!("{ask} --connection res_south --json")).json();
    assert_eq!((&named["connectionId"], machine.sent().len()), (&json!("res_south"), before + 1));
    let unknown = machine.run(&format!("{ask} --connection res_other --json")).failure();
    assert_eq!(
        (&unknown["reason"], &unknown["message"]),
        (&json!("not_found"), &json!("There is no account res_other of sura in Clinic A."))
    );

    // A person at the terminal chooses, and the same request goes with that one.
    machine.at(At::Terminal).set("ARBOL_ACCESSIBLE", "1").typing("2\n");
    let ran = machine.run(ask);
    if is_listed {
        assert_eq!((ran.code, account_of(machine.sent().last().unwrap()).as_deref()), (0, Some("res_south")));
        for said in
            ["Which account of SURA?", "1. Sede Norte", &format!("arbol {ask} --connection res_south")]
        {
            assert!(ran.err.contains(said), "{said}: {}", ran.err);
        }
        // One service may be two integrations, and then each account says of which it is.
        machine.answers(serve(json!([account("res_1", "Uno"), account("res_2", "Dos")]))).typing("1\n");
        let both = machine.run(ask).err;
        assert!(both.contains("1. SURA · Sede Norte") && both.contains("4. SURA Agenda · Dos"), "{both}");
    } else {
        assert_eq!(ran.code, 2, "{ran:?}");
    }
}

#[test]
fn any_request_can_be_sent_as_it_is() {
    let machine = Machine::with(|sent| match sent.method.as_str() {
        "GET" => answer(200, &[("x-request-id", "req_1")], "{\"exact\":  1.0}"),
        "PATCH" => answer(422, &[], "{\"code\":\"NO\"}"),
        _ => answer(204, &[], ""),
    });
    machine.logged_in("clinic", "A");
    let exact = machine.run("api /v1/caoba/appointments -X GET -F limit=2 -f q=ana");
    assert_eq!((exact.out.as_str(), exact.err.as_str()), ("{\"exact\":  1.0}", ""));
    assert_eq!(machine.sent()[0].url, format!("{API}/v1/caoba/appointments?limit=2&q=ana"));
    assert!(
        machine.run("api /v1/caoba/appointments -i").out.starts_with("HTTP 200\nx-request-id: req_1\n\n{")
    );
    machine.run("api /v1/saman/agents -X POST -F count=3 -F on=true -f text=3 -F tags=[\"a\"]");
    let sent = machine.sent().pop().unwrap();
    assert_eq!(sent.json(), json!({ "count": 3, "on": true, "tags": ["a"], "text": "3" }));
    let refused = machine.run("api /v1/saman/agents/1 -X PATCH -F a=1 --json");
    assert_eq!((refused.code, refused.out.as_str()), (1, "{\"code\":\"NO\"}"));
    let before = machine.sent().len();
    assert_eq!(machine.run("api /v1/saman/agents/1 -X DELETE --json").reason(), "confirmation_required");
    for line in ["api https://example.com/v1/x", "api v2/x", "api /v1/x -H Authorization:mine", "api"] {
        assert_eq!(machine.run(line).code, 2, "{line}");
    }
    assert_eq!(machine.sent().len(), before);
    let endpoints = machine.run("api list --json").json();
    let list = json!({ "method": "GET", "path": "/v1/caoba/appointments", "command": "arbol caoba appointments list" });
    assert!(endpoints["endpoints"].as_array().unwrap().contains(&list));
}

#[test]
fn debug_says_the_route_of_a_request_and_not_the_ids_in_it() {
    let machine = Machine::with(|_| ok(json!({})));
    machine.logged_in("mine", "Mine");
    for (line, said) in [
        ("amate patients get CC-00000", "GET uva.getarbol.com/v1/amate/patients/{patientId}"),
        ("api /v1/amate/patients/CC-00000?q=CC-00000", "GET uva.getarbol.com/v1/amate/patients/{patientId}"),
        ("api /v1/saman/knowledge/search", "GET uva.getarbol.com/v1/saman/knowledge/search"),
        // No operation has it, so nothing tells an id from a name.
        ("api /v1/unknown/CC-00000", "GET uva.getarbol.com (a path that no command of this CLI has)"),
    ] {
        let ran = machine.run(&format!("{line} --debug"));
        assert_eq!(ran.code, 0, "{ran:?}");
        assert_eq!(ran.err.lines().next(), Some(format!("debug: {said}").as_str()), "{line}");
        assert!(!ran.err.contains("00000"), "{ran:?}");
    }
}

#[test]
fn a_day_is_the_organizations_and_its_offset_travels() {
    let machine = Machine::with(whose);
    machine.logged_in("clinic", "A");
    let sent = |line: &str| {
        let ran = machine.run(line);
        assert_eq!(ran.code, 0, "{ran:?}");
        let sent = machine.sent().pop().unwrap();
        (sent.query("startsAt[gte]").unwrap_or_default(), sent.query("startsAt[lte]").unwrap_or_default())
    };
    // The last day of a range is all of it, so one day is asked for as people say it, and the API counts it whole.
    assert_eq!(
        sent("caoba appointments list --since 2026-12-23 --until 2026-12-23"),
        ("2026-12-23".into(), "2026-12-23".into())
    );
    assert_eq!(
        sent("caoba appointments list --until 2026-12-23T18:30 --since 2026-12-23").1,
        "2026-12-23T18:30:00-05:00"
    );
    let today = plan(&machine, "visoft appointments list --starts-on today");
    let day = jiff::Timestamp::now().in_tz("America/Bogota").unwrap().date();
    assert!(today["url"].as_str().unwrap().ends_with(&format!("?startsOn={day}")), "{today}");
    // An optional time is read like any other.
    let bulletin = plan(&machine, "saman bulletins create --text x --ends-at 2026-12-25");
    assert_eq!(bulletin["body"]["endsAt"], "2026-12-26T00:00:00-05:00", "what ends on a day takes all of it");
    // Whoever reads the answer sees which days it is of.
    machine.at(At::Terminal).set("NO_COLOR", "1");
    let shown = machine.run("caoba appointments list --since 2026-12-23T08:00").err;
    assert!(shown.contains("Since           2026-12-23 08:00 -05"), "{shown}");
    let shown = machine.run("caoba appointments list --since today").err;
    assert!(shown.contains(&format!("Since           {day}\n")), "{shown}");
    machine.at(At::Script);
    // A range with nothing in it is a mistake, not an empty list.
    let before = machine.sent().len();
    let backwards = machine.run("caoba appointments list --since today --until 7d");
    assert!(
        backwards.code == 2 && backwards.err.contains("A time to come has a +, such as +7d."),
        "{backwards:?}"
    );
    assert!(
        machine
            .run("caoba appointments list --since someday")
            .err
            .contains("--since must be a time, such as")
    );
    assert_eq!(machine.sent().len(), before);
}

#[test]
fn an_api_key_asks_its_organization_for_its_hours_only_when_it_needs_them() {
    let machine = Machine::with(|sent| match sent.path().as_str() {
        "/v1/saman/organization" => ok(json!({ "id": "org_Key", "timeZone": "America/Bogota" })),
        _ => whose(sent),
    });
    machine.set("ARBOL_API_KEY", "sk_synthetic");
    assert_eq!(machine.run("caoba appointments list --since 24h --json").code, 0);
    assert_eq!(machine.sent().len(), 1);
    assert_eq!(machine.run("caoba appointments list --since 2026-12-23 --json").code, 0);
    assert_eq!(machine.sent().len(), 2, "a day written whole is one in every time zone");
    assert_eq!(machine.run("caoba appointments list --since 2026-12-23T08:00 --json").code, 0);
    assert_eq!(machine.sent().len(), 4);
    let asked = machine.sent().pop().unwrap().query("startsAt[gte]");
    assert_eq!(asked.as_deref(), Some("2026-12-23T08:00:00-05:00"));
    // One that may not read them writes the time whole, and nothing is guessed.
    machine.answers(|_| answer(403, &[], ""));
    let refused = machine.run("caoba appointments list --since today --json").failure();
    assert_eq!(refused["reason"], "missing_input");
    assert!(contains(&refused["message"], "--since needs the organization's time zone"), "{refused}");
    // A key that is refused, or an API that does not answer, is what went wrong, and not the day.
    let today = "caoba appointments list --since today --json";
    machine.answers(|_| answer(401, &[], ""));
    assert_eq!(machine.run(today).reason(), "invalid_credential");
    machine.answers(|_| Err(Lost::Unsent("The connection was refused".into())));
    let unsent = machine.run(today).failure();
    assert_eq!((&unsent["reason"], &unsent["retryable"]), (&json!("network_error"), &json!(true)));
    machine.answers(|_| answer(503, &[], ""));
    let failed = machine.run(today).failure();
    assert_eq!((&failed["reason"], &failed["retryable"]), (&json!("api_error"), &json!(true)));
    // Nobody signed in is what keeps a day from being known.
    machine.unset("ARBOL_API_KEY");
    assert_eq!(machine.run("caoba appointments list --since today --json").reason(), "login_required");
}

#[test]
fn a_profile_asks_again_for_the_hours_nobody_could_tell_it() {
    let machine = Machine::with(whose);
    machine.logged_in("clinic", "A");
    let new = |config: &mut Config| {
        let profile = config.profiles.get_mut("clinic").unwrap();
        (profile.organization.time_zone, profile.known) = (None, false);
        Ok(())
    };
    Config::change(&machine.context(&[]).0, new).unwrap();
    let today = "caoba appointments list --since today --json";
    for (status, reason) in [(401, "login_required"), (429, "rate_limited"), (503, "api_error")] {
        machine.answers(move |_| answer(status, &[], ""));
        assert_eq!(machine.run(today).reason(), reason, "{status}");
    }
    // What needs no day is not kept from being asked, and neither is the profile from being chosen.
    machine.answers(|sent| match sent.path().as_str() {
        "/v1/saman/organization" => answer(503, &[], ""),
        _ => whose(sent),
    });
    assert_eq!(machine.run("caoba appointments list --json").code, 0);
    assert_eq!(machine.run("switch clinic --json").code, 0);
    machine.answers(|sent| match sent.path().as_str() {
        "/v1/saman/organization" => ok(json!({ "id": "org_A", "timeZone": "America/Bogota" })),
        _ => whose(sent),
    });
    assert_eq!(machine.run(today).code, 0);
    assert!(machine.config().profiles["clinic"].known);
}

#[test]
fn a_change_has_a_key_of_its_own_and_is_repeated_with_it() {
    let machine = Machine::with(|_| Err(Lost::TimedOut));
    machine.logged_in("clinic", "A");
    let save = "manglar saved-queries create --name visits --sql select --description Visits --data {\"parameters\":[]} --json";
    let failure = machine.run(save).failure();
    let sent = machine.sent();
    assert_eq!(sent.len(), 1, "it is never sent again on its own");
    let key = sent[0].json()["idempotencyKey"].as_str().unwrap().to_string();
    assert!(key.len() == 32 && key.chars().all(|c| c.is_ascii_hexdigit()));
    // Repeating it is safe with that key, so the failure gives the command that has it.
    assert_eq!((&failure["reason"], &failure["retryable"]), (&json!("unknown_outcome"), &json!(true)));
    assert_eq!(failure["data"]["idempotencyKey"], key.as_str());
    let again = failure["next"][0]["command"].as_str().unwrap();
    assert!(again.ends_with(&format!(" --json --idempotency-key {key}")), "{again}");
    machine.run(&format!("{save} --idempotency-key {key}"));
    assert_eq!(machine.sent()[1].json()["idempotencyKey"], key.as_str());
    machine.run(save);
    assert_ne!(machine.sent()[2].json()["idempotencyKey"], key.as_str());
}

#[test]
fn a_change_to_repeat_is_quoted_so_that_a_shell_sends_the_same_words() {
    let machine = Machine::with(|_| Err(Lost::TimedOut));
    machine.logged_in("clinic", "A");
    let save = ["manglar", "saved-queries", "create", "--name", "visits", "--sql", "select", "--description"];
    for (description, typed) in [
        ("TA>140", "\"TA>140\""),
        ("<90", "\"<90\""),
        ("<>", "\"<>\""),
        ("a&b", "\"a&b\""),
        ("text~'Ana Paz' AND messageCount>=3", "\"text~'Ana Paz' AND messageCount>=3\""),
        ("Visits", "Visits"),
    ] {
        let words = [&save[..], &[description, "--data", "{\"parameters\":[]}", "--json"]].concat();
        let failure = machine.args(&words).failure();
        let again = failure["next"][0]["command"].as_str().unwrap();
        assert!(again.contains(&format!(" --description {typed} --data ")), "{again}");
    }
}

#[test]
fn a_question_that_gets_no_answer_leaves_nothing_to_check() {
    let machine = Machine::with(|_| Err(Lost::Unknown("reset".into())));
    machine.logged_in("clinic", "A");
    let lookup = "manglar patients lookup --document-type CC --document-number 1234567 --json";
    let failure = machine.run(lookup).failure();
    assert_eq!((&failure["reason"], &failure["retryable"]), (&json!("network_error"), &json!(true)));
    // It is a POST, so nothing sends it again on its own.
    assert_eq!(machine.sent().len(), 1);
    machine.answers(|_| answer(503, &[], ""));
    assert_eq!(machine.run(lookup).reason(), "api_error");
    // A read says how many times it was tried.
    let shown = machine.answers(|_| Err(Lost::Unknown("reset".into()))).run("caoba appointments list").err;
    assert!(shown.contains("Retries         2"), "{shown}");
}

#[test]
fn an_option_known_by_another_name_leads_to_its_own() {
    let machine = Machine::new();
    for (line, suggestion) in [
        ("caoba appointments list --from today", "--since"),
        ("caoba appointments list --resource-id x", "--resource"),
        ("caoba appointments list --resourceId x", "--resource"),
        ("caoba appointments list --cursor x", "--next"),
        ("saman conversations list --startingAfter x", "--next"),
        ("saman conversations list --ending-before x", "--previous"),
        ("saman conversations search --page x", "--next"),
        ("saman conversations list --startedAt[gte] x", "--since"),
        ("saman conversations list --started-at-lte x", "--until"),
        ("saman conversations list --startedAt[lt] x", "--started-at-lt"),
        ("caoba appointments list --format json", "--json"),
        ("caoba appointments list -o json", "--json"),
        ("caoba appointments list --org x", "--organization"),
        ("caoba appointments list --token x", "--api-key-stdin"),
        ("caoba appointments create --body x", "--data"),
        ("caoba appointments create --file x", "--input"),
        ("caoba waitlist join --patientIdentity.name x", "--patient-identity-name"),
        ("caoba waitlist join --patient-name x", "--patient-identity-name"),
        ("caoba appointments create --patient.name x", "--patient-identity-name"),
        ("caoba appointments create --patient-id x", "--patient"),
        ("caoba appointments list --startsAt[gte] x", "--since"),
        ("caoba appointments list --starts-at-lte x", "--until"),
        ("saman agents create --settings.voice x", "--settings"),
        ("saman files create --attachment x", "--file"),
        ("saman agents get --agent-id x", "arbol saman agents get <agent>"),
    ] {
        let failure = machine.run(&format!("{line} --json")).failure();
        assert_eq!(
            (&failure["reason"], &failure["data"]["suggestion"]),
            (&json!("unknown_option"), &json!(suggestion)),
            "{line}"
        );
    }
    let both = machine.run("caoba appointments create --data {} --input x --json").failure();
    assert_eq!(both["message"], "Can't use --data with --input.");
    let wait = machine.run("caoba appointments list --timeout soon --json").failure();
    assert_eq!(wait["message"], "--timeout must be from 1s to 1h, such as 30s or 5m.");
}

#[test]
fn a_value_that_starts_with_a_hyphen_goes_after_an_equals_sign() {
    let machine = Machine::new();
    let send = "saman conversations messages create cnv_01m45h8q2rf3t9w6y7z0b1c2d3 --dry-run --json";
    let send: Vec<&str> = send.split(' ').collect();
    for text in ["-v", "--version", "- Bring your order", "-5"] {
        let failure = machine.args(&[&send[..], &["--text", text]].concat()).failure();
        assert!(contains(&failure["message"], "--text needs a value."), "{text}: {failure}");
        assert!(contains(&failure["message"], "--text=<VALUE>"), "{text}: {failure}");
        let whole = format!("--text={text}");
        let planned = machine.args(&[&send[..], &[whole.as_str()]].concat()).json();
        assert_eq!(planned["body"]["parts"][0]["text"], text);
    }
    let find = "manglar codes list --catalog cie10";
    for (options, message) in [
        ("-q -x", "--query=<VALUE>."),
        ("--query colera --limit -v", "--limit=<VALUE>."),
        // These have their value, and the mistake is another.
        ("--query colera --limit -5 --bogus", "Unknown option --bogus for arbol manglar codes list."),
        ("--query=-x --bogus", "Unknown option --bogus for arbol manglar codes list."),
    ] {
        let failure = machine.run(&format!("{find} {options} --json")).failure();
        assert!(failure["message"].as_str().unwrap().ends_with(message), "{options}: {failure}");
    }
    let piped = machine.run("caoba appointments create --input - --bogus --json").failure();
    assert!(contains(&piped["message"], "Unknown option --bogus"), "{piped}");
    for line in ["-v", "caoba appointments list --all -v", "caoba appointments list --limit 5 --version"] {
        assert_eq!(machine.run(line).out, machine.run("--version").out, "{line}");
    }
}

#[test]
fn a_credential_goes_in_by_a_pipe_and_never_comes_out() {
    // An API that repeats what it was given does not make the CLI say it.
    let given = json!({ "type": "bearer", "token": "hunter2" });
    let answered = json!({ "id": "mcp_1", "name": "Mail", "authentication": given.clone() });
    let machine = Machine::with(move |_| ok(answered.clone()));
    machine.logged_in("clinic", "A").typing(&given.to_string());
    let line =
        "saman integrations create --name Mail --url https://mcp.example.com --authentication - --json";
    let created = machine.run(line);
    assert!(!created.out.contains("hunter2") && !created.err.contains("hunter2"), "{created:?}");
    assert_eq!(created.json()["name"], "Mail");
    assert_eq!(machine.sent()[0].json()["authentication"], given);
    machine.typing(&given.to_string());
    let planned = machine.run(&format!("{line} --dry-run"));
    assert!(!planned.out.contains("hunter2") && planned.json()["body"]["name"] == "Mail", "{planned:?}");
    // Nor does it say one that it refuses.
    for wrong in ["{\"type\":\"bearer\",\"token\":\"hunter2", "{\"type\":\"bearer\",\"token\":\"hunter2 x\"}"]
    {
        let refused = machine.typing(wrong).run(line);
        assert!(refused.code == 2 && !refused.err.contains("hunter2"), "{refused:?}");
    }
}
