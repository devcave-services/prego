//! The catalog the application ships with, built in the materials the front-end's tests know. The front-end's analysis is
//! run on every module of it.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::models::{JointOverride, LoadProfile, ModuleSection, Mounting};
use crate::services::carpentry::{Assembly, Bar, Carpenter, Kit, Order, Panel, Recipe};
use crate::support::rules::Gaps;

const MODULES: &str = include_str!(concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/database/catalog/furniture_modules.json"
));
const PIECES: &str = include_str!(concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/database/catalog/part_templates.json"
));
const ROOM_TYPES: &str = include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/database/catalog/room_types.json"));
const FAMILIES: &str = include_str!(concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/database/catalog/material_families.json"
));
const HARDWARE: &str = include_str!(concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/database/catalog/hardware_specs.json"
));

#[derive(Deserialize, Serialize)]
struct CatalogModule {
    key: String,
    name: String,
    description: Option<String>,
    section: ModuleSection,
    rooms: Vec<String>,
    width_mm: f64,
    height_mm: f64,
    depth_mm: f64,
    mounting: Mounting,
    load_profile: LoadProfile,
    recipe: Recipe,
}

/// A piece of furniture the front-end's tests are about: a module at a size, with some of its params.
struct Example {
    name: &'static str,
    module: &'static str,
    size: [f64; 3],
    params: &'static [(&'static str, f64)],
    kit: Kit,
}

/// A module of the catalog, already made.
#[derive(Serialize)]
struct MadeModule {
    #[serde(flatten)]
    module: CatalogModule,
    #[serde(flatten)]
    assembly: Assembly,
}

pub fn standards() -> laravel::Result<String> {
    lines(&[("families", rows(FAMILIES)?), ("hardware", rows(HARDWARE)?)])
}

pub fn catalog() -> laravel::Result<String> {
    lines(&[
        ("modules", modules(&usual_kit(), [0.0, 0.0, 0.0])?),
        ("larger_modules", modules(&thick_kit(), [90.0, 60.0, 0.0])?),
        ("examples", examples()?),
        ("pieces", rows(PIECES)?),
        ("room_types", rows(ROOM_TYPES)?),
    ])
}

fn modules(kit: &Kit, larger_by: [f64; 3]) -> laravel::Result<Vec<Value>> {
    let modules: Vec<CatalogModule> = serde_json::from_str(MODULES)?;

    modules
        .into_iter()
        .map(|mut module| {
            module.width_mm += larger_by[0];
            module.height_mm += larger_by[1];
            module.depth_mm += larger_by[2];
            let order = Order::sized([module.width_mm, module.height_mm, module.depth_mm]);
            let assembly = numbered(Carpenter::new(kit).build(&module.recipe, &order)?);

            Ok(serde_json::to_value(MadeModule { module, assembly })?)
        })
        .collect()
}

fn examples() -> laravel::Result<Vec<Value>> {
    let modules: Vec<CatalogModule> = serde_json::from_str(MODULES)?;
    let example = |name, module, size, params, kit| Example {
        name,
        module,
        size,
        params,
        kit,
    };

    [
        example(
            "Estante 3 prateleiras",
            "bookcase",
            [800.0, 1800.0, 300.0],
            &[("columns", 1.0), ("shelves", 3.0)],
            usual_kit(),
        ),
        example("Armário 2 portas", "wardrobe", [900.0, 2100.0, 552.0], &[], dark_kit()),
        example(
            "Armário branco",
            "wardrobe",
            [900.0, 2100.0, 552.0],
            &[("shelves", 2.0)],
            usual_kit(),
        ),
        example(
            "Nicho decorativo",
            "niche",
            [600.0, 300.0, 250.0],
            &[("with_back", 0.0)],
            dark_kit(),
        ),
        example(
            "Criado-mudo 2 gavetas",
            "nightstand",
            [450.0, 550.0, 400.0],
            &[],
            usual_kit(),
        ),
        example("Mesa industrial", "table", [1400.0, 750.0, 800.0], &[], dark_kit()),
        example("Bancada comprida", "table", [3000.0, 900.0, 700.0], &[], dark_kit()),
        example(
            "Mesa de tubo retangular",
            "table",
            [1200.0, 750.0, 600.0],
            &[],
            rectangular_tube_kit(),
        ),
    ]
    .into_iter()
    .map(|example| {
        let module = modules
            .iter()
            .find(|module| module.key == example.module)
            .ok_or_else(|| laravel::Error::msg(format!("The catalog has no module `{}`.", example.module)))?;
        let order = Order {
            params: example
                .params
                .iter()
                .map(|(key, value)| ((*key).into(), *value))
                .collect(),
            ..Order::sized(example.size)
        };
        let assembly = numbered(Carpenter::new(&example.kit).build(&module.recipe, &order)?);

        Ok(json!({
            "name": example.name,
            "mounting": module.mounting,
            "load_profile": module.load_profile,
            "width_mm": example.size[0],
            "height_mm": example.size[1],
            "depth_mm": example.size[2],
            "parts": assembly.parts,
            "mechanisms": assembly.mechanisms,
            "joint_overrides": assembly.joint_overrides,
        }))
    })
    .collect()
}

