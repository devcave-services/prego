use laravel::http::{Created, NoContent};
use laravel::model::{create, update};
use laravel::numeric::Decimal;
use laravel::prelude::*;
use laravel::validation::{Rule, Rules};
use schemars::JsonSchema;
use serde_json::json;

use super::textures::IMAGE_NAME;
use crate::http::middleware::Current;
use crate::models::{
    Furniture, FurnitureModule, HardwareKind, Material, MaterialFamily, MaterialKind, MaterialTexture, MaterialUnit,
    Member, SectionShape,
};

#[laravel::query]
#[derive(JsonSchema)]
pub struct MaterialFilters {
    kind: Option<MaterialKind>,
}

#[laravel::input(fills = Material)]
#[derive(JsonSchema)]
#[validate(authenticated, rules = Self::rules)]
pub struct MaterialInput {
    #[validate(required, max_length(120))]
    pub name: String,
    #[validate(required)]
    pub kind: MaterialKind,
    /// What sheets, lumber, tubes and profiles are made of: their weight and strength come from it.
    #[validate(required_if(kind, ["sheet", "lumber", "tube", "profile"]))]
    pub family: Option<MaterialFamily>,
    /// What a piece of `hardware` is, so the analysis can count it.
    #[validate(required_if(kind, ["hardware"]), prohibited_unless(kind, ["hardware", "other"]))]
    pub hardware_kind: Option<HardwareKind>,
    #[validate(required)]
    pub unit: MaterialUnit,
    #[validate(min_value(1))]
    pub length_mm: Option<f64>,
    #[validate(min_value(1))]
    pub width_mm: Option<f64>,
    #[validate(min_value(0.1))]
    pub thickness_mm: Option<f64>,
    /// Hardware only: diameter of a screw, bolt, nail, rivet or dowel, whose length goes in `length_mm`.
    #[validate(between(0.5, 50.0), prohibited_unless(kind, ["hardware", "other"]))]
    pub diameter_mm: Option<f64>,
    /// How many come in one unit bought: 100 in a box of screws, 2 in a pair of slides.
    #[serde(default = "one")]
    #[validate(between(1, 100000))]
    pub pack_quantity: i32,
    /// Hardware only: the weight a hinge or a pair of slides carries, when it isn't the usual.
    #[validate(between(0.1, 5000.0), prohibited_unless(kind, ["hardware", "other"]))]
    pub capacity_kg: Option<f64>,
    #[validate(required_if(kind, ["tube", "profile"]), prohibited_unless(kind, ["tube", "profile"]))]
    pub section: Option<SectionShape>,
    #[validate(min_value(1))]
    pub section_height_mm: Option<f64>,
    /// Sheets and lumber only: thickness of the edge tape. The cut size of a part leaves room for it.
    #[validate(between(0.1, 5.0), prohibited_unless(kind, ["sheet", "lumber"]))]
    pub edge_band_mm: Option<f64>,
    /// The `finish` material the tape is bought as.
    #[validate(prohibited_unless(kind, ["sheet", "lumber"]))]
    pub edge_band_material_id: Option<i64>,
    #[validate(required, min_value(0))]
    #[schemars(with = "String")]
    pub unit_price: Decimal,
    #[validate(required, min_value(0))]
    pub stock_quantity: f64,
    #[validate(required, hex_color)]
    pub color: String,
    /// How it looks when rendered; without one it's drawn in its plain `color`.
    pub texture: Option<MaterialTexture>,
    #[validate(max_length(2000))]
    pub notes: Option<String>,
}

fn one() -> i32 {
    1
}

impl MaterialInput {
    /// The edge tape must be one of the tenant's own finishes.
    async fn rules(&self, request: &Request, rules: Rules) -> laravel::Result<Rules> {
        let member = Current::of(request)?;

        // Only a name `/api/textures` could have given, never a path (schemars can't read this rule as an attribute)...
        let has_image = self.texture.as_ref().is_some_and(|texture| texture.image.is_some());
        let rules = if has_image {
            rules.field("texture.image", [Rule::regex(IMAGE_NAME)?])
        } else {
            rules
        };

        Ok(rules.field(
            "edge_band_material_id",
            [Rule::exists(Material::id)
                .filter(Material::owned_by(&member.tenant))
                .filter(Material::kind.eq(MaterialKind::Finish))],
        ))
    }
}

/// Lists the user's materials with their sizes, prices and stock, optionally of one kind.
#[mcp::tool(name = "list_materials")]
pub async fn index(
    Current(member): Current<Member>,
    Query(filters): Query<MaterialFilters>,
) -> laravel::Result<Json<Vec<Material>>> {
    let mut query = Material::query()
        .filter(Material::owned_by(&member.tenant))
        .order_by(Material::name)
        .order_by(Material::id);

    if let Some(kind) = filters.kind {
        query = query.filter(Material::kind.eq(kind));
    }

    Ok(Json(query.get().await?))
}

/// Adds a material to the user's stock.
#[mcp::tool(name = "create_material")]
pub async fn store(
    Current(member): Current<Member>,
    Valid(input): Valid<MaterialInput>,
) -> laravel::Result<Created<Material>> {
    let material = create!(Material {
        tenant_id: member.tenant.id,
        ..input
    })
    .await?;

    Ok(Created(material))
}

pub async fn show(Current(member): Current<Member>, material: Material) -> laravel::Result<Json<Material>> {
    member.ensure_owns(&material)?;

    Ok(Json(material))
}

pub async fn update(
    Current(member): Current<Member>,
    mut material: Material,
    Valid(input): Valid<MaterialInput>,
) -> laravel::Result<Json<Material>> {
    member.ensure_owns(&material)?;

    update!(material { ..input }).await?;

    Ok(Json(material))
}

pub async fn destroy(Current(member): Current<Member>, material: Material) -> laravel::Result<NoContent> {
    member.ensure_owns(&material)?;

    if is_used_by_furniture(&material).await? {
        laravel::abort!(409, "O material \"{}\" é usado por um ou mais móveis.", material.name);
    }
    if is_used_by_modules(&material).await? {
        laravel::abort!(409, "O material \"{}\" é usado por um ou mais módulos.", material.name);
    }

    material.delete().await?;

    Ok(NoContent)
}

async fn is_used_by_furniture(material: &Material) -> laravel::Result<bool> {
    let usage = json!([{ "material_id": material.id }]);

    let count = Furniture::query()
        .filter(Furniture::tenant_id.eq(material.tenant_id))
        .filter(Furniture::parts.json_contains(usage.clone()) | Furniture::accessories.json_contains(usage))
        .count()
        .await?;

    Ok(count > 0)
}

async fn is_used_by_modules(material: &Material) -> laravel::Result<bool> {
    let usage = json!([{ "material_id": material.id }]);

    let count = FurnitureModule::query()
        .filter(FurnitureModule::tenant_id.eq(material.tenant_id))
        .filter(FurnitureModule::parts.json_contains(usage.clone()) | FurnitureModule::accessories.json_contains(usage))
        .count()
        .await?;

    Ok(count > 0)
}
