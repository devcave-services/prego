use laravel::http::{Created, NoContent, UploadedFile};
use laravel::model::{create, update};
use laravel::prelude::*;
use laravel::storage::{self, FileResponse};
use laravel::validation::InvalidInput;

use crate::http::middleware::Current;
use crate::models::{Furniture, FurnitureModule, House, Member, ModelSource, SceneModel, SceneObject, Tenant};
use crate::services::glb;

const DIRECTORY: &str = "models";
/// The form around the largest file accepted (60 MB) takes a little more.
pub const MAX_UPLOAD_MB: usize = 62;

#[laravel::input]
#[validate(authenticated)]
pub struct SceneModelUpload {
    #[validate(required, max_kilobytes(61440))]
    pub file: UploadedFile,
    #[validate(required, max_length(120))]
    pub name: String,
    #[serde(default)]
    pub source: ModelSource,
    #[validate(max_length(120))]
    pub source_id: Option<String>,
    #[validate(required, between(1.0, 20000.0))]
    pub width_mm: f64,
    #[validate(required, between(1.0, 20000.0))]
    pub height_mm: f64,
    #[validate(required, between(1.0, 20000.0))]
    pub depth_mm: f64,
    #[validate(max_length(100000), regex(r"\Adata:image/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+\z"))]
    pub thumbnail: Option<String>,
}

#[laravel::input]
#[validate(authenticated)]
pub struct SceneModelRename {
    #[validate(required, max_length(120))]
    pub name: String,
}

/// Lists the user's imported 3D models (plants, appliances, decoration), to put in `decorations` or `objects`.
#[mcp::tool(name = "list_models")]
pub async fn index(Current(member): Current<Member>) -> laravel::Result<Json<Vec<SceneModel>>> {
    let models = SceneModel::query()
        .filter(SceneModel::owned_by(&member.tenant))
        .order_by(SceneModel::name)
        .order_by(SceneModel::id)
        .get()
        .await?;

    Ok(Json(models))
}

/// Keeps a GLB file. Other formats are converted by the front-end before they get here.
pub async fn store(
    Current(member): Current<Member>,
    Valid(input): Valid<SceneModelUpload>,
) -> laravel::Result<Created<SceneModel>> {
    let bytes = input.file.bytes().await?;
    if let Err(problem) = glb::check(&bytes) {
        let mut errors = InvalidInput::new();
        errors.add("file", problem.to_string());
        return Err(errors.into());
    }

    let file = format!("{}.glb", laravel::str::random(40));
    let size_bytes = i64::try_from(bytes.len()).unwrap_or(i64::MAX);
    storage::put(&format!("{DIRECTORY}/{file}"), bytes).await?;

    let model = create!(SceneModel {
        tenant_id: member.tenant.id,
        name: input.name,
        source: input.source,
        source_id: input.source_id,
        file: file,
        size_bytes: size_bytes,
        width_mm: input.width_mm,
        height_mm: input.height_mm,
        depth_mm: input.depth_mm,
        thumbnail: input.thumbnail,
    })
    .await?;

    Ok(Created(model))
}

pub async fn update(
    Current(member): Current<Member>,
    mut scene_model: SceneModel,
    Valid(input): Valid<SceneModelRename>,
) -> laravel::Result<Json<SceneModel>> {
    member.ensure_owns(&scene_model)?;

    update!(scene_model { name: input.name }).await?;

    Ok(Json(scene_model))
}

/// Deletes a model and its file, unless something still shows it.
pub async fn destroy(Current(member): Current<Member>, scene_model: SceneModel) -> laravel::Result<NoContent> {
    member.ensure_owns(&scene_model)?;

    if let Some(place) = place_using(&member.tenant, scene_model.id).await? {
        return Err(laravel::abort_with(
            409,
            format!("O modelo está em uso em \"{place}\". Remova-o de lá primeiro."),
        ));
    }

    let path = format!("{DIRECTORY}/{}", scene_model.file);
    scene_model.delete().await?;
    storage::delete(&path).await?;

    Ok(NoContent)
}

/// Serves a model's file. The 3D loader can't send a token, so the random name is the key.
pub async fn file(Params(file): Params<String>) -> laravel::Result<FileResponse> {
    // An encoded slash decodes into the parameter, so a path could hide in it...
    if file.contains("..") || !file.bytes().all(|byte| byte.is_ascii_alphanumeric() || byte == b'.') {
        laravel::abort!(404);
    }

    storage::response(&format!("{DIRECTORY}/{file}"))
}

/// Name of a piece of furniture, module or house of the tenant that shows the model.
async fn place_using(tenant: &Tenant, model_id: i64) -> laravel::Result<Option<String>> {
    let shows = |objects: &[SceneObject]| objects.iter().any(|object| object.model_id == model_id);

    let furniture = Furniture::query().filter(Furniture::owned_by(tenant)).get().await?;
    if let Some(item) = furniture.into_iter().find(|item| shows(&item.decorations)) {
        return Ok(Some(item.name));
    }

    let modules = FurnitureModule::query()
        .filter(FurnitureModule::owned_by(tenant))
        .get()
        .await?;
    if let Some(module) = modules.into_iter().find(|module| shows(&module.decorations)) {
        return Ok(Some(module.name));
    }

    let houses = House::query().filter(House::owned_by(tenant)).get().await?;

    Ok(houses
        .into_iter()
        .find(|house| shows(&house.objects))
        .map(|house| house.name))
}
