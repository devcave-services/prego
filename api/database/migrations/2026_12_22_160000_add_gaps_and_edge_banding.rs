use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("settings", |table| {
            table.double("door_gap_mm").default(3);
            table.double("edge_gap_mm").default(1.5);
        })
        .await?;

    tx.schema()
        .alter("part_templates", |table| {
            table.double("clearance_mm").nullable();
        })
        .await?;

    tx.schema()
        .alter("materials", |table| {
            table.double("edge_band_mm").nullable();
            table
                .foreign_id("edge_band_material_id")
                .nullable()
                .references("materials")
                .null_on_delete();
        })
        .await
}
