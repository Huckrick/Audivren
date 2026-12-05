fn main() {
    println!("cargo:rerun-if-changed=../studio-ui/dist/index.html");
    println!("cargo:rerun-if-changed=../studio-ui/dist/app.js");
    println!("cargo:rerun-if-changed=../studio-ui/dist/style.css");
    println!("cargo:rerun-if-changed=../studio-ui/dist/fonts");
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "studio_command",
            "aapi_control",
            "project_choose",
            "media_choose",
            "media_import_bytes",
            "studio_quit",
        ]),
    ))
    .expect("Tauri build configuration");
}
