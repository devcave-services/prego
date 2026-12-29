use laravel::db::{self, Json};
use laravel::model::{create, update};
use laravel::numeric::Decimal;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::models::{
    Accessory, Furniture, FurnitureCategory, HardwareKind, House, Light, LightKind, LoadProfile, Material,
    MaterialFamily, MaterialKind, MaterialTexture, MaterialUnit, Mounting, Opening, OpeningHinge, OpeningKind,
    OpeningSwing, Part, PartRole, PartRotation, PartTemplate, PieceCategory, Placement, Room, RoomPurpose,
    SectionShape, TemplatePlacement, Tenant, TexturePreset, Wall, new_key,
};
use crate::services::carpentry::{KitChoice, Order, Recipe, Supplies};

/// Thickness of the usual white PVC edge tape.
const EDGE_TAPE_MM: f64 = 0.45;

#[derive(Deserialize)]
struct StockModule {
    key: String,
    recipe: Recipe,
}

/// How many records the example workshop added.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, JsonSchema)]
pub struct Workshop {
    pub materials: usize,
    pub furniture: usize,
    pub part_templates: usize,
    pub houses: usize,
}

/// Adds the example workshop (materials, furniture, part templates and a house) to the tenant's records.
pub async fn workshop(tenant: &Tenant) -> laravel::Result<Workshop> {
    db::transaction(async |_| {
        let edge = create!(Material {
            tenant_id: tenant.id,
            name: "Fita de borda branca 22mm",
            kind: MaterialKind::Finish,
            unit: MaterialUnit::Meter,
            width_mm: 22.0,
            thickness_mm: EDGE_TAPE_MM,
            unit_price: price("0.35")?,
            stock_quantity: 100.0,
            color: "#f8fafc",
        })
        .await?;
        let mut white = mdf_sheet(tenant, "MDF Branco 15mm", 15.0, "42.90", 6.0, "#f2f0eb").await?;
        update!(white {
            edge_band_mm: EDGE_TAPE_MM,
            edge_band_material_id: edge.id,
        })
        .await?;
        let mut freijo = mdf_sheet(tenant, "MDF Freijó 18mm", 18.0, "74.90", 3.0, "#b08457").await?;
        update!(freijo {
            texture: preset(TexturePreset::Teak)
        })
        .await?;
        let back = mdf_sheet(tenant, "MDF Branco 6mm (fundo)", 6.0, "19.90", 4.0, "#e7e5df").await?;
        let hinge = hardware(
            tenant,
            "Dobradiça caneco 35mm",
            HardwareKind::Hinge,
            MaterialUnit::Unit,
            "1.90",
            40.0,
            "#9ca3af",
        )
        .await?;
        let handle = hardware(
            tenant,
            "Puxador alumínio 128mm",
            HardwareKind::Handle,
            MaterialUnit::Unit,
            "3.90",
            20.0,
            "#4b5563",
        )
        .await?;
        let mut slides = hardware(
            tenant,
            "Corrediça telescópica 450mm (par)",
            HardwareKind::Slide,
            MaterialUnit::Piece,
            "9.90",
            8.0,
            "#6b7280",
        )
        .await?;
        update!(slides {
            length_mm: 450.0,
            pack_quantity: 2
        })
        .await?;
        let pine = create!(Material {
            tenant_id: tenant.id,
            name: "Tábua de Pinus 30x300",
            kind: MaterialKind::Lumber,
            family: MaterialFamily::SolidWood,
            unit: MaterialUnit::Piece,
            length_mm: 3000.0,
            width_mm: 300.0,
            thickness_mm: 30.0,
            unit_price: price("12.90")?,
            stock_quantity: 10.0,
            color: "#e3c08d",
            texture: preset(TexturePreset::LightOak),
        })
        .await?;
        let square_tube = create!(Material {
            tenant_id: tenant.id,
            name: "Metalon 30×30 chapa 18",
            kind: MaterialKind::Tube,
            family: MaterialFamily::Steel,
            section: SectionShape::Square,
            unit: MaterialUnit::Piece,
            length_mm: 6000.0,
            width_mm: 30.0,
            thickness_mm: 1.2,
            unit_price: price("17.90")?,
            stock_quantity: 6.0,
            color: "#52525b",
        })
        .await?;
        let rectangular_tube = create!(Material {
            tenant_id: tenant.id,
            name: "Metalon 20×40 chapa 18",
            kind: MaterialKind::Tube,
            family: MaterialFamily::Steel,
            section: SectionShape::Rectangular,
            unit: MaterialUnit::Piece,
            length_mm: 6000.0,
            width_mm: 40.0,
            section_height_mm: 20.0,
            thickness_mm: 1.2,
            unit_price: price("18.90")?,
            stock_quantity: 4.0,
            color: "#52525b",
        })
        .await?;
        let angle = create!(Material {
            tenant_id: tenant.id,
            name: "Cantoneira 1\" × 1/8\"",
            kind: MaterialKind::Profile,
            family: MaterialFamily::Steel,
            section: SectionShape::Angle,
            unit: MaterialUnit::Piece,
            length_mm: 6000.0,
            width_mm: 25.4,
            thickness_mm: 3.17,
            unit_price: price("19.90")?,
            stock_quantity: 4.0,
            color: "#3f3f46",
        })
        .await?;
        let glass = create!(Material {
            tenant_id: tenant.id,
            name: "Vidro temperado 8mm",
            kind: MaterialKind::Sheet,
            family: MaterialFamily::Glass,
            unit: MaterialUnit::Sheet,
            length_mm: 2000.0,
            width_mm: 1000.0,
            thickness_mm: 8.0,
            unit_price: price("96.00")?,
            stock_quantity: 2.0,
            color: "#cfe8ef",
        })
        .await?;

        let supplies = Supplies::of(tenant).await?;
        let made_of = |material: &Material| KitChoice {
            main: Some(material.id),
            back: Some(back.id),
            tube: Some(square_tube.id),
        };
        let assembly = supplies.build(
            &recipe("bookcase")?,
            &order([800.0, 1800.0, 300.0], &[("columns", 1.0), ("shelves", 3.0)]),
            made_of(&white),
        )?;
        let bookcase = create!(Furniture {
            tenant_id: tenant.id,
            name: "Estante 3 prateleiras",
            category: FurnitureCategory::Shelf,
            description: "Estante aberta em MDF branco com fundo de 6mm.",
            width_mm: 800.0,
            height_mm: 1800.0,
            depth_mm: 300.0,
            mounting: Mounting::FloorWall,
            load_profile: LoadProfile::Heavy,
            parts: assembly.parts,
            joint_overrides: assembly.joint_overrides,
        })
        .await?;
        let assembly = supplies.build(
            &recipe("niche")?,
            &order([600.0, 300.0, 250.0], &[("with_back", 0.0)]),
            made_of(&freijo),
        )?;
        let niche = create!(Furniture {
            tenant_id: tenant.id,
            name: "Nicho decorativo",
            category: FurnitureCategory::Shelf,
            description: "Nicho de parede em MDF Freijó.",
            width_mm: 600.0,
            height_mm: 300.0,
            depth_mm: 250.0,
            mounting: Mounting::Wall,
            load_profile: LoadProfile::Light,
            parts: assembly.parts,
            joint_overrides: assembly.joint_overrides,
        })
        .await?;
        let assembly = supplies.build(
            &recipe("wardrobe")?,
            &order([900.0, 2100.0, 552.0], &[("doors", 2.0), ("shelves", 1.0)]),
            made_of(&white),
        )?;
        let wardrobe = create!(Furniture {
            tenant_id: tenant.id,
            name: "Armário 2 portas",
            category: FurnitureCategory::Wardrobe,
            description: "Roupeiro com prateleira e duas portas de giro.",
            width_mm: 900.0,
            height_mm: 2100.0,
            depth_mm: 552.0,
            parts: assembly.parts,
            mechanisms: assembly.mechanisms,
            joint_overrides: assembly.joint_overrides,
            accessories: vec![accessory(&hinge, 8.0), accessory(&handle, 2.0)],
        })
        .await?;
        let tv_panel = tv_panel(tenant, &freijo).await?;
        let assembly = supplies.build(&recipe("table")?, &order([1200.0, 738.0, 700.0], &[]), made_of(&freijo))?;
        let table = create!(Furniture {
            tenant_id: tenant.id,
            name: "Mesa industrial",
            category: FurnitureCategory::Table,
            description: "Estrutura soldada de metalon 30×30 com tampo de MDF Freijó.",
            width_mm: 1200.0,
            height_mm: 738.0,
            depth_mm: 700.0,
            parts: assembly.parts,
            joint_overrides: assembly.joint_overrides,
        })
        .await?;
        let part_templates = part_templates(tenant).await?;
        apartment(tenant, &bookcase, &niche, &wardrobe, &tv_panel, &table).await?;

        let materials = [
            &white,
            &freijo,
            &back,
            &hinge,
            &handle,
            &edge,
            &slides,
            &pine,
            &square_tube,
            &rectangular_tube,
            &angle,
            &glass,
        ];
        let furniture = [&bookcase, &niche, &wardrobe, &tv_panel, &table];

        Ok(Workshop {
            materials: materials.len(),
            furniture: furniture.len(),
            part_templates: part_templates.len(),
            houses: 1,
        })
    })
    .await
}

