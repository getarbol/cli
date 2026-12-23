//! Packs what Forge generated (`generated/*.json`) into the binary: a small index of the commands, which
//! every run reads, and the commands and their schemas, compressed, which only the runs that need them open.

use std::{env, fs, io::Write, path::Path};

use flate2::{Compression, write::DeflateEncoder};
use serde_json::{Map, Value};

fn main() {
    println!("cargo:rerun-if-changed=generated");
    println!("cargo:rerun-if-env-changed=ARBOL_CLI_VERSION");
    let out = env::var("OUT_DIR").expect("cargo sets OUT_DIR");
    let read = |name: &str| -> Map<String, Value> {
        let text =
            fs::read_to_string(Path::new("generated").join(name)).expect("run `bun run generate` first");
        serde_json::from_str(&text).expect("generated JSON")
    };
    let write = |name: &str, bytes: &[u8]| fs::write(Path::new(&out).join(name), bytes).expect("OUT_DIR");
    let pack = |name: &str, value: &Map<String, Value>| {
        let mut encoder = DeflateEncoder::new(Vec::new(), Compression::best());
        encoder.write_all(serde_json::to_string(value).expect("JSON").as_bytes()).expect("memory");
        write(name, &encoder.finish().expect("memory"));
    };
    let commands = read("commands.json");
    let index: Vec<(&String, &Value, &Value)> = commands
        .iter()
        .filter(|(_, command)| command["hidden"] != true)
        .map(|(name, command)| (name, &command["title"], &command["operation"]))
        .collect();
    write("index.json", serde_json::to_string(&index).expect("JSON").as_bytes());
    pack("commands.deflate", &commands);
    pack("schemas.deflate", &read("schemas.json"));
    println!(
        "cargo:rustc-env=ARBOL_RELEASE={}",
        read("generation.json")["release"].as_str().expect("a release")
    );
}
