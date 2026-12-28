use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("assistant_conversations", |table| {
            table.id();
            table.foreign_id("user_id").constrained().cascade_on_delete();
            table.foreign_id("furniture_id").references("furniture").cascade_on_delete();
            table.jsonb("messages").default("[]");
            table.timestamps();

            table.unique(["furniture_id"]);
        })
        .await
}
