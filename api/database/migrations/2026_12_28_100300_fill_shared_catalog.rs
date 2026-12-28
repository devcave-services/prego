use laravel::db::Transaction;

/// What the application ships with. From here on the administrators edit it in the database.
const CATALOG: [(&str, &str); 5] = [
    (
        "INSERT INTO room_types (key, name, icon, position, created_at, updated_at)
        SELECT key, name, icon, position, now(), now()
        FROM jsonb_to_recordset($1::jsonb) AS row (key text, name text, icon text, position int)",
        include_str!("../catalog/room_types.json"),
    ),
    (
        "INSERT INTO furniture_modules (key, position, name, description, section, rooms, width_mm, height_mm, depth_mm, mounting, load_profile, recipe, created_at, updated_at)
        SELECT key, position, name, description, section, rooms, width_mm, height_mm, depth_mm, mounting, load_profile, recipe, now(), now()
        FROM jsonb_to_recordset($1::jsonb) AS row (
            key text, position int, name text, description text, section text, rooms jsonb, width_mm float8,
            height_mm float8, depth_mm float8, mounting text, load_profile text, recipe jsonb
        )",
        include_str!("../catalog/furniture_modules.json"),
    ),
    (
        "INSERT INTO part_templates (key, position, category, name, part_name, description, role, placement, material_slot, rooms, height_mm, behavior, hinge_edge, \"limit\", recipe, created_at, updated_at)
        SELECT key, position, category, name, part_name, description, role, placement, coalesce(material_slot, 'main'), rooms, height_mm, coalesce(behavior, 'none'), hinge_edge, \"limit\", recipe, now(), now()
        FROM jsonb_to_recordset($1::jsonb) AS row (
            key text, position int, category text, name text, part_name text, description text, role text, placement text,
            material_slot text, rooms jsonb, height_mm float8, behavior text, hinge_edge text, \"limit\" float8, recipe jsonb
        )",
        include_str!("../catalog/part_templates.json"),
    ),
    (
        "INSERT INTO material_families (family, label, density_kg_m3, elasticity_mpa, strength_mpa, creep, screw_holding, created_at, updated_at)
        SELECT family, label, density_kg_m3, elasticity_mpa, strength_mpa, creep, screw_holding, now(), now()
        FROM jsonb_to_recordset($1::jsonb) AS row (
            family text, label text, density_kg_m3 float8, elasticity_mpa float8, strength_mpa float8, creep float8, screw_holding float8
        )",
        include_str!("../catalog/material_families.json"),
    ),
    (
        "INSERT INTO hardware_specs (kind, use, diameter_mm, length_mm, shear_n, tension_n, force_n, capacity_kg, created_at, updated_at)
        SELECT kind, use, diameter_mm, length_mm, shear_n, tension_n, force_n, capacity_kg, now(), now()
        FROM jsonb_to_recordset($1::jsonb) AS row (
            kind text, use text, diameter_mm float8, length_mm float8, shear_n float8, tension_n float8, force_n float8, capacity_kg float8
        )",
        include_str!("../catalog/hardware_specs.json"),
    ),
];

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    for (sql, rows) in CATALOG {
        tx.query(sql).bind(rows).statement().await?;
    }

    Ok(())
}
