use laravel::http::UploadedFile;
use laravel::http::sse::EventStream;
use laravel::prelude::*;

use crate::http::middleware::Current;
use crate::models::{Member, Setting};
use crate::services::material_import::{MaterialImporter, Source};

/// All the files of one import together.
pub const MAX_UPLOAD_MB: usize = 40;

/// A link, pasted text and files to find materials in; at least one of them.
#[laravel::input]
#[validate(authenticated)]
pub struct MaterialImport {
    #[validate(max_length(2000))]
    pub url: Option<String>,
    #[validate(max_length(400000))]
    pub text: Option<String>,
    #[serde(default)]
    #[validate(max_items(10), each(max_kilobytes(15360)))]
    pub files: Vec<UploadedFile>,
}

/// Reads the sources and streams the materials found, for the user to review: nothing is saved.
pub async fn store(
    Current(member): Current<Member>,
    importer: Inject<MaterialImporter>,
    Valid(input): Valid<MaterialImport>,
) -> laravel::Result<EventStream> {
    if !importer.is_configured() {
        laravel::abort!(503, "A importação não está configurada: defina MISTRAL_API_KEY na API.");
    }

    let filled = |text: Option<String>| text.filter(|text| !text.trim().is_empty());
    let mut sources: Vec<Source> = Vec::new();
    sources.extend(filled(input.url).map(Source::Link));
    sources.extend(filled(input.text).map(Source::Text));
    for file in input.files {
        sources.push(Source::File {
            name: file.client_name().to_owned(),
            content_type: file.content_type().map(ToOwned::to_owned),
            bytes: file.bytes().await?,
        });
    }
    if sources.is_empty() {
        laravel::abort!(422, "Informe um link, cole um texto ou envie um arquivo.");
    }
    let currency = Setting::of(&member.tenant).await?.currency;

    Ok(EventStream::channel(async move |sender| {
        importer.import(sources, &currency, &sender).await
    }))
}
