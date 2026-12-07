//! `fmd` command launcher: starts FoliaMD.exe located in the same directory
//! as this binary, so a directory added to PATH can launch the app with `fmd`.
// Hide the console window that would otherwise flash when fmd.exe is launched
// from the Run dialog / Start menu search. Kept visible in debug builds so
// the error messages below are readable during development.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::env;
use std::path::PathBuf;
use std::process::Command;

fn find_main_exe() -> Option<PathBuf> {
    let dir = env::current_exe().ok()?.parent()?.to_path_buf();
    // Bundled installs ship the main binary as FoliaMD.exe; a plain
    // `cargo build` in src-tauri produces folia.exe next to fmd.exe.
    for name in ["FoliaMD.exe", "folia.exe"] {
        let candidate = dir.join(name);
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

fn main() {
    let exe = match find_main_exe() {
        Some(exe) => exe,
        None => {
            eprintln!(
                "fmd: FoliaMD.exe not found next to {}",
                env::current_exe()
                    .map(|p| p.display().to_string())
                    .unwrap_or_else(|_| "fmd.exe".to_string())
            );
            std::process::exit(1);
        }
    };
    if let Err(err) = Command::new(&exe).args(env::args().skip(1)).spawn() {
        eprintln!("fmd: failed to launch {}: {err}", exe.display());
        std::process::exit(1);
    }
}
