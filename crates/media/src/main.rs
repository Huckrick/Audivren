use std::path::Path;
fn execute(args: &[String]) -> Result<serde_json::Value, String> {
    if args.len() != 3 {
        return Err("USAGE: audivren-media <probe|build> <project-relative-file>".into());
    }
    let root = Path::new(".");
    let path = audivren_media::project_path(root, &args[2], false)?;
    let bytes = audivren_media::read_bounded(
        &path,
        if args[1] == "build" {
            65536
        } else {
            256 * 1024 * 1024
        },
    )?;
    match args[1].as_str() {
        "probe" => {
            let audio = audivren_media::decode_lossless(&bytes)?;
            Ok(
                serde_json::json!({"sourceHash":audivren_media::sha256(&bytes),"pcm":audivren_media::probe(&audio)}),
            )
        }
        "build" => audivren_media::build(
            root,
            serde_json::from_slice(&bytes).map_err(|_| "INVALID_REQUEST")?,
        ),
        _ => Err("UNKNOWN_COMMAND".into()),
    }
}
fn main() {
    match execute(&std::env::args().collect::<Vec<_>>()) {
        Ok(value) => println!("{}", serde_json::json!({"ok":true,"value":value})),
        Err(code) => {
            eprintln!("{}", serde_json::json!({"ok":false,"error":{"code":code}}));
            std::process::exit(1);
        }
    }
}
