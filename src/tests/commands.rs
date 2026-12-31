//! The command line itself: names, help, search, completion and what is refused.

use super::*;
use crate::{api::catalog, cli::search, failure::Reason};

#[test]
fn every_operation_of_the_api_has_a_command_of_its_own() {
    let services: std::collections::BTreeSet<&str> =
        catalog::index().iter().filter_map(|entry| entry.name.split(' ').next()).collect();
    let providers = catalog::providers();
    assert_eq!(
        services.into_iter().filter(|name| !providers.contains(name)).collect::<Vec<_>>(),
        ["amate", "caoba", "integrations", "manglar", "saman"]
    );
    let catalog = Machine::new().run("help --all --json").json();
    let commands = catalog["commands"].as_array().unwrap();
    let path = |command: &Value| {
        command["path"]
            .as_array()
            .unwrap()
            .iter()
            .map(|word| word.as_str().unwrap())
            .collect::<Vec<_>>()
            .join(" ")
    };
    let operations: std::collections::BTreeSet<&str> =
        commands.iter().filter_map(|command| command["operation"].as_str()).collect();
    assert_eq!(operations.len(), catalog::index().len());
    let find = |name: &str| {
        commands.iter().find(|command| path(command) == name).unwrap_or_else(|| panic!("{name}"))
    };
    for name in [
        "caoba appointments list",
        "saman agents publish",
        "manglar sql run",
        "manglar catalogs medicines get",
        "visoft patients lookup",
        "whoami",
        "profiles switch",
    ] {
        find(name);
    }
    let others = commands.iter().filter(|command| command["effect"] != "delete");
    let asks: Vec<String> = others.filter(|command| command["confirmation"].is_string()).map(path).collect();
    assert_eq!(asks, ["saman campaigns start", "sura appointments cancel", "visoft appointments cancel"]);
    for command in commands {
        // An action is a word of its own, never fused to its resource.
        let name = path(command);
        assert!(!name.contains("list-") && !name.contains("get-") && !name.contains("create-"), "{name}");
        assert!(command["effect"] != "delete" || command["confirmation"].is_string(), "{name}");
        // What an example types is there to be typed.
        let options = command["options"].as_array().unwrap();
        for example in command["examples"].as_array().into_iter().flatten() {
            let example = example.as_str().unwrap();
            assert!(example.starts_with(&format!("arbol {name}")), "{example}");
            for word in example.split(' ').filter(|word| word.starts_with("--")) {
                assert!(options.iter().any(|option| option["name"] == word), "{example}");
            }
        }
        for option in options {
            let option = option["name"].as_str().unwrap();
            let foreign = ["--cursor", "--search", "--q"].contains(&option)
                || option == "--from" && command["effect"] == "read";
            assert!(name == "api" || !foreign, "{name} {option}");
        }
    }
    let reasons = catalog["reasons"].as_array().unwrap();
    assert_eq!(reasons.len(), Reason::ALL.len());
    assert!(reasons.contains(&json!({
        "reason": "missing_organization", "exitCode": 2,
        "meaning": "There are several organizations and none was named",
    })));
}

#[test]
fn a_mistake_gets_one_suggestion_and_does_nothing() {
    let machine = Machine::new();
    for (line, suggestion) in [
        ("caoba appointments lst", "arbol caoba appointments list"),
        // The names of the API and of the SDKs lead to the command.
        ("caoba list-appointments", "arbol caoba appointments list"),
        ("caoba.listAppointments", "arbol caoba appointments list"),
        ("caoba.appointments.list", "arbol caoba appointments list"),
        ("caoba listAppointments", "arbol caoba appointments list"),
        ("saman agents.publish", "arbol saman agents publish"),
        ("saman.agents.versions.restore", "arbol saman agents versions restore"),
        ("manglar run-sql", "arbol manglar sql run"),
        ("conversations.messages.create", "arbol saman conversations messages create"),
        ("profles", "arbol profiles"),
        // The service left out, or one of a thing for many.
        ("agents list", "arbol saman agents list"),
        ("appointment list", "arbol caoba appointments list"),
        ("bulletins", "arbol saman bulletins"),
    ] {
        let ran = machine.run(&format!("{line} --json"));
        let failure = ran.failure();
        assert_eq!((ran.code, &failure["reason"]), (2, &json!("unknown_command")), "{line}");
        assert_eq!(failure["data"]["suggestion"], suggestion, "{line}");
    }
    let failure = machine.run("caoba appointments list --limt 3 --json").failure();
    assert_eq!(
        (&failure["reason"], &failure["data"]["suggestion"]),
        (&json!("unknown_option"), &json!("--limit"))
    );
    let failure = machine.run("caoba appointments get --json").failure();
    assert_eq!(
        (&failure["reason"], &failure["data"]["missing"]),
        (&json!("missing_input"), &json!(["<appointment>"]))
    );
    for line in ["help nothing", "caoba nothing --help", "saman agents nothing"] {
        assert_eq!(machine.run(&format!("{line} --json")).reason(), "unknown_command", "{line}");
    }
    let mistyped = machine.run("caoba appointments list --status booked").err;
    assert!(mistyped.contains("--status must be one of tentative, scheduled"), "{mistyped}");
}