/// Uids are random; here the same module has to come out the same every time.
fn numbered(mut assembly: Assembly) -> Assembly {
    let numbers: HashMap<String, String> = assembly
        .parts
        .iter()
        .enumerate()
        .map(|(index, part)| (part.uid.clone(), format!("p{:03}", index + 1)))
        .collect();
    for part in &mut assembly.parts {
        part.uid.clone_from(&numbers[&part.uid]);
    }
    for (index, mechanism) in assembly.mechanisms.iter_mut().enumerate() {
        mechanism.uid = format!("m{:03}", index + 1);
        for uid in &mut mechanism.part_uids {
            uid.clone_from(&numbers[uid]);
        }
    }
    for joint in &mut assembly.joint_overrides {
        if let Some((a, b)) = joint.key.split_once('|') {
            joint.key = JointOverride::key_of(&numbers[a], &numbers[b]);
        }
    }

    assembly
}

/// White 15 mm MDF, with 3 mm between fronts and 1.5 mm around them.
fn usual_kit() -> Kit {
    let sheet = |material_id, thickness| Panel {
        material_id,
        thickness,
        taped: false,
    };

    Kit {
        main: sheet(1, 15.0),
        back: sheet(3, 6.0),
        wood: sheet(6, 25.0),
        wood_width: 140.0,
        tube: Some(Bar {
            material_id: 15,
            width: 30.0,
            height: 30.0,
        }),
        glass: Some(sheet(18, 8.0)),
        gaps: Gaps {
            door_mm: 3.0,
            edge_mm: 1.5,
        },
        slide_lengths: vec![250.0, 300.0, 350.0, 400.0, 450.0, 500.0, 550.0, 600.0],
    }
}

/// Wood-coloured 18 mm MDF in place of the white one.
fn dark_kit() -> Kit {
    let usual = usual_kit();

    Kit {
        main: Panel {
            material_id: 2,
            thickness: 18.0,
            ..usual.main
        },
        ..usual
    }
}

fn rectangular_tube_kit() -> Kit {
    Kit {
        tube: Some(Bar {
            material_id: 16,
            width: 20.0,
            height: 40.0,
        }),
        ..dark_kit()
    }
}

/// Only 18 mm MDF, without lumber or a thinner sheet, and wider gaps.
fn thick_kit() -> Kit {
    let usual = usual_kit();
    let sheet = Panel {
        material_id: 2,
        thickness: 18.0,
        taped: false,
    };

    Kit {
        main: sheet,
        back: sheet,
        wood: sheet,
        gaps: Gaps {
            door_mm: 4.0,
            edge_mm: 2.0,
        },
        ..usual
    }
}

fn rows(json: &str) -> laravel::Result<Vec<Value>> {
    Ok(serde_json::from_str(json)?)
}

/// A JSON object of lists with one record per line, so a change shows up as a change of that record.
fn lines(lists: &[(&str, Vec<Value>)]) -> laravel::Result<String> {
    let lists: Vec<String> = lists
        .iter()
        .map(|(name, rows)| {
            let rows: Vec<String> = rows.iter().map(|row| format!("    {row}")).collect();

            format!("  {}: [\n{}\n  ]", json!(name), rows.join(",\n"))
        })
        .collect();

    Ok(format!("{{\n{}\n}}\n", lists.join(",\n")))
}
