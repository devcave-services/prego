use laravel::storage::{self, FileResponse};

/// Serves an uploaded file. What loads them, an `<img>` or WebGL, can't send a token, so the random name is the key.
pub(super) fn serve(directory: &str, name: &str) -> laravel::Result<FileResponse> {
    // An encoded slash decodes into the parameter, so a path could hide in it...
    if name.contains("..") || !name.bytes().all(|byte| byte.is_ascii_alphanumeric() || byte == b'.') {
        laravel::abort!(404);
    }

    storage::response(&format!("{directory}/{name}"))
}
