//! What is shown, to whom, and on which stream.

use super::*;

/// A list that says where its next page starts, with a cursor.
const AGENDAS: &str = "gmedic agendas list";

fn page(from: u64, size: u64, last: u64) -> Answer {
    let end = (from + size - 1).min(last);
    let item = |number: u64| json!({ "id": format!("agd_{number}") });
    let next = (end < last).then(|| (end + 1).to_string());
    ok(json!({
        "object": "list",
        "data": (from..=end).map(item).collect::<Vec<_>>(),
        "pageInfo": { "hasNextPage": next.is_some(), "nextCursor": next },
    }))
}

/// A hundred and forty agendas, in pages of the size asked for.
fn many() -> Machine {
    let machine = Machine::with(|sent| {
        let number =
            |name: &str, default: u64| sent.query(name).map_or(default, |text| text.parse().unwrap());
        page(number("cursor", 1), number("limit", 25), 140)
    });
    machine.logged_in("clinic", "A");
    machine
}

/// Four hundred conversations, as a list that says only whether there are more: the ones after an item, or before it.
fn conversations() -> Machine {
    let machine = Machine::with(|sent| {
        let number = |name: &str| sent.query(name).map(|id| id.trim_start_matches("cnv_").parse().unwrap());
        let size: u64 = number("limit").unwrap_or(10);
        let (from, to) = match (number("startingAfter"), number("endingBefore")) {
            (_, Some(before)) => (before.saturating_sub(size).max(1), before - 1),
            (after, None) => (after.unwrap_or(0) + 1, (after.unwrap_or(0) + size).min(400)),
        };
        let back = sent.query("endingBefore").is_some();
        ok(json!({
            "object": "list", "url": "/v1/saman/conversations",
            "hasMore": if back { from > 1 } else { to < 400 },
            "data": (from..=to).map(|number| json!({ "id": format!("cnv_{number:026}") })).collect::<Vec<_>>(),
        }))
    });
    machine.logged_in("clinic", "A");
    machine
}

/// The numbers of the ids of a list, and of the command that goes on.
fn numbers(list: &Value) -> Vec<u64> {
    let id = |item: &Value| item["id"].as_str().unwrap().trim_start_matches("cnv_").parse().unwrap();
    list["data"].as_array().unwrap().iter().map(id).collect()
}

fn count(list: &Value) -> usize {
    list["data"].as_array().unwrap().len()
}

#[test]
fn a_limit_is_the_total_and_no_more_is_asked_for() {
    let machine = many();
    let limits = |line: &str| {
        let before = machine.sent().len();
        let list = machine.run(&format!("{AGENDAS} {line} --json")).json();
        let sent = machine.sent()[before..].iter().map(|sent| sent.query("limit")).collect::<Vec<_>>();
        (count(&list), sent.into_iter().map(|limit| limit.unwrap_or_default()).collect::<Vec<_>>())
    };
    assert_eq!(limits(""), (25, vec![String::new()]));
    assert_eq!(limits("--limit 3"), (3, vec!["3".into()]));
    assert_eq!(limits("--limit 124"), (124, vec!["100".into(), "24".into()]));
    assert_eq!(limits("--limit 9000"), (140, vec!["100".into(), "100".into()]));
    assert_eq!(limits("--all"), (140, vec!["100".into(), "100".into()]));
    assert_eq!(machine.run(&format!("{AGENDAS} --all --limit 3 --json")).code, 2);
    // The next page is a command, ready to run.
    let list = machine.run(&format!("{AGENDAS} --limit 2 --json")).json();
    assert_eq!(list["next"][0]["command"], format!("arbol {AGENDAS} --limit 2 --json --next 3"));
    let next = machine.run(&format!("{AGENDAS} --limit 2 --json --next 3")).json();
    assert_eq!(next["data"][0]["id"], "agd_3");
}