/// How to build a module the application ships with. Not the database's, which administrators may change.
fn recipe(key: &str) -> laravel::Result<Recipe> {
    let modules: Vec<StockModule> = serde_json::from_str(include_str!("../catalog/furniture_modules.json"))?;

    modules
        .into_iter()
        .find(|module| module.key == key)
        .map(|module| module.recipe)
        .ok_or_else(|| laravel::Error::msg(format!("The catalog has no module `{key}`.")))
}

fn order(size: [f64; 3], params: &[(&str, f64)]) -> Order {
    Order {
        params: params.iter().map(|(key, value)| ((*key).to_owned(), *value)).collect(),
        ..Order::sized(size)
    }
}

/// Wider than a 2750mm sheet on purpose, so the oversize alert has something to show...
async fn tv_panel(tenant: &Tenant, freijo: &Material) -> laravel::Result<Furniture> {
    let parts = vec![
        part("painel", "Painel", freijo, [3000.0, 1100.0, 18.0], [0.0, 0.0, 0.0]),
        Part {
            role: PartRole::Shelf,
            ..part(
                "prateleira",
                "Prateleira",
                freijo,
                [1800.0, 18.0, 350.0],
                [600.0, 300.0, 18.0],
            )
        },
    ];

    create!(Furniture {
        tenant_id: tenant.id,
        name: "Painel de TV",
        category: FurnitureCategory::Other,
        description: "Painel suspenso com prateleira.",
        width_mm: 3000.0,
        height_mm: 1100.0,
        depth_mm: 368.0,
        mounting: Mounting::Wall,
        load_profile: LoadProfile::Light,
        parts,
    })
    .await
}

