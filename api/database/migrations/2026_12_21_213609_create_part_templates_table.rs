use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("part_templates", |table| {
            table.id();
            table.string("name");
            table.text("description").nullable();
            table.string("role").default("structure");
            table.string("placement").default("free");
            table.foreign_id("material_id").nullable().references("materials").null_on_delete();
            table.double("width_mm").nullable();
            table.double("height_mm").nullable();
            table.double("depth_mm").nullable();
            table.string("behavior").default("none");
            table.string("hinge_edge").nullable();
            table.double("limit").nullable();
            table.timestamps();
        })
        .await
}
