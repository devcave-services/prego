use laravel::db::Transaction;

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("furniture_modules", |table| {
            table.id();
            table.foreign_id("user_id").constrained().cascade_on_delete();
            table.string("name");
            table.text("description").nullable();
            table.string("section").default("standalone");
            table.jsonb("rooms").default("[]");
            table.double("width_mm");
            table.double("height_mm");
            table.double("depth_mm");
            table.string("mounting").default("floor");
            table.string("load_profile").default("medium");
            table.jsonb("parts").default("[]");
            table.jsonb("mechanisms").default("[]");
            table.jsonb("accessories").default("[]");
            table.jsonb("fastening").default("{}");
            table.jsonb("joint_overrides").default("[]");
            table.jsonb("decorations").default("[]");
            table.timestamps();
        })
        .await?;
    tx.schema()
        .alter("settings", |table| {
            table.jsonb("hidden_modules").default("[]");
        })
        .await
}
