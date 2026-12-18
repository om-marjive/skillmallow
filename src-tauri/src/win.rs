//! Native Windows operations. All paths originate in the Rust scanner or installer.
use std::{
    ffi::OsString,
    fs::{self, OpenOptions},
    os::windows::{
        ffi::OsStringExt,
        fs::{MetadataExt, OpenOptionsExt},
        io::AsRawHandle,
        process::CommandExt,
    },
    path::{Path, PathBuf},
    process::Command,
};
use windows::{
    core::HSTRING,
    Win32::{
        Foundation::HANDLE,
        Storage::FileSystem::*,
        System::{Com::*, SystemInformation::GetSystemDirectoryW},
        UI::Shell::*,
    },
};

pub fn system(name: &str) -> Command {
    let mut buf = [0; 32768];
    // SAFETY: The supplied writable slice includes room for the terminator.
    let len = unsafe { GetSystemDirectoryW(Some(&mut buf)) } as usize;
    assert!(len > 0 && len < buf.len());
    let mut base = PathBuf::from(OsString::from_wide(&buf[..len]));
    if name == "explorer.exe" {
        base.pop();
    }
    let mut cmd = Command::new(base.join(name));
    cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
    cmd
}

pub fn reparse(meta: &fs::Metadata) -> bool {
    meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT.0 != 0
}

pub fn identity(path: &Path) -> Option<(u64, u64)> {
    let file = OpenOptions::new()
        .access_mode(FILE_READ_ATTRIBUTES.0)
        .custom_flags(FILE_FLAG_BACKUP_SEMANTICS.0 | FILE_FLAG_OPEN_REPARSE_POINT.0)
        .open(path)
        .ok()?;
    let mut info = BY_HANDLE_FILE_INFORMATION::default();
    // SAFETY: The open file owns this handle throughout the synchronous query.
    unsafe { GetFileInformationByHandle(HANDLE(file.as_raw_handle()), &mut info) }.ok()?;
    Some((
        info.dwVolumeSerialNumber.into(),
        (u64::from(info.nFileIndexHigh) << 32) | u64::from(info.nFileIndexLow),
    ))
}

pub fn move_new(from: &Path, to: &Path) -> std::io::Result<()> {
    // SAFETY: Both strings live for the call. MoveFileW refuses an existing destination.
    unsafe {
        MoveFileW(
            &HSTRING::from(from.as_os_str()),
            &HSTRING::from(to.as_os_str()),
        )
    }
    .map_err(std::io::Error::from)
}

pub fn recycle(path: &Path) -> Result<(), &'static str> {
    // Use an isolated single-threaded COM apartment for the shell operation.
    let name = HSTRING::from(dunce::simplified(path).as_os_str());
    let result = std::thread::spawn(move || -> windows::core::Result<bool> {
        // SAFETY: COM is balanced on this thread. All interfaces drop before uninitializing.
        unsafe {
            CoInitializeEx(None, COINIT_APARTMENTTHREADED).ok()?;
            let result = (|| {
                let op: IFileOperation =
                    CoCreateInstance(&FileOperation, None, CLSCTX_INPROC_SERVER)?;
                op.SetOperationFlags(
                    FOFX_RECYCLEONDELETE
                        | FOF_WANTNUKEWARNING
                        | FOF_NOERRORUI
                        | FOFX_EARLYFAILURE
                        | FOF_SILENT
                        | FOF_NOCONFIRMATION,
                )?;
                let item: IShellItem = SHCreateItemFromParsingName(&name, None)?;
                op.DeleteItem(&item, None)?;
                op.PerformOperations()?;
                Ok(!op.GetAnyOperationsAborted()?.as_bool())
            })();
            CoUninitialize();
            result
        }
    })
    .join();
    match result {
        Ok(Ok(true)) if matches!(fs::symlink_metadata(path), Err(e) if e.kind()==std::io::ErrorKind::NotFound) => {
            Ok(())
        }
        _ => {
            Err("Couldn’t move this installation to the Recycle Bin. Check permissions and rescan.")
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn file_ids_follow_hard_links_and_moves_cannot_replace_a_directory() {
        let root = tempfile::tempdir().unwrap();
        let a = root.path().join("one");
        let b = root.path().join("two");
        fs::create_dir(&a).unwrap();
        fs::create_dir(&b).unwrap();
        fs::write(a.join("SKILL.md"), "text").unwrap();
        fs::hard_link(a.join("SKILL.md"), b.join("SKILL.md")).unwrap();
        assert_eq!(
            identity(&a.join("SKILL.md")).unwrap(),
            identity(&b.join("SKILL.md")).unwrap()
        );
        assert!(move_new(&a, &b).is_err());
        assert!(a.exists() && b.exists());
        assert!(Path::new(system("curl.exe").get_program()).is_absolute());
    }
}
