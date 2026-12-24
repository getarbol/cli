//! `arbol setup skills`: teach the coding agents of a project, or of this machine, how to use this CLI.

use std::{fs, path::PathBuf};

use serde_json::json;

use crate::{
    failure::{Explain, Failure, Reason, Result},
    terminal::context::Context,
};

/// The Agent Skill (https://agentskills.io) this version of the CLI carries.
const SKILL: &str = include_str!("../../skills/arbol-cli/SKILL.md");
/// Where agents look for skills: the open location, and Claude Code's.
const FOLDERS: [&str; 2] = [".agents/skills/arbol-cli", ".claude/skills/arbol-cli"];

pub fn skills(cx: &Context, global: bool, force: bool) -> Result<()> {
    let root = match global {
        true => std::env::home_dir()
            .ok_or_else(|| Failure::new(Reason::Failed, "This user has no home directory."))?,
        false => PathBuf::from("."),
    };
    let files: Vec<PathBuf> = FOLDERS.iter().map(|folder| root.join(folder).join("SKILL.md")).collect();
    let is_ours = |bytes: &[u8]| String::from_utf8_lossy(bytes).contains("\nname: arbol-cli\n");
    let differs = files.iter().find(|file| fs::read(file).is_ok_and(|bytes| !is_ours(&bytes)));
    if let Some(file) = differs.filter(|_| !force) {
        return Err(Failure::new(Reason::Conflict, format!("{} is another skill.", file.display()))
            .needs_action()
            .row("Fix", "Replace it with --force."));
    }
    let unchanged = files.iter().all(|file| fs::read_to_string(file).is_ok_and(|text| text == SKILL));
    for file in &files {
        let what = format!("Couldn't write {}", file.display());
        fs::create_dir_all(file.parent().expect("a folder")).explain(Reason::Failed, &what)?;
        fs::write(file, SKILL).explain(Reason::Failed, &what)?;
    }
    if cx.json() {
        let outcome = if unchanged { "unchanged" } else { "added" };
        return cx.print_json(&json!({ "files": files, "outcome": outcome }));
    }
    cx.done(
        if unchanged { "Unchanged" } else { "Added" },
        "arbol-cli, the skill that teaches agents this CLI",
    );
    files.iter().for_each(|file| cx.row("File", &file.display().to_string()));
    Ok(())
}
