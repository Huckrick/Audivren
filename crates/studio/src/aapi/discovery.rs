use super::{random_token, sha256, Outcome};
use serde_json::json;
use std::{
    fs::{self, DirBuilder, OpenOptions},
    io::Write,
    path::{Path, PathBuf},
};

pub(super) struct Discovery {
    pub fingerprint: String,
    file: PathBuf,
}

impl Discovery {
    pub fn publish(directory: &Path, id: &str, address: &str) -> Outcome<Self> {
        let mut builder = DirBuilder::new();
        builder.recursive(true);
        let mut options = OpenOptions::new();
        options.create_new(true).write(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt, PermissionsExt};
            builder.mode(0o700);
            options.mode(0o600);
            builder
                .create(directory)
                .map_err(|_| "AAPI_DISCOVERY_FAILED")?;
            let metadata = fs::symlink_metadata(directory).map_err(|_| "AAPI_DISCOVERY_FAILED")?;
            if !metadata.is_dir() || metadata.permissions().mode() & 0o077 != 0 {
                return Err("AAPI_DISCOVERY_PERMISSIONS".into());
            }
        }
        #[cfg(not(unix))]
        builder
            .create(directory)
            .map_err(|_| "AAPI_DISCOVERY_FAILED")?;

        let secret = random_token()?;
        let file = directory.join(format!("{id}.json"));
        let temporary = directory.join(format!(".{id}.tmp"));
        let payload = serde_json::to_vec(&json!({
            "version": 1,
            "sessionId": id,
            "endpoint": format!("http://{address}/aapi/v1"),
            "registrationToken": secret,
        }))
        .map_err(|_| "AAPI_DISCOVERY_FAILED")?;
        let mut writer = options
            .open(&temporary)
            .map_err(|_| "AAPI_DISCOVERY_FAILED")?;
        let written = writer.write_all(&payload);
        drop(writer);
        if written
            .and_then(|()| fs::rename(&temporary, &file))
            .is_err()
        {
            let _ = fs::remove_file(&temporary);
            return Err("AAPI_DISCOVERY_FAILED".into());
        }
        Ok(Self {
            fingerprint: sha256(secret.as_bytes()),
            file,
        })
    }

    pub fn remove(&self) {
        let _ = fs::remove_file(&self.file);
    }
}

impl Drop for Discovery {
    fn drop(&mut self) {
        self.remove();
    }
}