#[test]
fn a_product_has_one_name_here_and_in_its_reference() {
    let machine = Machine::new();
    for product in ["caoba", "saman"] {
        let help = machine.run(&format!("{product} --help")).out;
        assert!(help.contains(&format!("https://docs.getarbol.com/api/{product}/")), "{help}");
    }
    assert_eq!(machine.run("agenda --json").reason(), "unknown_command");
    // The page of an operation is where its id says, however deep its resource is.
    for (command, page) in [
        ("caoba appointments list", "caoba/appointments/list"),
        ("manglar sql run", "manglar/run-sql"),
        ("saman agents versions list", "saman/agents/versions/list"),
        ("saman reports send-daily", "saman/reports/send-daily"),
        ("sura appointments cancel", "sura/appointments/cancel"),
        ("integrations list", "integrations/list"),
    ] {
        let help = machine.run(&format!("{command} --help")).out;
        assert!(help.contains(&format!("https://docs.getarbol.com/api/{page}/\n")), "{help}");
    }
}

#[test]
fn an_integration_is_a_command_by_its_own_name() {
    let machine = Machine::new();
    let help = machine.run("sura affiliations lookup --help").out;
    assert!(help.contains("Usage: arbol sura affiliations lookup"), "{help}");
    let ask = "affiliations lookup --document-type CC --document-number 1234567 --dry-run --json";
    let short = machine.run(&format!("sura {ask}")).json();
    assert!(short["operation"].as_str().unwrap().starts_with("integrations.sura."), "{short}");
    for long in ["integrations sura", "integration sura", "--organization x integrations sura"] {
        assert_eq!(machine.run(&format!("{long} {ask}")).json()["url"], short["url"], "{long}");
    }
    assert_eq!(machine.run("integrations sura affiliations lookup --help").out, help);
    assert_eq!(machine.run("help integrations sura affiliations lookup").out, help);
    assert!(machine.run("sura --help").out.contains("https://docs.getarbol.com/api/sura/"));
    // What is of all of them stays together, and says which there are.
    assert!(machine.run("integrations list --help").out.contains("Usage: arbol integrations list"));
    let all = machine.run("integrations --help").out;
    for name in catalog::providers() {
        assert!(all.contains(name), "{name}: {all}");
        // None takes the place of a command of the CLI's own.
        assert_eq!(machine.run(&format!("{name} --help --json")).json()["path"], json!([name]));
    }
    assert_eq!(machine.run("integrations nobody --json").reason(), "unknown_command");
}

#[test]
fn help_needs_nothing_and_wins_over_everything_else() {
    let machine = Machine::new();
    machine.logged_in("clinic", "A");
    assert_eq!(machine.run("logout --help --profile clinic --unused").code, 0);
    assert_eq!(machine.config().profiles.len(), 1);
    for line in ["", "help", "caoba", "caoba appointments", "setup", "sura", "whoami --help", "help switch"] {
        let ran = machine.run(line);
        assert!(ran.code == 0 && ran.out.contains("Usage: arbol") && ran.err.is_empty(), "{line}: {ran:?}");
        assert!(!ran.out.contains('\u{1b}'), "{line}");
    }
    // Every way to ask says the same, whatever alias was typed.
    let help = machine.run("caoba appointments list --help").out;
    for line in
        ["help caoba appointments list", "caoba appointment ls -h", "caoba appointments list --limit 3 -h"]
    {
        assert_eq!(machine.run(line).out, help, "{line}");
    }
    // An example is copied as it is: on one line, asking for nothing the CLI already knows.
    let help = machine.run("amate arbi documents create --help").out;
    assert!(help.contains("\n  arbol amate arbi documents create --file <FILE>\n"), "{help}");
    for (width, line) in
        [(40, "caoba appointments list --help"), (80, "saman agents create --help"), (120, "saman")]
    {
        machine.width.set(width);
        let help = machine.at(At::Terminal).set("NO_COLOR", "1").run(line).out;
        let example = help.find("Examples:").unwrap_or(help.len());
        // An option's own name is never broken.
        let text = help[..example].lines().skip(1).filter(|text| !text.trim_start().starts_with('-'));
        let widest = text.max_by_key(|text| text.chars().count()).unwrap();
        assert!(widest.chars().count() <= width, "{line} at {width}: {widest}");
    }
}

