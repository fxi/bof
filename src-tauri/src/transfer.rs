// Filesystems such as exFAT do not implement Darwin's exclusive rename.
// Never fall back to a check followed by an overwriting rename.
use crate::stamp::stamp;
use anyhow::{ensure, Context, Result};
use sha2::{Digest, Sha256};
use std::io::{Read, Seek, Write};
use std::{
    collections::HashSet,
    fs,
    path::{Path, PathBuf},
};

#[cfg(target_os = "macos")]
fn rename_new(a: &Path, b: &Path) -> std::io::Result<()> {
    use std::ffi::{c_char, CString};
    extern "C" {
        fn renamex_np(from: *const c_char, to: *const c_char, flags: u32) -> i32;
    }
    let from = CString::new(a.as_os_str().as_encoded_bytes())?;
    let to = CString::new(b.as_os_str().as_encoded_bytes())?;
    const RENAME_EXCL: u32 = 4;
    if unsafe { renamex_np(from.as_ptr(), to.as_ptr(), RENAME_EXCL) } == 0 {
        Ok(())
    } else {
        Err(std::io::Error::last_os_error())
    }
}
#[cfg(not(target_os = "macos"))]
fn rename_new(_: &Path, _: &Path) -> std::io::Result<()> {
    Err(std::io::ErrorKind::Unsupported.into())
}
fn destination(root: &Path, name: &str) -> Result<PathBuf> {
    ensure!(
        !name.is_empty()
            && !name.contains(['/', '\\', ':', '\0'])
            && Path::new(name).file_name() == Some(name.as_ref()),
        "Invalid output filename"
    );
    let path = root.join(name);
    ensure!(!path.try_exists()?, "Already exists: {name}");
    Ok(path)
}
// Validate the entire selection before touching the first file.
pub fn preflight(
    root: &Path,
    entries: Vec<(PathBuf, String)>,
) -> Result<Vec<(PathBuf, PathBuf, String)>> {
    ensure!(!entries.is_empty(), "Select photos first");
    directory(root)?;
    let mut plan = Vec::new();
    let mut seen = HashSet::new();
    for (src, expected) in entries {
        ensure!(
            stamp(&src)? == expected && src.canonicalize()? == src,
            "Original changed: {}",
            src.display()
        );
        let dst = destination(
            root,
            src.file_name()
                .and_then(|s| s.to_str())
                .context("Invalid name")?,
        )?;
        ensure!(
            seen.insert(dst.to_string_lossy().to_lowercase()),
            "Output filenames collide"
        );
        plan.push((src, dst, expected));
    }
    Ok(plan)
}

pub fn directory(p: &Path) -> Result<()> {
    ensure!(
        p.symlink_metadata()?.is_dir() && p.canonicalize()? == p,
        "Unsafe directory {}",
        p.display()
    );
    Ok(())
}
#[cfg(test)]
fn checksum(path: &Path) -> Result<String> {
    let mut f = fs::File::open(path)?;
    hash_stream(&mut f, None)
}
fn hash_stream(file: &mut fs::File, mut out: Option<&mut fs::File>) -> Result<String> {
    let mut hash = Sha256::new();
    let mut block = vec![0; 1024 * 1024];
    loop {
        let n = file.read(&mut block)?;
        if n == 0 {
            break;
        }
        hash.update(&block[..n]);
        if let Some(ref mut dst) = out {
            dst.write_all(&block[..n])?
        }
    }
    Ok(format!("{:x}", hash.finalize()))
}

#[cfg(unix)]
fn same_file(fd: &fs::File, path: &Path) -> Result<bool> {
    use std::os::unix::fs::MetadataExt;
    let a = fd.metadata()?;
    let b = path.symlink_metadata()?;
    Ok(b.is_file() && a.dev() == b.dev() && a.ino() == b.ino())
}
#[cfg(not(unix))]
fn same_file(fd: &fs::File, path: &Path) -> Result<bool> {
    let a = fd.metadata()?;
    let b = path.symlink_metadata()?;
    Ok(b.is_file() && a.len() == b.len() && a.created()? == b.created()?)
}

