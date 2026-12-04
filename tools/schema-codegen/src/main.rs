use std::{
    env,
    error::Error,
    fs,
    io::Write,
    path::PathBuf,
    process::{Command, Stdio},
};

fn main() -> Result<(), Box<dyn Error>> {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..");
    let output = env::args()
        .nth(1)
        .map(PathBuf::from)
        .unwrap_or_else(|| root.join("crates/project/src/generated"));
    fs::create_dir_all(&output)?;
    let schema_dir = env::args()
        .nth(2)
        .map(PathBuf::from)
        .ok_or("Usage: schema-codegen <output> <normalized-schema-input>")?;
    for (file, name) in [
        ("project", "AuthoringProject"),
        ("manifest", "RuntimeManifest"),
        ("bank", "RuntimeBank"),
    ] {
        let schema: serde_json::Value = serde_json::from_str(&fs::read_to_string(
            schema_dir.join(format!("{file}.json")),
        )?)?;
        if schema["title"] != name {
            return Err("Schema root title mismatch".into());
        }
        let mut types = typify::TypeSpace::default();
        types.add_root_schema(serde_json::from_value(schema)?)?;
        let code = format!(
            "// Generated from protocol.schema.json; do not edit.\n{}",
            types.to_stream()
        );
        let mut child = Command::new("rustfmt")
            .args(["--edition", "2021", "--emit", "stdout"])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()?;
        child
            .stdin
            .take()
            .ok_or("rustfmt stdin unavailable")?
            .write_all(code.as_bytes())?;
        let result = child.wait_with_output()?;
        if !result.status.success() {
            return Err("rustfmt failed during schema generation".into());
        }
        fs::write(output.join(format!("{file}.rs")), result.stdout)?;
    }
    Ok(())
}
