use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("scene_models", |table| {
            table.id();
            table.foreign_id("user_id").constrained().cascade_on_delete();
            table.string("name");
            table.string("source").default("upload");
            table.string("source_id").nullable();
            table.string("file");
            table.big_integer("size_bytes");
            table.double("width_mm");
            table.double("height_mm");
            table.double("depth_mm");
            table.text("thumbnail").nullable();
            table.timestamps();
        })
        .await?;
    tx.schema()
        .alter("furniture", |table| {
            table.jsonb("decorations").default("[]");
        })
        .await?;
    tx.schema()
        .alter("houses", |table| {
            table.jsonb("objects").default("[]");
        })
        .await
}