#[test]
fn patient_help_preserves_fhir_primitive_companions() {
    let machine = Machine::new();
    let help = machine.run("help visoft patients lookup --all --json").json();
    let schemas = &help["components"]["schemas"];
    let name = &schemas["VisoftHumanName"]["properties"];
    assert_eq!(name["family"]["type"], "string");
    assert_eq!(name["_family"]["$ref"], "#/components/schemas/VisoftElement");
    assert_eq!(name["_given"]["items"]["anyOf"][1]["type"], "null");
    assert!(schemas["VisoftElement"].is_object());
}

#[test]
fn a_program_reads_help_as_json() {
    let machine = Machine::new();
    let help = machine.run("saman agents list --help --json").json();
    assert_eq!((&help["path"], &help["effect"]), (&json!(["saman", "agents", "list"]), &json!("read")));
    assert!(help["inputSchema"].is_object());
    let options = help["options"].as_array().unwrap();
    let limit = options.iter().find(|option| option["name"] == "--limit").unwrap();
    assert_eq!(
        (&limit["short"], &limit["type"], &limit["field"]),
        (&json!("-n"), &json!("integer"), &json!("limit"))
    );
    // The schemas of an answer are most of a command's help: it names their fields, and the command that adds them.
    assert!(help.get("resultSchema").is_none() && help.get("components").is_none());
    assert_eq!(help["resultItems"], "data");
    let fields = help["resultFields"].as_array().unwrap();
    assert!(fields.contains(&json!("id")) && fields.contains(&json!("settings.closure")), "{fields:?}");
    let next = help["next"][0]["command"].as_str().unwrap();
    assert_eq!(next, "arbol help saman agents list --all --json");
    let whole = machine.run(next.strip_prefix("arbol ").unwrap()).json();
    assert_eq!(whole["inputSchema"], help["inputSchema"]);
    assert_eq!(whole["resultSchema"]["$ref"], "#/components/schemas/SamanAgentList");
    assert!(whole["components"]["schemas"]["SamanAgentList"].is_object());
    // The list's own --all does not ask for them.
    assert_eq!(machine.run("saman agents list --all --help --json").json(), help);
    // What the input refers to stays, and so does the schema of an answer without fields to name.
    let schemas = machine.run("saman agents create --help --json").json()["components"]["schemas"].clone();
    assert!(schemas["SamanAgentSettingsInput"].is_object() && schemas.get("SamanAgent").is_none());
    let types = machine.run("manglar definitions list --help --json").json();
    assert!(types["components"]["schemas"]["ManglarDefinitionList"].is_object() && types["next"].is_null());
    assert_eq!(machine.run("caoba appointments list --version --json").json()["version"], "dev");
    assert_eq!(machine.run("-v").out, "dev\n");
}

#[test]
fn search_finds_a_command_by_what_it_does_or_by_its_name_in_the_api() {
    let machine = Machine::new();
    let first = |query: &str| {
        let found = machine.args(&["help", "search", query, "--json"]).json();
        assert!(found["commands"].as_array().unwrap().len() <= 10);
        let path = found["commands"][0]["path"].as_array().unwrap().iter();
        path.map(|word| word.as_str().unwrap()).collect::<Vec<_>>().join(" ")
    };
    assert_eq!(first("saman.agents.publish"), "saman agents publish");
    assert_eq!(first("switch profile"), "profiles switch");
    // The name of an operation, as the API or an SDK writes it, is that one.
    assert_eq!(first("caoba.appointments.list"), "caoba appointments list");
    assert_eq!(first("caoba.listAppointments"), "caoba appointments list");
    // People ask in the language they work in, and make mistakes.
    assert_eq!(first("list appointments"), "caoba appointments list");
    assert_eq!(first("listar citas"), "caoba appointments list");
    assert_eq!(first("reprogamar una cita"), "caoba appointments reschedule");
    // The clinic's own caoba before an insurer's, unless the insurer is named.
    assert_eq!(first("cancelar cita"), "caoba bookings cancel");
    assert_eq!(first("cancelar cita sura"), "sura appointments cancel");
    // Looking comes first, unless the question asks for a change.
    assert_eq!(first("whatsapp templates"), "saman channels templates list");
    assert_eq!(first("bloquear un número"), "saman suppressions create");
    let nothing = machine.run("help search zzzz");
    assert!(
        nothing.code == 0 && nothing.out.is_empty() && nothing.err.contains("No commands match \"zzzz\"")
    );
}