#[test]
fn a_page_that_fails_leaves_nothing_on_stdout() {
    let machine = many();
    machine.answers(|sent| match sent.query("cursor") {
        None => page(1, 100, 140),
        Some(_) => answer(400, &[], json!({ "code": "BAD", "title": "Bad." }).to_string()),
    });
    let failure = machine.run(&format!("{AGENDAS} --all --json")).failure();
    assert_eq!(
        (&failure["reason"], &failure["data"]["rowsFetched"]),
        (&json!("invalid_request"), &json!(100))
    );
    // One that is no page, that starts where another did, or that has more after it and does not say where.
    let endless = |cursor: Value| json!({ "data": [{ "id": "a" }], "pageInfo": { "hasNextPage": true, "nextCursor": cursor } });
    for second in [json!({}), json!([]), endless(json!("101")), endless(Value::Null)] {
        machine.answers(move |sent| match sent.query("cursor") {
            None => page(1, 100, 140),
            Some(_) => ok(second.clone()),
        });
        let failure = machine.run(&format!("{AGENDAS} --all --json")).failure();
        assert_eq!(failure["reason"], "invalid_response");
        assert!(failure["data"]["rowsFetched"].as_u64() >= Some(100), "{failure}");
    }
    // So is one that goes on after an item and always ends in the same one.
    machine.answers(|_| ok(json!({ "object": "list", "data": [{ "id": "a" }], "hasMore": true })));
    let failure = machine.run("caoba appointments list --all --json").failure();
    assert_eq!(failure["reason"], "invalid_response");
}

#[test]
fn a_list_read_backwards_goes_on_backwards() {
    // As the API answers it: the items before a place, or the last ones, in the list's own order.
    let machine = Machine::with(|sent| {
        assert_eq!(sent.query("direction").as_deref(), Some("backward"));
        let number = |name: &str| sent.query(name).map(|text| text.parse::<u64>().unwrap());
        let (end, size) = (number("cursor").unwrap_or(141), number("limit").unwrap());
        let start = end.saturating_sub(size).max(1);
        let cursor = |at: u64| (start < end).then(|| at.to_string());
        ok(json!({
            "data": (start..end).map(|number| json!({ "id": number })).collect::<Vec<_>>(),
            "pageInfo": {
                "hasNextPage": number("cursor").is_some(), "nextCursor": cursor(end - 1),
                "hasPreviousPage": start > 1, "previousCursor": cursor(start),
            },
        }))
    });
    machine.logged_in("clinic", "A");
    let list = |line: &str| machine.run(&format!("{AGENDAS} --direction backward {line} --json")).json();
    let ids = |list: Value| -> Vec<u64> {
        list["data"].as_array().unwrap().iter().map(|item| item["id"].as_u64().unwrap()).collect()
    };
    assert_eq!(ids(list("--all")), (1..141).collect::<Vec<_>>());
    assert_eq!(ids(list("--next 141 --all")), (1..141).collect::<Vec<_>>());
    assert_eq!(ids(list("--next 4 --limit 5")), [1, 2, 3]);
    assert_eq!(ids(list("--next 1 --all")), [0; 0]);
    let last = list("--next 141 --limit 2");
    assert!(last["next"][0]["command"].as_str().unwrap().ends_with("--limit 2 --json --next 139"), "{last}");
}

