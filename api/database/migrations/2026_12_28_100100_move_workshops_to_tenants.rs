use laravel::db::Transaction;

const WORKSHOP_TABLES: [&str; 7] = [
    "materials",
    "furniture",
    "furniture_modules",
    "part_templates",
    "houses",
    "scene_models",
    "settings",
];

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    for table in WORKSHOP_TABLES {
        tx.schema()
            .alter(table, |table| {
                table.foreign_id("tenant_id").nullable().constrained().cascade_on_delete();
            })
            .await?;
    }

    for sql in [
        "UPDATE materials SET tenant_id = m.tenant_id FROM memberships m WHERE m.user_id = materials.user_id",
        "UPDATE furniture SET tenant_id = m.tenant_id FROM memberships m WHERE m.user_id = furniture.user_id",
        "UPDATE furniture_modules SET tenant_id = m.tenant_id FROM memberships m WHERE m.user_id = furniture_modules.user_id",
        "UPDATE part_templates SET tenant_id = m.tenant_id FROM memberships m WHERE m.user_id = part_templates.user_id",
        "UPDATE houses SET tenant_id = m.tenant_id FROM memberships m WHERE m.user_id = houses.user_id",
        "UPDATE scene_models SET tenant_id = m.tenant_id FROM memberships m WHERE m.user_id = scene_models.user_id",
        "UPDATE settings SET tenant_id = m.tenant_id FROM memberships m WHERE m.user_id = settings.user_id",
    ] {
        tx.query(sql).statement().await?;
    }

    for table in WORKSHOP_TABLES {
        tx.schema()
            .alter(table, |table| {
                table.foreign_id("tenant_id").change();
                table.drop_column("user_id");
            })
            .await?;
    }
    for table in WORKSHOP_TABLES {
        tx.schema()
            .alter(table, |blueprint| {
                if table == "settings" {
                    blueprint.unique("tenant_id");
                } else {
                    blueprint.index("tenant_id");
                }
            })
            .await?;
    }

    // A conversation belongs to its furniture, and through it to the tenant...
    tx.schema()
        .alter("assistant_conversations", |table| {
            table.drop_column("user_id");
        })
        .await
}