// Save a durable receipt before unlinking the source. A copy receives a new
// inode, so neither rollback nor Undo may rely on the source's old stamp.
pub fn send(
    src: &Path,
    dst: &Path,
    identity: &str,
    copy: bool,
    receipt: impl FnOnce(&str, &str) -> Result<()>,
) -> Result<String> {
    directory(src.parent().context("Source folder missing")?)?;
    directory(dst.parent().context("Destination folder missing")?)?;
    ensure!(stamp(src)? == identity, "File changed: {}", src.display());
    if !copy {
        match rename_new(src, dst) {
            Ok(()) => return stamp(dst),
            Err(e)
                if matches!(
                    e.kind(),
                    std::io::ErrorKind::Unsupported | std::io::ErrorKind::CrossesDevices
                ) || cfg!(target_os = "macos")
                    && matches!(e.raw_os_error(), Some(45 | 102 | 18)) => {}
            Err(e) => return Err(e.into()),
        }
    }
    let mut input = fs::File::open(src)?;
    let meta = input.metadata()?;
    let mut output = fs::OpenOptions::new()
        .read(true)
        .write(true)
        .create_new(true)
        .open(dst)?;
    let result = (|| -> Result<String> {
        let expected = hash_stream(&mut input, Some(&mut output))?;
        output.set_modified(meta.modified()?)?;
        output.sync_all()?;
        output.rewind()?;
        ensure!(
            output.metadata()?.len() == meta.len() && hash_stream(&mut output, None)? == expected,
            "Verification failed for {}",
            dst.display()
        );
        ensure!(
            same_file(&input, src)? && stamp(src)? == identity && same_file(&output, dst)?,
            "File changed during transfer"
        );
        let after = stamp(dst)?;
        receipt(&after, &expected)?;
        Ok(after)
    })();
    if result.is_err() && same_file(&output, dst).unwrap_or(false) {
        fs::remove_file(dst).with_context(|| format!("Incomplete output: {}", dst.display()))?;
    }
    let after = result?;
    if !copy {
        ensure!(
            same_file(&input, src)? && stamp(src)? == identity && stamp(dst)? == after,
            "File changed after verification"
        );
        fs::remove_file(src)?;
    }
    Ok(after)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn destination_is_scoped() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path().canonicalize().unwrap();
        assert!(destination(&root, "../x.jpg").is_err());
        assert!(destination(&root, "x/y.jpg").is_err());
        let file = destination(&root, "x.jpg").unwrap();
        fs::write(&file, b"existing").unwrap();
        assert!(destination(&root, "x.jpg").is_err());
    }

    #[test]
    fn copy_and_move_preserve_bytes_and_refuse_collisions() -> Result<()> {
        let tmp = tempfile::tempdir()?;
        let root = tmp.path().canonicalize()?;
        let source = root.join("card");
        let copies = root.join("copies");
        let moved = root.join("moved");
        for folder in [&source, &copies, &moved] {
            fs::create_dir(folder)?;
        }
        let raw = source.join("frame.CR3");
        let sidecar = source.join("frame.xmp");
        fs::write(&raw, b"raw data")?;
        fs::write(&sidecar, b"adjustments")?;
        let entries = vec![
            (raw.clone(), stamp(&raw)?),
            (sidecar.clone(), stamp(&sidecar)?),
        ];
        assert!(preflight(&copies, vec![entries[0].clone(), entries[0].clone()]).is_err());
        for (out, copying) in [(&copies, true), (&moved, false)] {
            for (src, dst, stamp) in preflight(out, entries.clone())? {
                let before = checksum(&src)?;
                send(&src, &dst, &stamp, copying, |_, hash| {
                    ensure!(hash == before, "checksum mismatch");
                    Ok(())
                })?;
                assert_eq!(checksum(&dst)?, before);
                assert_eq!(src.exists(), copying);
            }
            assert!(preflight(out, entries.clone()).is_err());
        }
        Ok(())
    }

    #[test]
    fn no_receipt_never_removes_source_or_leaves_a_failed_copy() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().canonicalize().unwrap();
        let source = root.join("photo.cr3");
        let dest = root.join("copy.cr3");
        fs::write(&source, b"original").unwrap();
        let identity = stamp(&source).unwrap();
        let result = send(&source, &dest, &identity, true, |_, _| {
            anyhow::bail!("Journal unavailable")
        });
        assert!(result.is_err());
        assert!(!dest.exists());
        assert_eq!(fs::read(&source).unwrap(), b"original");
        fs::write(&dest, b"unrelated").unwrap();
        assert!(send(&source, &dest, &identity, true, |_, _| Ok(())).is_err());
        assert_eq!(fs::read(&dest).unwrap(), b"unrelated");
        assert_eq!(fs::read(&source).unwrap(), b"original");
    }
}