#[test]
fn a_list_goes_on_after_its_last_item_and_back_before_its_first() {
    let machine = conversations();
    let id = |number: u64| format!("cnv_{number:026}");
    let list = |line: &str| machine.run(&format!("saman conversations list {line} --json")).json();
    let next = |list: &Value| list["next"][0]["command"].as_str().unwrap_or_default().to_string();
    assert_eq!(numbers(&list("--all")), (1..=400).collect::<Vec<_>>());
    let asked: Vec<_> =
        machine.sent().iter().map(|sent| (sent.query("limit"), sent.query("startingAfter"))).collect();
    let page = |after: Option<u64>| (Some("100".to_string()), after.map(id));
    assert_eq!(asked, [page(None), page(Some(100)), page(Some(200)), page(Some(300))]);
    let some = list("--limit 150");
    assert_eq!((numbers(&some), &some["hasMore"]), ((1..=150).collect(), &json!(true)));
    let line = "arbol saman conversations list --limit 150 --json --next ";
    assert_eq!(next(&some), format!("{line}{}", id(150)));
    // The command it gives is the next page, and takes the place of the one that was typed.
    let more = list(&format!("--limit 150 --next {}", id(150)));
    assert_eq!((numbers(&more), next(&more)), ((151..=300).collect(), format!("{line}{}", id(300))));
    let last = list(&format!("--limit 150 --next {}", id(300)));
    assert_eq!((numbers(&last), next(&last)), ((301..=400).collect(), "".into()));
    // Back from an item, each page is in the list's order, and the one before it goes first.
    let back = list(&format!("--previous {} --limit 150", id(301)));
    assert_eq!(numbers(&back), (151..=300).collect::<Vec<_>>());
    let line = "arbol saman conversations list --limit 150 --json --previous ";
    assert_eq!(next(&back), format!("{line}{}", id(151)));
    let first = list(&format!("--previous={} --limit 150", id(151)));
    assert_eq!((numbers(&first), next(&first)), ((1..=150).collect(), "".into()));
    assert_eq!(numbers(&list(&format!("--previous {} --all", id(301)))), (1..=300).collect::<Vec<_>>());
    assert_eq!(machine.sent().pop().unwrap().query("endingBefore"), Some(id(101)));
}

#[test]
fn a_search_goes_on_by_the_page_it_was_given_with_the_words_that_were_typed() {
    let query = "text~'Ana Paz' AND outcome:\"failure\" AND messageCount>=3";
    let machine = Machine::with(move |sent| {
        assert_eq!(
            (sent.path().as_str(), sent.query("query").as_deref()),
            ("/v1/saman/conversations/search", Some(query))
        );
        let page: u64 = sent.query("page").map_or(1, |page| page.trim_start_matches("pag_").parse().unwrap());
        ok(json!({
            "object": "search_result", "url": "/v1/saman/conversations/search", "hasMore": page < 3,
            "nextPage": (page < 3).then(|| format!("pag_{}", page + 1)), "data": [{ "id": format!("cnv_{page}") }],
        }))
    });
    machine.logged_in("clinic", "A");
    let search = |more: &[&str]| {
        machine.args(&[&["saman", "conversations", "search", "--query", query], more].concat())
    };
    let all = search(&["--all", "--json"]).json();
    assert_eq!(
        (numbers(&all), &all["hasMore"], &all["nextPage"]),
        (vec![1, 2, 3], &json!(false), &Value::Null)
    );
    assert!(all.get("next").is_none(), "{all}");
    let one = search(&["--limit", "1", "--next", "pag_2", "--json"]).json();
    assert_eq!(numbers(&one), [2]);
    // The words go as they are, to the API and in what goes on.
    let argv = &one["next"][0]["argv"];
    assert_eq!((&argv[5], &argv[9], &argv[10]), (&json!(query), &json!("--next"), &json!("pag_3")), "{argv}");
    let planned = search(&["--dry-run", "--json"]).json()["url"].as_str().unwrap().to_string();
    let planned = url::Url::parse(&planned).unwrap();
    assert_eq!(planned.query_pairs().next().unwrap(), ("query".into(), query.into()));
}

