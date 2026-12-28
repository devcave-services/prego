use laravel::db::Transaction;

const OWNED_TABLES: [&str; 5] = ["materials", "furniture", "part_templates", "houses", "settings"];

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    for table in OWNED_TABLES {
        tx.schema()
            .alter(table, |table| {
                table.foreign_id("user_id").nullable().constrained().cascade_on_delete();
            })
            .await?;
    }

    // Only the first settings row was ever read, and each user now gets exactly one...
    tx.query("DELETE FROM settings WHERE id <> (SELECT min(id) FROM settings)")
        .statement()
        .await?;

    // The rows so far belong to the first user; without users there's nobody to give them to...
    for sql in [
        "UPDATE materials SET user_id = (SELECT min(id) FROM users)",
        "UPDATE furniture SET user_id = (SELECT min(id) FROM users)",
        "UPDATE part_templates SET user_id = (SELECT min(id) FROM users)",
        "UPDATE houses SET user_id = (SELECT min(id) FROM users)",
        "UPDATE settings SET user_id = (SELECT min(id) FROM users)",
        "DELETE FROM part_templates WHERE user_id IS NULL",
        "DELETE FROM houses WHERE user_id IS NULL",
        "DELETE FROM furniture WHERE user_id IS NULL",
        "DELETE FROM materials WHERE user_id IS NULL",
        "DELETE FROM settings WHERE user_id IS NULL",
    ] {
        tx.query(sql).statement().await?;
    }

    for table in OWNED_TABLES {
        tx.schema()
            .alter(table, |table| {
                table.foreign_id("user_id").change();
            })
            .await?;
    }

    tx.schema()
        .alter("settings", |table| {
            table.unique("user_id");
        })
        .await
}
