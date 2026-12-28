use laravel::http::{Created, UploadedFile};
use laravel::prelude::*;
use laravel::storage::{self, FileResponse};
use serde_json::{Value, json};

const DIRECTORY: &str = "textures";
/// What `store` names images: a random name and an extension, never a path.
pub const IMAGE_NAME: &str = r"\A[A-Za-z0-9]{20,100}\.(png|jpg|jpeg|webp)\z";

#[laravel::input]
#[validate(authenticated)]
pub struct TextureUpload {
    #[validate(required, mimes("png", "jpg", "webp"), max_kilobytes(8192))]
    image: UploadedFile,
}

/// Keeps an image to be used as a material's texture and answers with the name it got.
pub async fn store(Valid(input): Valid<TextureUpload>) -> laravel::Result<Created<Value>> {
    let path = input.image.store(DIRECTORY).await?;
    let name = path.rsplit('/').next().unwrap_or_default();

    Ok(Created(json!({ "image": name })))
}

/// Serves an uploaded texture. Images are loaded without a token (by `<img>` and WebGL), so the random name is the key.
pub async fn show(Params(image): Params<String>) -> laravel::Result<FileResponse> {
    // An encoded slash decodes into the parameter, so a path could hide in it...
    if image.contains("..") || !image.bytes().all(|byte| byte.is_ascii_alphanumeric() || byte == b'.') {
        laravel::abort!(404);
    }

    storage::response(&format!("{DIRECTORY}/{image}"))
}
