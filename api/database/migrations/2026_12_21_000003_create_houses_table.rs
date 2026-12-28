use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("houses", |table| {
            table.id();
            table.string("name");
            table.text("description").nullable();
            table.jsonb("rooms").default("[]");
            table.jsonb("placements").default("[]");
            table.timestamps();
        })
        .await
}
