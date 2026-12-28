use laravel::db::{AssertSqlSafe, Transaction};

/// The name without accents or capitals, as the front-end used to read it.
const PLAIN_NAME: &str = "lower(translate(name, 'áàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇ', 'aaaaeeiooouc' || 'aaaaeeiooouc'))";

/// Parts may be in furniture and in modules.
const TABLES_WITH_PARTS: [&str; 2] = ["furniture", "furniture_modules"];

pub async fn migrate(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .alter("materials", |table| {
            table.string("hardware_kind").nullable();
            table.double("diameter_mm").nullable();
            table.integer("pack_quantity").default(1);
            table.double("capacity_kg").nullable();
        })
        .await?;
    tx.schema()
        .alter("settings", |table| {
            table.double("light_load_kg_m2").default(20);
            table.double("medium_load_kg_m2").default(50);
            table.double("heavy_load_kg_m2").default(120);
        })
        .await?;

    type_materials(tx).await?;
    for table in TABLES_WITH_PARTS {
        type_drawer_fronts(tx, table).await?;
        type_module_parts(tx, table).await?;
    }
    type_rooms(tx).await?;

    tx.query(
        "UPDATE furniture SET category = CASE category WHEN 'kitchen' THEN 'cabinet' ELSE 'other' END
        WHERE category NOT IN ('wardrobe', 'shelf', 'cabinet', 'table', 'desk', 'nightstand', 'niche', 'bed', 'other')",
    )
    .statement()
    .await?;

    Ok(())
}

async fn type_materials(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    let families = format!(
        "UPDATE materials SET family = CASE
            WHEN {PLAIN_NAME} ~ 'inox' THEN 'stainless_steel'
            WHEN {PLAIN_NAME} ~ 'aluminio|aluminum' THEN 'aluminum'
            WHEN {PLAIN_NAME} ~ 'metalon|aco|ferro|galvanizad|cantoneira|perfil u|barra chata|tubo' THEN 'steel'
            WHEN {PLAIN_NAME} ~ 'vidro|espelho' THEN 'glass'
            WHEN {PLAIN_NAME} ~ 'mdp|aglomerado|particula' THEN 'mdp'
            WHEN {PLAIN_NAME} ~ 'compensado|plywood|naval' THEN 'plywood'
            WHEN {PLAIN_NAME} ~ 'osb' THEN 'osb'
            WHEN {PLAIN_NAME} ~ 'pinus|pinho|eucalipto|cedro|peroba|cumaru|ipe|tauari|madeira|sarrafo|caibro|tabua' THEN 'solid_wood'
            WHEN {PLAIN_NAME} ~ 'mdf' THEN 'mdf'
            WHEN kind IN ('tube', 'profile') THEN 'steel'
            WHEN kind = 'lumber' THEN 'solid_wood'
            ELSE 'mdf'
        END
        WHERE family IS NULL AND kind IN ('sheet', 'lumber', 'tube', 'profile')"
    );
    let hardware = format!(
        "UPDATE materials SET hardware_kind = CASE
            WHEN {PLAIN_NAME} ~ 'dobradica' THEN 'hinge'
            WHEN {PLAIN_NAME} ~ 'corredica' THEN 'slide'
            WHEN {PLAIN_NAME} ~ 'puxador' THEN 'handle'
            WHEN {PLAIN_NAME} ~ 'bucha' THEN 'wall_anchor'
            WHEN {PLAIN_NAME} ~ 'minifix' THEN 'minifix'
            WHEN {PLAIN_NAME} ~ 'cavilha' THEN 'dowel'
            WHEN {PLAIN_NAME} ~ 'rebite' THEN 'rivet'
            WHEN {PLAIN_NAME} ~ 'sextavado|parafuso m' THEN 'bolt'
            WHEN {PLAIN_NAME} ~ 'porca' THEN 'nut'
            WHEN {PLAIN_NAME} ~ 'parafuso' THEN 'screw'
            WHEN {PLAIN_NAME} ~ 'prego|grampo' THEN 'nail'
            WHEN {PLAIN_NAME} ~ 'eletrodo|arame de solda|arame mig' THEN 'weld'
            WHEN {PLAIN_NAME} ~ 'suporte de prateleira|pino' THEN 'pin'
            WHEN {PLAIN_NAME} ~ 'cantoneira' THEN 'bracket'
            WHEN {PLAIN_NAME} ~ 'pistao|compasso|articulador' THEN 'stay'
            WHEN kind = 'hardware' THEN 'other'
        END
        WHERE kind IN ('hardware', 'other')"
    );
    let sizes = r"UPDATE materials SET
            diameter_mm = replace(substring(name from '(\d+(?:[.,]\d+)?)\s*[x×X]\s*\d+'), ',', '.')::float8,
            length_mm = coalesce(length_mm, substring(name from '\d+(?:[.,]\d+)?\s*[x×X]\s*(\d+)')::float8)
        WHERE hardware_kind IN ('screw', 'bolt', 'nail', 'rivet', 'dowel') AND name ~ '\d\s*[x×X]\s*\d'";
    let slides = r"UPDATE materials SET length_mm = substring(name from '(\d{3})\s*mm')::float8
        WHERE hardware_kind = 'slide' AND length_mm IS NULL";
    let packs = format!(
        r"UPDATE materials SET pack_quantity = CASE
            WHEN {PLAIN_NAME} ~ 'milheiro' THEN 1000
            WHEN {PLAIN_NAME} ~ 'cento' THEN 100
            WHEN hardware_kind = 'slide' AND {PLAIN_NAME} ~ '\ypar\y' THEN 2
            ELSE 1
        END
        WHERE hardware_kind IS NOT NULL"
    );

    for sql in [families, hardware, sizes.to_owned(), slides.to_owned(), packs] {
        tx.query(AssertSqlSafe(sql)).statement().await?;
    }

    Ok(())
}

