use anyhow::{ensure, Result};
use std::path::Path;
pub fn stamp(p: &Path) -> Result<String> {
    identity(&p.symlink_metadata()?)
}
pub fn identity(m: &std::fs::Metadata) -> Result<String> {
    ensure!(m.is_file(), "Not a regular file");
    #[cfg(unix)]
    let identity = {
        use std::os::unix::fs::MetadataExt;
        (m.dev(), m.ino())
    };
    #[cfg(not(unix))]
    let identity = (0, 0);
    Ok(format!("{:?}-{}-{:?}", identity, m.len(), m.modified()?))
}
