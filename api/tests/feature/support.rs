use app::models::{
    Furniture, FurnitureCategory, FurnitureModule, Material, MaterialFamily, MaterialKind, MaterialUnit, Member,
    PartTemplate, SectionShape, Tenant, User,
};
use laravel::model::create;
use serde_json::Value;
use strands::testing::MockTurn;
use strands::types::{ContentBlock, ToolUseBlock};

/// Someone with a tenant of their own.
pub async fn member() -> laravel::Result<Member> {
    let member = User::factory().create().await?;

    Tenant::open("Marcenaria", &member).await
}

pub async fn mdf_sheet(owner: &Member) -> laravel::Result<Material> {
    create!(Material {
        tenant_id: owner.tenant.id,
        name: "MDF Branco 15mm",
        kind: MaterialKind::Sheet,
        family: MaterialFamily::Mdf,
        unit: MaterialUnit::Sheet,
        length_mm: 2750.0,
        width_mm: 1830.0,
        thickness_mm: 15.0,
        stock_quantity: 4.0,
    })
    .await
}

pub async fn tube(owner: &Member) -> laravel::Result<Material> {
    create!(Material {
        tenant_id: owner.tenant.id,
        name: "Metalon 30x30",
        kind: MaterialKind::Tube,
        family: MaterialFamily::Steel,
        section: SectionShape::Square,
        unit: MaterialUnit::Piece,
        length_mm: 6000.0,
        width_mm: 30.0,
        thickness_mm: 1.2,
        stock_quantity: 2.0,
    })
    .await
}

pub async fn bed(owner: &Member) -> laravel::Result<Furniture> {
    create!(Furniture {
        tenant_id: owner.tenant.id,
        name: "Cama",
        category: FurnitureCategory::Bed,
        width_mm: 1400.0,
        height_mm: 450.0,
        depth_mm: 1900.0,
    })
    .await
}

/// A module of the catalog every tenant sees.
pub async fn shared_module(key: &str) -> laravel::Result<FurnitureModule> {
    FurnitureModule::query()
        .filter(FurnitureModule::is_shared() & FurnitureModule::key.eq(key))
        .first_or_fail()
        .await
}

/// A piece of the palette every tenant sees.
pub async fn shared_piece(key: &str) -> laravel::Result<PartTemplate> {
    PartTemplate::query()
        .filter(PartTemplate::is_shared() & PartTemplate::key.eq(key))
        .first_or_fail()
        .await
}

/// A turn in which the model calls a tool.
pub fn tool(name: &str, id: &str, input: Value) -> MockTurn {
    MockTurn::content([ContentBlock::ToolUse(ToolUseBlock::new(name, id, input))])
}

/// The `(event, data)` pairs of a server-sent events body. Data that isn't JSON comes as text.
pub fn events(body: &str) -> Vec<(String, Value)> {
    body.split("\n\n")
        .filter_map(|chunk| {
            let name = chunk.lines().find_map(|line| line.strip_prefix("event:"))?.trim();
            let data = chunk.lines().find_map(|line| line.strip_prefix("data:"))?.trim();
            let data = serde_json::from_str(data).unwrap_or_else(|_| Value::from(data));

            Some((name.to_owned(), data))
        })
        .collect()
}