/// The front of a drawer is the upright panel nobody else in the drawer reaches past.
async fn type_drawer_fronts(tx: &mut Transaction<'_>, table: &str) -> laravel::Result<()> {
    let sql = format!(
        "UPDATE {table} AS item SET parts = (
            SELECT jsonb_agg(
                CASE WHEN part ->> 'role' = 'drawer'
                    AND (part -> 'depth_mm')::float8 <= least((part -> 'width_mm')::float8, (part -> 'height_mm')::float8)
                    AND EXISTS (
                        SELECT 1 FROM jsonb_array_elements(item.mechanisms) AS mechanism
                        WHERE mechanism ->> 'kind' = 'slide'
                        AND jsonb_array_length(mechanism -> 'part_uids') > 1
                        AND mechanism -> 'part_uids' @> jsonb_build_array(part -> 'uid')
                        AND (part -> 'z_mm')::float8 + (part -> 'depth_mm')::float8 >= (
                            SELECT max((other -> 'z_mm')::float8 + (other -> 'depth_mm')::float8) - 1
                            FROM jsonb_array_elements(item.parts) AS other
                            WHERE mechanism -> 'part_uids' @> jsonb_build_array(other -> 'uid')
                        )
                    )
                THEN part || '{{\"role\": \"drawer_front\"}}'
                ELSE part END
                ORDER BY place
            )
            FROM jsonb_array_elements(item.parts) WITH ORDINALITY AS numbered (part, place)
        )
        WHERE parts @> '[{{\"role\": \"drawer\"}}]'"
    );

    tx.query(AssertSqlSafe(sql)).statement().await?;

    Ok(())
}

/// Parts that came from a module used to say so at the end of their name: "Lateral (módulo 2)".
async fn type_module_parts(tx: &mut Transaction<'_>, table: &str) -> laravel::Result<()> {
    let sql = format!(
        r#"UPDATE {table} SET parts = (
            SELECT jsonb_agg(
                CASE WHEN part ->> 'name' ~ ' \(módulo \d+\)$' THEN part || jsonb_build_object(
                    'name', regexp_replace(part ->> 'name', ' \(módulo \d+\)$', ''),
                    'module', jsonb_build_object(
                        'uid', 'module-' || substring(part ->> 'name' from '(\d+)\)$'),
                        'name', 'Módulo ' || substring(part ->> 'name' from '(\d+)\)$')
                    )
                ) ELSE part END
                ORDER BY place
            )
            FROM jsonb_array_elements(parts) WITH ORDINALITY AS numbered (part, place)
        )
        WHERE parts::text ~ '\(módulo \d+\)"'"#
    );

    tx.query(AssertSqlSafe(sql)).statement().await?;

    Ok(())
}

async fn type_rooms(tx: &mut Transaction<'_>) -> laravel::Result<()> {
    let name = PLAIN_NAME.replace("name", "room ->> 'name'");
    let sql = format!(
        r#"UPDATE houses SET rooms = (
            SELECT jsonb_agg(
                room || jsonb_build_object('purpose', CASE
                    WHEN {name} ~ 'cozinha' THEN 'kitchen'
                    WHEN {name} ~ 'banh|lavabo|w\.?c' THEN 'bathroom'
                    WHEN {name} ~ 'lavanderia|servico' THEN 'laundry'
                    WHEN {name} ~ 'escritorio|office' THEN 'office'
                    WHEN {name} ~ 'oficina|ateli' THEN 'workshop'
                    WHEN {name} ~ 'quarto|suite|dormitorio' THEN 'bedroom'
                    WHEN {name} ~ 'jantar' THEN 'dining'
                    WHEN {name} ~ 'corredor|entrada|hall|escada' THEN 'circulation'
                    WHEN {name} ~ 'sala|estar' THEN 'living'
                    WHEN {name} ~ 'despensa|deposito|closet' THEN 'storage'
                    WHEN {name} ~ 'garagem|vaga' THEN 'garage'
                    WHEN {name} ~ 'varanda|sacada|jardim|quintal|terraco' THEN 'outdoor'
                    ELSE 'other'
                END)
                ORDER BY place
            )
            FROM jsonb_array_elements(rooms) WITH ORDINALITY AS numbered (room, place)
        )
        WHERE rooms <> '[]'"#
    );

    tx.query(AssertSqlSafe(sql)).statement().await?;

    Ok(())
}
