use audivren_project::{validate_document, DocumentKind, MAX_DOCUMENT_BYTES};
use serde_json::json;
use std::{env, fs::File, io::Read, process::ExitCode};

fn main() -> ExitCode {
    let args: Vec<_> = env::args().skip(1).collect();
    let kind = match args.first().map(String::as_str) {
        Some("project") => DocumentKind::Project,
        Some("manifest") => DocumentKind::Manifest,
        Some("bank") => DocumentKind::Bank,
        _ => {
            eprintln!("Usage: audivren-project <project|manifest|bank> <file>");
            return ExitCode::from(2);
        }
    };
    if args.len() != 2 {
        eprintln!("Expected document kind and file");
        return ExitCode::from(2);
    }
    let mut bytes = Vec::new();
    let read = File::open(&args[1]).and_then(|f| {
        f.take(MAX_DOCUMENT_BYTES as u64 + 1)
            .read_to_end(&mut bytes)
    });
    if read.is_err() {
        println!(
            "{}",
            json!({"ok":false,"errors":[{"code":"LOAD_FAILED","detail":"Cannot read input"}]})
        );
        return ExitCode::from(1);
    }
    match validate_document(kind, &bytes) {
        Ok(()) => {
            println!("{}", json!({"ok":true,"kind":args[0]}));
            ExitCode::SUCCESS
        }
        Err(errors) => {
            println!("{}", json!({"ok":false,"errors":errors}));
            ExitCode::from(1)
        }
    }
}
