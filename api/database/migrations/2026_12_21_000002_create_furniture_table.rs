use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("furniture", |table| {
            table.id();
            table.string("name");
            table.string("category").index();
            table.text("description").nullable();
            table.double("width_mm");
            table.double("height_mm");
            table.double("depth_mm");
            table.jsonb("parts").default("[]");
            table.jsonb("accessories").default("[]");
            table.timestamps();
        })
        .await
}