#[test]
fn a_feed_stops_when_there_is_no_more_and_says_where_to_go_on_another_day() {
    // It always gives a page to go on from, also at its end.
    let machine = Machine::with(|sent| {
        let page: u64 = sent.query("page").map_or(1, |page| page.trim_start_matches("pag_").parse().unwrap());
        let changed: Vec<Value> =
            if page < 3 { vec![json!({ "id": format!("cnv_{page}") })] } else { vec![] };
        ok(json!({
            "object": "list", "url": "/v1/saman/conversations/changes", "hasMore": page < 3,
            "nextPage": format!("pag_{}", (page + 1).min(3)), "data": changed,
        }))
    });
    machine.logged_in("clinic", "A").set("NO_COLOR", "1");
    let feed = "saman conversations changes list";
    let all = machine.run(&format!("{feed} --all --json")).json();
    assert_eq!((numbers(&all), &all["nextPage"], machine.sent().len()), (vec![1, 2], &json!("pag_3"), 3));
    assert!(all.get("next").is_none(), "{all}");
    let one = machine.run(&format!("{feed} --limit 1 --json")).json();
    assert_eq!(one["next"][0]["command"], format!("arbol {feed} --limit 1 --json --next pag_2"));
    // A person sees it once: as the command that goes on, or as what to keep.
    let some = machine.at(At::Terminal).run(&format!("{feed} --limit 1")).err;
    assert!(some.contains("--next pag_2") && !some.contains("Next Page"), "{some}");
    let end = machine.run(&format!("{feed} --next pag_3")).err;
    assert!(end.contains("pag_3") && !end.contains("Next page:") && !end.contains("/v1/saman"), "{end}");
}