#[test]
fn search_answers_what_people_and_agents_type() {
    let commands = search::every();
    let questions = include_str!("questions.txt").lines().filter(|line| !line.starts_with('#'));
    let places: Vec<(&str, Option<usize>)> = questions
        .filter_map(|line| line.split_once(" = "))
        .map(|(question, answers)| {
            let answers: Vec<&str> = answers.split(", ").collect();
            let known = |answer: &&str| commands.iter().any(|said| said.path == **answer);
            assert!(answers.iter().any(known), "{question}: no command of {answers:?} is left");
            let found = search::ranked(question, &commands).unwrap_or_default();
            (question, found.iter().position(|said| answers.contains(&said.path.as_str())))
        })
        .collect();
    let within = |places_: usize| {
        let found = places.iter().filter(|(_, at)| at.is_some_and(|at| at < places_)).count();
        found * 100 / places.len()
    };
    let missed: Vec<&str> =
        places.iter().filter(|(_, at)| at.is_none()).map(|(question, _)| *question).collect();
    assert!(within(1) >= 80 && within(5) >= 90, "{}% first, {}% in five", within(1), within(5));
    assert!(within(10) >= 94, "{}% found; not {missed:#?}", within(10));
}

#[test]
fn each_shell_gets_a_completion_script() {
    for shell in ["bash", "elvish", "fish", "powershell", "zsh"] {
        let ran = Machine::new().run(&format!("completion {shell}"));
        assert!(ran.code == 0 && ran.out.contains("ARBOL_COMPLETE"), "{ran:?}");
        // A zsh nobody configured loads what it completes with.
        assert_eq!(ran.out.starts_with("#compdef arbol\n(( $+functions[compdef] ))"), shell == "zsh");
    }
}

#[test]
fn the_skill_agents_read_only_names_commands_that_exist() {
    let skill = include_str!("../../skills/arbol-cli/SKILL.md");
    let codes: Vec<&str> = Reason::ALL.iter().map(|reason| reason.code()).collect();
    let table = skill.lines().filter(|line| line.starts_with("| `"));
    for word in table.flat_map(|line| line.split('|').nth(1).unwrap().split('`').skip(1).step_by(2)) {
        assert!(codes.contains(&word), "{word}");
    }
    let readme = include_str!("../../README.md");
    let machine = Machine::new();
    let lines = skill.lines().chain(readme.lines()).map(str::trim).filter(|line| line.starts_with("arbol "));
    for line in lines {
        let words: Vec<String> = line.split(' ').skip(1).map(String::from).collect();
        let typed: Vec<String> =
            words.iter().take_while(|word| !word.starts_with(['-', '<', '/', '"'])).cloned().collect();
        let (path, _) = crate::cli::known_path(&typed);
        assert!(!path.is_empty(), "{line}");
        let options =
            words.iter().filter(|word| word.starts_with("--")).map(|word| word.split('=').next().unwrap());
        let help = machine.run(&format!("{path} --help --json")).json();
        for option in options.filter(|option| *option != "--help") {
            assert!(contains(&help["options"], &format!("\"{option}\"")), "{line}: {option}");
        }
    }
}

#[test]
fn setup_teaches_agents_and_leaves_other_skills_alone() {
    let machine = Machine::new();
    let folder = machine.home.path().join("project");
    fs::create_dir(&folder).unwrap();
    // Changing directory is the process's: the only test that does it runs the command in its own place.
    let here = std::env::current_dir().unwrap();
    let line = format!("setup skills --cwd {} --json", folder.display());
    let first = machine.run(&line).json();
    let again = machine.run(&line).json();
    let ours = folder.join(".claude/skills/arbol-cli/SKILL.md");
    let latin1 = b"---\nname: mi-gu\xeda\n---\n";
    let skill = fs::read(&ours).unwrap();
    fs::write(&ours, latin1).unwrap();
    let refused = machine.run(&line);
    let kept = fs::read(&ours).unwrap();
    fs::write(&ours, skill).unwrap();
    std::env::set_current_dir(here).unwrap();
    assert_eq!((refused.reason(), kept.as_slice()), ("conflict".into(), &latin1[..]));
    assert_eq!((&first["outcome"], &again["outcome"]), (&json!("added"), &json!("unchanged")));
    for place in [".agents", ".claude"] {
        let skill = fs::read_to_string(folder.join(place).join("skills/arbol-cli/SKILL.md")).unwrap();
        assert!(skill.starts_with("---\nname: arbol-cli\n"));
    }
}
