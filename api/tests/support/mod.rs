#![allow(dead_code)]

use app::models::{
    Furniture, FurnitureCategory, Material, MaterialFamily, MaterialKind, MaterialUnit, Member, SectionShape, Tenant,
    User,
};
use laravel::model::create;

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