/// A piece of the tenant's own for the designer's palette, next to the shared ones.
async fn part_templates(tenant: &Tenant) -> laravel::Result<Vec<PartTemplate>> {
    Ok(vec![
        create!(PartTemplate {
            tenant_id: tenant.id,
            key: new_key(),
            category: PieceCategory::Inside,
            name: "Prateleira estreita",
            description: "Prateleira fixa de 200 mm de profundidade.",
            role: PartRole::Shelf,
            placement: TemplatePlacement::Shelf,
            depth_mm: 200.0,
        })
        .await?,
    ])
}

/// The living room and the bedroom face the street (top); the kitchen and the bathroom sit behind the living room.
async fn apartment(
    tenant: &Tenant,
    bookcase: &Furniture,
    niche: &Furniture,
    wardrobe: &Furniture,
    tv_panel: &Furniture,
    table: &Furniture,
) -> laravel::Result<House> {
    let rooms = vec![
        room(
            "sala",
            "Sala",
            RoomPurpose::Living,
            [0.0, 0.0],
            [4500.0, 4000.0],
            "#d9c3a5",
            vec![
                door("porta-entrada", Wall::Left, 2700.0, 900.0),
                window("janela-sala", Wall::Left, 500.0, 1500.0),
            ],
        ),
        room(
            "quarto",
            "Quarto",
            RoomPurpose::Bedroom,
            [4500.0, 0.0],
            [3300.0, 3600.0],
            "#c8a27a",
            vec![
                door("porta-quarto", Wall::Left, 2500.0, 800.0),
                window("janela-quarto", Wall::Top, 1500.0, 1200.0),
            ],
        ),
        room(
            "cozinha",
            "Cozinha",
            RoomPurpose::Kitchen,
            [0.0, 4000.0],
            [3000.0, 2600.0],
            "#e5e7eb",
            vec![
                opening(
                    "passagem-cozinha",
                    OpeningKind::Passage,
                    Wall::Top,
                    1000.0,
                    [1200.0, 2100.0],
                    0.0,
                ),
                window("janela-cozinha", Wall::Left, 800.0, 1200.0),
            ],
        ),
        room(
            "banheiro",
            "Banheiro",
            RoomPurpose::Bathroom,
            [3000.0, 4000.0],
            [1800.0, 2600.0],
            "#cbd5e1",
            vec![
                door("porta-banheiro", Wall::Top, 300.0, 700.0),
                opening(
                    "janela-banheiro",
                    OpeningKind::Window,
                    Wall::Bottom,
                    600.0,
                    [600.0, 600.0],
                    1500.0,
                ),
            ],
        ),
    ];

    let placements = vec![
        placement("p-tv", tv_panel, "sala", [1900.0, 255.0], 0.0, 400.0),
        placement("p-estante", bookcase, "sala", [4000.0, 220.0], 0.0, 0.0),
        placement("p-armario", wardrobe, "quarto", [7450.0, 1500.0], -90.0, 0.0),
        placement("p-nicho", niche, "quarto", [5200.0, 195.0], 0.0, 1500.0),
        placement("p-mesa", table, "cozinha", [1500.0, 5450.0], 0.0, 0.0),
    ];

    create!(House {
        tenant_id: tenant.id,
        name: "Apartamento modelo",
        description: "Planta de exemplo com sala, quarto, cozinha e banheiro.",
        rooms,
        lights: vec![
            light(
                "luz-sala-1",
                LightKind::Ceiling,
                [1300.0, 2000.0],
                2700.0,
                1800.0,
                3000.0
            ),
            light(
                "luz-sala-2",
                LightKind::Ceiling,
                [3200.0, 2000.0],
                2700.0,
                1800.0,
                3000.0
            ),
            light(
                "luz-quarto",
                LightKind::Ceiling,
                [6150.0, 1800.0],
                2700.0,
                2400.0,
                2700.0
            ),
            light(
                "luz-cozinha",
                LightKind::Pendant,
                [1500.0, 5450.0],
                1700.0,
                1600.0,
                3000.0
            ),
            light(
                "luz-banheiro",
                LightKind::Ceiling,
                [3900.0, 5300.0],
                2700.0,
                1800.0,
                4000.0
            ),
        ],
        placements,
    })
    .await
}

