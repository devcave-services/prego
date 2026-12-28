use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("furniture", |table| {
            table.jsonb("fastening").default("{}");
            table.jsonb("joint_overrides").default("[]");
        })
        .await
}