#[test]
fn an_answer_without_its_list_is_never_an_empty_one() {
    let machine = many();
    for (body, cause) in [
        ("{}", "without its list"),
        (r#"{"message":"maintenance"}"#, "without its list"),
        (r#"{"data":null}"#, "without its list"),
        ("[]", "without its list"),
        ("", "without its list"),
        ("3", "neither an object nor a list"),
    ] {
        machine.answers(move |_| answer(200, &[("x-request-id", "req_1")], body));
        let failure = machine.run("caoba appointments list --json").failure();
        assert_eq!(
            (&failure["reason"], &failure["requestId"]),
            (&json!("invalid_response"), &json!("req_1"))
        );
        assert!(failure["data"]["cause"].as_str().unwrap().contains(cause), "{failure}");
    }
    machine.answers(|_| answer(200, &[], ""));
    assert_eq!(machine.run("saman organization get --json").reason(), "invalid_response");
    // An insurer may say something else instead of giving its list.
    let asked = json!({ "ok": true, "found": false, "documentType": "CC", "documentNumber": "000000" });
    machine.answers(move |_| ok(asked.clone()));
    let line = "sura appointments list --document-type CC --document-number 000000 --json";
    assert_eq!(machine.run(line).json()["found"], false);
}

#[test]
fn each_reader_gets_a_list_its_own_way() {
    let machine = Machine::with(|_| {
        let item = |id: &str| json!({ "id": id, "status": "booked", "patient": "pat_1", "patientIdentity": { "name": "Ana" } });
        ok(json!({ "object": "list", "data": [item("apt_1"), item("apt_2")], "hasMore": true }))
    });
    machine.logged_in("clinic", "A").set("NO_COLOR", "1");
    let line = "caoba appointments list --limit 2";
    let shown = machine.at(At::Terminal).run(line);
    assert_eq!(
        shown.out,
        "  ID     Status  Patient Identity  Patient\n  apt_1  booked  Ana               pat_1\n  apt_2  booked  Ana               pat_1\n"
    );
    assert!(
        shown.err.contains("Next page:\n    arbol caoba appointments list --limit 2 --next apt_2"),
        "{shown:?}"
    );
    // A pipe gets every column the API promises, always in the same place, or the ones it names.
    for place in [At::Redirected, At::Script] {
        let piped = machine.at(place).run(line).out;
        let rows: Vec<Vec<&str>> = piped.lines().map(|line| line.split('\t').collect()).collect();
        assert_eq!((rows[0][0], rows[0][2], rows[1][0], rows[2][2]), ("ID", "Status", "apt_1", "booked"));
        assert!(
            rows.iter().all(|row| row.len() == rows[0].len()) && rows[0].contains(&"Starts At"),
            "{piped}"
        );
        let named = machine.run(&format!("{line} --fields patientIdentity.name,id")).out;
        assert_eq!(named, "Patient Identity Name\tID\nAna\tapt_1\nAna\tapt_2\n");
    }
    // --json is one document and a silent stderr, wherever it is typed.
    for place in [At::Terminal, At::Redirected, At::Script] {
        let json = machine.at(place).run(&format!("{line} --json"));
        assert_eq!((count(&json.json()), json.err.as_str()), (2, ""));
        assert_eq!(json.out.lines().count() == 1, place != At::Terminal);
    }
    let chosen =
        machine.at(At::Script).run(&format!("{line} --fields patientIdentity.name,id --json")).json();
    assert_eq!(chosen["data"][0], json!({ "patientIdentity": { "name": "Ana" }, "id": "apt_1" }));
}

#[test]
fn what_comes_beside_a_list_is_said_when_it_says_something() {
    let beside = |unavailable: Value| {
        let answer = json!({ "data": [{ "id": "a" }], "unavailable": unavailable });
        let machine = Machine::with(move |_| ok(answer.clone()));
        machine.logged_in("clinic", "A");
        machine.run("caoba appointments list").err
    };
    assert!(beside(json!(["sanitas"])).contains("Unavailable     sanitas"));
    assert!(!beside(json!([])).contains("Unavailable"));
}

#[test]
fn an_empty_list_is_an_answer() {
    let machine = Machine::with(|_| ok(json!({ "data": [], "pageInfo": { "hasNextPage": false } })));
    machine.logged_in("clinic", "A");
    let said = |line: &str| {
        let ran = machine.run(line);
        assert!(ran.code == 0 && ran.out.lines().count() == 1, "only the heading: {ran:?}");
        ran.err.lines().next().unwrap().trim().to_string()
    };
    assert_eq!(said("caoba appointments list"), "No appointments in Clinic A.");
    // The first one is made by the command beside it, when there is one.
    assert!(machine.run("caoba appointments list").err.contains("arbol caoba appointments create --help"));
    assert_eq!(
        said("caoba appointments list --status scheduled"),
        "No appointments match this filter. Remove --status to see all appointments."
    );
    assert_eq!(
        said("caoba appointments list --status scheduled --payer x"),
        "No appointments match these filters."
    );
    assert_eq!(machine.run("caoba appointments list --json").json()["data"], json!([]));
    // A direction may be a filter, and what an item holds is not all there is in the organization.
    machine.answers(|_| ok(json!({ "object": "list", "data": [], "hasMore": false })));
    assert_eq!(
        said("saman conversations list --direction inbound"),
        "No conversations match this filter. Remove --direction to see all conversations."
    );
    assert_eq!(said("saman conversations messages list cnv_01m45h8q2rf3t9w6y7z0b1c2d3"), "No messages.");
}

#[test]
fn a_change_gives_a_receipt_to_a_person_and_its_id_to_a_script() {
    let machine = Machine::with(|_| ok(json!({ "id": APPOINTMENT, "status": "confirmed" })));
    machine.logged_in("clinic", "A").set("NO_COLOR", "1");
    let command =
        format!("caoba appointments change-status {APPOINTMENT} --status confirmed --expected-version 1");
    let done = machine.run(&format!("{command} --json")).json();
    assert_eq!((&done["status"], &done["outcome"]), (&json!("confirmed"), &json!("updated")));
    assert_eq!(done["next"][0]["argv"], json!(["arbol", "caoba", "appointments", "get", APPOINTMENT]));
    let script = machine.run(&command);
    assert_eq!(script.out, format!("{APPOINTMENT}\n"));
    assert!(script.err.starts_with("Updated eng_"), "{script:?}");
    let person = machine.at(At::Terminal).run(&command);
    assert_eq!(person.out, "");
    assert!(person.err.starts_with("  Organization    Clinic A\n\n✓ Updated         eng_"), "{person:?}");
    assert!(person.err.contains(&format!("Check it:\n    arbol caoba appointments get {APPOINTMENT}")));
    machine.set("ARBOL_GUIDANCE_DISABLED", "1");
    assert!(!machine.run(&command).err.contains("Check it"));
    // A link the change made is what it was for, wherever the answer has it.
    machine.answers(|_| {
        ok(json!({ "id": "chn_1", "name": "Citas", "setup": { "url": "https://example.com/s" } }))
    });
    let linked = machine.run("saman channels renew-setup chn_01m45h8q2rf3t9w6y7z0b1c2d3").err;
    assert!(linked.contains("Setup URL       https://example.com/s"), "{linked}");
    machine.answers(|_| ok(json!({ "id": APPOINTMENT, "status": "confirmed" })));
    // A question is not a change, even when it is a POST.
    machine.at(At::Script).answers(|_| ok(json!({ "success": true, "data": { "status": "active" } })));
    let line = "visoft patients lookup --document-number 1234567";
    assert_eq!(machine.run(&format!("{line} --json")).json(), json!({ "status": "active" }));
    assert_eq!(machine.run(line).out, "Status          active\n");
    // Work the API only accepted is not said to be done.
    machine.answers(|_| answer(202, &[], json!({ "id": "x" }).to_string()));
    assert_eq!(machine.run(&format!("{command} --json")).json()["outcome"], "accepted");
}

#[test]
fn a_deletion_needs_a_person_who_sees_what_goes() {
    let machine = Machine::with(|sent| match sent.method.as_str() {
        "GET" => {
            ok(json!({ "id": BULLETIN, "text": "Cerramos el lunes", "status": "active", "createdAt": "x" }))
        }
        _ => ok(json!({ "id": BULLETIN, "deleted": true })),
    });
    machine.logged_in("clinic", "A");
    let changes = |machine: &Machine| machine.sent().iter().filter(|sent| sent.method != "GET").count();
    let delete = format!("saman bulletins delete {BULLETIN}");
    let ran = machine.run(&format!("{delete} --json"));
    let failure = ran.failure();
    assert_eq!(
        (ran.code, &failure["reason"], &failure["userActionRequired"]),
        (2, &json!("confirmation_required"), &json!(true))
    );
    let effects = &failure["data"]["effects"];
    assert_eq!(
        (&effects["target"], &effects["as"]["organization"]["id"]),
        (&json!([BULLETIN]), &json!("org_A"))
    );
    assert_eq!(effects["resource"], json!({ "status": "active", "text": "Cerramos el lunes" }));
    // The approved command says where it acts, so that it cannot be another organization by then.
    assert_eq!(failure["next"][0]["command"], format!("arbol {delete} --json --yes --profile clinic"));
    assert!(failure["next"][0]["when"].as_str().unwrap().starts_with("Only after a person approves"));
    // A dry run is what a person is shown first.
    let planned = machine.run(&format!("{delete} --dry-run --json")).json();
    assert_eq!(planned["resource"]["text"], "Cerramos el lunes");
    assert!(planned["approval"].as_str().unwrap().starts_with("A person approves it first"));
    machine.at(At::Terminal);
    for no in ["n\n", "\n", ""] {
        let ran = machine.typing(no).run(&delete);
        assert_eq!(ran.code, 130, "{no:?}");
        let said = ran.err.split_whitespace().collect::<Vec<_>>().join(" ");
        assert!(said.contains("Clinic A") && said.contains("Text Cerramos el lunes"), "{ran:?}");
        assert!(said.contains("This cannot be undone."), "{ran:?}");
        assert!(ran.err.lines().all(|line| line.chars().count() <= 100), "{ran:?}");
        assert!(ran.err.contains(&format!("Delete bulletin {BULLETIN}? (y/N)")), "{ran:?}");
    }
    assert_eq!(changes(&machine), 0);
    assert_eq!(machine.typing("y\n").run(&delete).code, 0);
    let done = machine
        .at(At::Script)
        .run(&format!("saman bulletin rm {BULLETIN} -y --profile clinic --json"))
        .json();
    // What goes on from it acts in the same place.
    assert_eq!(done["outcome"], "deleted");
    assert_eq!(done["next"][0]["command"], "arbol saman bulletins list --profile clinic");
    assert_eq!(changes(&machine), 2);
    // Nobody is asked about what does not exist, and whoever may not read it approves its id.
    machine.answers(|_| answer(404, &[], ""));
    assert_eq!(machine.run(&format!("{delete} --json")).reason(), "not_found");
    machine.answers(|_| answer(403, &[], ""));
    assert_eq!(machine.run(&format!("{delete} --json")).reason(), "confirmation_required");
    let shown = machine.run(&format!("{delete} --debug")).err;
    assert!(shown.contains("debug: what it changes could not be read: permission_denied"), "{shown}");
}

#[test]
fn a_campaign_and_a_cancellation_need_a_person_too() {
    let machine = Machine::with(|sent| match sent.method.as_str() {
        "GET" => ok(json!({ "id": "x", "name": "Control de diciembre" })),
        _ => ok(json!({ "id": "x" })),
    });
    machine.logged_in("clinic", "A");
    let changes = |machine: &Machine| machine.sent().iter().filter(|sent| sent.method != "GET").count();
    let campaign = "cmp_01m45h8q2rf3t9w6y7z0b1c2d3";
    let commands = [
        format!("saman campaigns start {campaign}"),
        "visoft appointments cancel --document-number 00000 --appointment 123".into(),
        "sura appointments cancel --document-type CC --document-number 00000 --starts-at 2030-01-02T08:00:00-05:00"
            .into(),
    ];
    for command in &commands {
        let ran = machine.run(&format!("{command} --json"));
        assert_eq!((ran.code, ran.reason().as_str()), (2, "confirmation_required"), "{ran:?}");
    }
    let start = machine.run(&format!("{} --json", commands[0])).failure();
    let effects = &start["data"]["effects"];
    assert!(effects["summary"].as_str().unwrap().starts_with("Start reaching people"), "{effects}");
    assert_eq!(effects["resource"]["name"], "Control de diciembre");
    // The same request through `api` asks too, with a query or not, and what is ordinary does not.
    let request = format!("api /v1/saman/campaigns/{campaign}/start");
    for line in [format!("{request} -X POST"), format!("{request}?x=1 -X post -F a=1")] {
        assert_eq!(machine.run(&format!("{line} --json")).reason(), "confirmation_required", "{line}");
    }
    machine.at(At::Terminal);
    for command in &commands {
        assert_eq!(machine.typing("n\n").run(command).code, 130, "{command}");
    }
    machine.at(At::Script);
    assert_eq!(changes(&machine), 0);
    for command in &commands {
        assert_eq!(machine.run(&format!("{command} --yes --json")).code, 0, "{command}");
    }
    assert_eq!(machine.run(&format!("{request} -X POST --yes")).code, 0);
    assert_eq!(machine.run("api /v1/saman/campaigns -X POST -F name=x").code, 0);
    assert_eq!(changes(&machine), 5);
}

#[test]
fn a_query_is_a_table_wherever_it_is_read() {
    let machine = Machine::with(|_| {
        ok(json!({
            "columns": [{ "name": "city" }, { "name": "visits" }], "rows": [["Bogotá", 12], ["Cali", null]],
            "rowCount": 2, "computedAt": 1, "truncated": true,
        }))
    });
    machine.logged_in("clinic", "A").set("NO_COLOR", "1");
    let query = ["manglar", "sql", "run", "--sql", "select 1"];
    let shown = machine.at(At::Terminal).args(&query);
    assert_eq!(shown.out, "  city    visits\n  Bogotá  12\n  Cali\n");
    assert!(shown.err.contains("! There are more rows than these 2."), "{shown:?}");
    assert_eq!(machine.at(At::Script).args(&query).out, "city\tvisits\nBogotá\t12\nCali\t\n");
}

#[test]
fn an_answer_controls_no_terminal_and_stays_the_same_document() {
    // They clear the screen, turn the text around, and name the window.
    let title = "a\u{9b}2J\u{202e}b\u{7f}\u{1b}]0;c\u{7}";
    let acts = |c: char| c != '\n' && c.is_control() || c == '\u{202e}';
    let page = json!({ "data": [{ "id": "a", "title": title, "e\u{9b}2J": 1 }], "f\u{9b}2J": 1 });
    let raw = format!("<{title}>");
    let (exact, id) = (raw.clone(), format!("req_{title}"));
    let machine = Machine::with(move |sent| match sent.path().as_str() {
        "/v1/caoba/appointments" => answer(200, &[("x-request-id", &id)], page.to_string()),
        "/v1/raw" => answer(200, &[("x-own", &id)], exact.clone()),
        path if path.starts_with("/v1/saman/bulletins/") => ok(json!({ "text": title })),
        _ => answer(500, &[("x-request-id", &id)], json!({ "title": title }).to_string()),
    });
    machine.logged_in("clinic", "A").set("NO_COLOR", "1").at(At::Terminal);
    for line in [
        "caoba appointments list --debug",
        "caoba appointments list --json",
        "caoba appointments get eng_01m45h8q2rf3t9w6y7z0b1c2d3",
        "caoba appointments get eng_01m45h8q2rf3t9w6y7z0b1c2d3 --json",
        "api /v1/raw --include",
        "api /v1/none",
        // Its failure shows what would go.
        "saman bulletins delete bul_01m45h8q2rf3t9w6y7z0b1c2d3 --json",
    ] {
        let ran = machine.run(line);
        assert!(!format!("{}{}", ran.out, ran.err).contains(acts), "{line}: {ran:?}");
    }
    assert_eq!(machine.run("caoba appointments list --json").json()["data"][0]["title"], title);
    assert!(machine.run("api /v1/raw").out.contains("<a\\u009b2J\\u202eb\\u007f\\u001b]0;c\\u0007>"));
    // Whoever is not a terminal gets the exact bytes.
    assert_eq!(machine.at(At::Redirected).run("api /v1/raw").out, raw);
}

#[test]
fn a_list_that_gives_less_than_was_asked_says_so() {
    let machine = Machine::with(|sent| {
        assert_eq!(sent.query("limit").as_deref(), Some("50"));
        ok(json!({ "object": "list", "searchedUntil": "2026-12-30", "data": [{ "startsAt": "2026-12-23" }] }))
    });
    machine.logged_in("clinic", "A");
    let line = "caoba services first-availability list svc_00000000-0000-4000-8000-000000000001 --timezone America/Bogota --limit 900";
    let document = machine.run(&format!("{line} --json"));
    assert_eq!(document.err, "");
    assert_eq!(document.json()["warnings"][0]["reason"], "limit_clamped");
    let shown = machine.at(At::Terminal).set("NO_COLOR", "1").run(line);
    assert!(
        shown.err.contains("! This list gives 50 at most")
            && shown.err.contains("Searched Until  2026-12-30"),
        "{shown:?}"
    );
}

#[test]
fn a_person_sees_which_clinic_an_answer_is_of() {
    let machine = many();
    machine.logged_in("other", "B").set("NO_COLOR", "1").at(At::Terminal);
    let shown = machine.run("caoba appointments list --limit 1").err;
    assert!(shown.starts_with("  Organization    Clinic A\n\n"), "{shown}");
    // What was typed is not repeated.
    assert!(!machine.run("caoba appointments list --limit 1 --profile other").err.contains("Clinic B"));
    let aimed = machine.set("ARBOL_PROFILE", "other").run("caoba appointments list --limit 1").err;
    assert!(aimed.contains("Clinic B") && aimed.contains("Source          ARBOL_PROFILE"), "{aimed}");
    // With several clinics a script is told too. With one there is nothing to tell apart.
    machine.at(At::Script);
    assert!(machine.run("caoba appointments list --limit 1").err.contains("Clinic B"));
    let alone = many();
    assert!(!alone.run("caoba appointments list --limit 1").err.contains("Clinic A"));
    machine.answers(|_| ok(json!({ "id": APPOINTMENT })));
    let change =
        format!("caoba appointments change-status {APPOINTMENT} --status confirmed --expected-version 1");
    let told = machine.run(&change).err;
    assert!(told.contains("Clinic B") && told.contains("ARBOL_PROFILE"), "{told}");
}