fn preset(preset: TexturePreset) -> Json<MaterialTexture> {
    Json(MaterialTexture {
        preset: Some(preset),
        ..MaterialTexture::default()
    })
}

async fn mdf_sheet(
    tenant: &Tenant,
    name: &str,
    thickness: f64,
    unit_price: &str,
    stock: f64,
    color: &str,
) -> laravel::Result<Material> {
    create!(Material {
        tenant_id: tenant.id,
        name,
        kind: MaterialKind::Sheet,
        family: MaterialFamily::Mdf,
        unit: MaterialUnit::Sheet,
        length_mm: 2750.0,
        width_mm: 1830.0,
        thickness_mm: thickness,
        unit_price: price(unit_price)?,
        stock_quantity: stock,
        color,
    })
    .await
}

async fn hardware(
    tenant: &Tenant,
    name: &str,
    hardware_kind: HardwareKind,
    unit: MaterialUnit,
    unit_price: &str,
    stock: f64,
    color: &str,
) -> laravel::Result<Material> {
    create!(Material {
        tenant_id: tenant.id,
        name,
        kind: MaterialKind::Hardware,
        hardware_kind,
        unit,
        unit_price: price(unit_price)?,
        stock_quantity: stock,
        color,
    })
    .await
}

fn part(uid: &str, name: &str, material: &Material, size: [f64; 3], at: [f64; 3]) -> Part {
    Part {
        uid: uid.into(),
        name: name.into(),
        role: PartRole::Structure,
        material_id: material.id,
        width_mm: size[0],
        height_mm: size[1],
        depth_mm: size[2],
        x_mm: at[0],
        y_mm: at[1],
        z_mm: at[2],
        rotation: PartRotation::default(),
        banded_edges: Vec::new(),
        cuts: Vec::new(),
        fasteners: Vec::new(),
        module: None,
    }
}

