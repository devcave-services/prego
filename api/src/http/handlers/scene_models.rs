use laravel::http::{Created, NoContent, UploadedFile};
use laravel::model::{create, update};
use laravel::prelude::*;
use laravel::storage::{self, FileResponse};
use laravel::validation::InvalidInput;
use serde_json::json;

use super::uploads;
use crate::http::middleware::{Current, Visible};
use crate::models::{Furniture, FurnitureModule, House, Member, ModelSource, SceneModel};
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
    Visible(mut scene_model): Visible<SceneModel>,
    Valid(input): Valid<SceneModelRename>,
) -> laravel::Result<Json<SceneModel>> {
    update!(scene_model { name: input.name }).await?;

    Ok(Json(scene_model))
}

/// Deletes a model and its file, unless something still shows it.
pub async fn destroy(Visible(scene_model): Visible<SceneModel>) -> laravel::Result<NoContent> {
    if let Some(place) = place_using(&scene_model).await? {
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

pub async fn file(Params(file): Params<String>) -> laravel::Result<FileResponse> {
    uploads::serve(DIRECTORY, &file)
}

/// Name of a piece of furniture, module or house of the tenant that shows the model.
async fn place_using(model: &SceneModel) -> laravel::Result<Option<String>> {
    let shown = json!([{ "model_id": model.id }]);
    let furniture = Furniture::tenant_id.eq(model.tenant_id) & Furniture::decorations.json_contains(shown.clone());
    if let Some(furniture) = Furniture::first_where(furniture).await? {
        return Ok(Some(furniture.name));
    }

    let module =
        FurnitureModule::tenant_id.eq(model.tenant_id) & FurnitureModule::decorations.json_contains(shown.clone());
    if let Some(module) = FurnitureModule::first_where(module).await? {
        return Ok(Some(module.name));
    }

    let house = House::tenant_id.eq(model.tenant_id) & House::objects.json_contains(shown);

    Ok(House::first_where(house).await?.map(|house| house.name))
}
