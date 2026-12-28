use laravel::prelude::*;

use crate::services::model_library::{LibraryFiles, LibraryModel, ModelLibrary};

pub async fn index(library: Inject<ModelLibrary>) -> laravel::Result<Json<Vec<LibraryModel>>> {
    Ok(Json(library.catalogue().await?))
}

/// Where to download a model from.
pub async fn show(Params(model): Params<String>, library: Inject<ModelLibrary>) -> laravel::Result<Json<LibraryFiles>> {
    // It becomes part of an address...
    if model.is_empty()
        || !model
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'_' || byte == b'-')
    {
        laravel::abort!(404);
    }

    Ok(Json(library.files(&model).await?))
}