fn accessory(material: &Material, quantity: f64) -> Accessory {
    Accessory {
        material_id: material.id,
        quantity,
    }
}

fn room(
    uid: &str,
    name: &str,
    purpose: RoomPurpose,
    at: [f64; 2],
    size: [f64; 2],
    floor_color: &str,
    openings: Vec<Opening>,
) -> Room {
    Room {
        uid: uid.into(),
        name: name.into(),
        purpose,
        x_mm: at[0],
        z_mm: at[1],
        width_mm: size[0],
        depth_mm: size[1],
        height_mm: 2700.0,
        floor_color: floor_color.into(),
        floor_texture: Some(TexturePreset::LaminateFloor),
        openings,
    }
}

fn opening(uid: &str, kind: OpeningKind, wall: Wall, offset_mm: f64, size: [f64; 2], sill_mm: f64) -> Opening {
    Opening {
        uid: uid.into(),
        kind,
        wall,
        offset_mm,
        width_mm: size[0],
        height_mm: size[1],
        sill_mm,
        hinge: OpeningHinge::Start,
        swing: OpeningSwing::Inward,
    }
}

fn door(uid: &str, wall: Wall, offset_mm: f64, width_mm: f64) -> Opening {
    opening(uid, OpeningKind::Door, wall, offset_mm, [width_mm, 2100.0], 0.0)
}

fn window(uid: &str, wall: Wall, offset_mm: f64, width_mm: f64) -> Opening {
    opening(uid, OpeningKind::Window, wall, offset_mm, [width_mm, 1200.0], 1000.0)
}

fn light(uid: &str, kind: LightKind, at: [f64; 2], height_mm: f64, lumens: f64, kelvin: f64) -> Light {
    Light {
        uid: uid.into(),
        kind,
        x_mm: at[0],
        z_mm: at[1],
        height_mm,
        rotation_deg: 0.0,
        length_mm: 1000.0,
        lumens,
        kelvin,
        on: true,
    }
}

fn placement(
    uid: &str,
    furniture: &Furniture,
    room_uid: &str,
    at: [f64; 2],
    rotation_deg: f64,
    elevation_mm: f64,
) -> Placement {
    Placement {
        uid: uid.into(),
        furniture_id: furniture.id,
        room_uid: Some(room_uid.into()),
        x_mm: at[0],
        z_mm: at[1],
        rotation_deg,
        elevation_mm,
    }
}

fn price(value: &str) -> laravel::Result<Decimal> {
    Ok(value.parse()?)
}
