use audivren_compiler::{BuildOptions, CompilerHost};
use serde_json::json;
use std::{collections::BTreeMap, path::PathBuf, sync::atomic::AtomicBool};
fn main() {
    let args: Vec<_> = std::env::args().skip(1).collect();
    if args.len() < 2 || args.len() > 3 {
        eprintln!("Usage: audivren-compiler <project-root> <project-file> [options.json]");
        std::process::exit(2);
    }
    if args[0] == "--preflight" {
        let result = audivren_media::read_bounded(
            std::path::Path::new(&args[1]),
            audivren_project::MAX_DOCUMENT_BYTES as u64,
        )
        .map_err(|_| audivren_compiler::err("READ_FAILED"))
        .and_then(|b| {
            serde_json::from_slice(&b).map_err(|_| audivren_compiler::err("INVALID_PROJECT"))
        })
        .and_then(|p| {
            audivren_compiler::preflight(p, args.get(2).map(String::as_str).unwrap_or("opus"))
        });
        match result {
            Ok(report) => println!("{}", json!({"ok":true,"value":report})),
            Err(error) => {
                println!("{}", json!({"ok":false,"error":error}));
                std::process::exit(2);
            }
        }
        return;
    }
    let root = PathBuf::from(&args[0]);
    let tools = std::env::var_os("AUDIVREN_TOOLCHAIN_ROOT")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../.."));
    let cancelled = AtomicBool::new(false);
    let site = BTreeMap::new();
    let host = CompilerHost {
        project_root: &root,
        toolchain_root: &tools,
        cancelled: &cancelled,
        site_files: &site,
        progress: &|_, _, _| {},
    };
    let result = (|| {
        let options = if let Some(path) = args.get(2) {
            let file = audivren_media::project_path(&root, path, false)
                .map_err(|_| audivren_compiler::err("INVALID_PATH"))?;
            let bytes = audivren_media::read_bounded(&file, 65536)
                .map_err(|_| audivren_compiler::err("READ_FAILED"))?;
            serde_json::from_slice(&bytes)
                .map_err(|_| audivren_compiler::err("INVALID_BUILD_OPTIONS"))?
        } else {
            BuildOptions::default()
        };
        host.compile_file(&args[1], &options)
    })();
    match result {
        Ok(output) => println!("{}", json!({"ok":true,"value":output})),
        Err(error) => {
            eprintln!("{}", json!({"ok":false,"error":error}));
            std::process::exit(1);
        }
    }
}
