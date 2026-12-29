use laravel::db::{self, Json};
use laravel::model::{create, update};
use laravel::numeric::Decimal;
use schemars::JsonSchema;
use serde::Serialize;

use crate::models::{
    Accessory, Furniture, FurnitureCategory, HardwareKind, HingeEdge, House, Light, LightKind, LoadProfile, Material,
    MaterialFamily, MaterialKind, MaterialTexture, MaterialUnit, Mechanism, MechanismKind, Mounting, Opening,
    OpeningHinge, OpeningKind, OpeningSwing, Part, PartRole, PartRotation, PartTemplate, PieceCategory, Placement,
    Room, RoomPurpose, SectionShape, TemplatePlacement, Tenant, TexturePreset, Wall, new_key,
};

/// Thickness of the usual white PVC edge tape.
const EDGE_TAPE_MM: f64 = 0.45;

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
            unit_price: price("0.90")?,
            stock_quantity: 100.0,
            color: "#f8fafc",
        })
        .await?;
        let mut white = mdf_sheet(tenant, "MDF Branco 15mm", 15.0, "289.90", 6.0, "#f2f0eb").await?;
        update!(white {
            edge_band_mm: EDGE_TAPE_MM,
            edge_band_material_id: edge.id,
        })
        .await?;
        let mut freijo = mdf_sheet(tenant, "MDF Freijó 18mm", 18.0, "459.90", 3.0, "#b08457").await?;
        update!(freijo {
            texture: preset(TexturePreset::Teak)
        })
        .await?;
        let back = mdf_sheet(tenant, "MDF Branco 6mm (fundo)", 6.0, "119.90", 4.0, "#e7e5df").await?;
        let hinge = hardware(
            tenant,
            "Dobradiça caneco 35mm",
            HardwareKind::Hinge,
            MaterialUnit::Unit,
            "6.90",
            40.0,
            "#9ca3af",
        )
        .await?;
        let handle = hardware(
            tenant,
            "Puxador alumínio 128mm",
            HardwareKind::Handle,
            MaterialUnit::Unit,
            "12.50",
            20.0,
            "#4b5563",
        )
        .await?;
        let mut slides = hardware(
            tenant,
            "Corrediça telescópica 450mm (par)",
            HardwareKind::Slide,
            MaterialUnit::Piece,
            "32.00",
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
            unit_price: price("89.90")?,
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
            unit_price: price("89.90")?,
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
            unit_price: price("94.90")?,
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
            unit_price: price("79.90")?,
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
            unit_price: price("520.00")?,
            stock_quantity: 2.0,
            color: "#cfe8ef",
        })
        .await?;

        let bookcase = bookcase(tenant, &white, &back).await?;
        let niche = niche(tenant, &freijo).await?;
        let wardrobe = wardrobe(tenant, &white, &back, &hinge, &handle).await?;
        let tv_panel = tv_panel(tenant, &freijo).await?;
        let table = industrial_table(tenant, &square_tube, &freijo).await?;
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

async fn bookcase(tenant: &Tenant, white: &Material, back: &Material) -> laravel::Result<Furniture> {
    let parts = vec![
        part(
            "lateral-esq",
            "Lateral esquerda",
            white,
            [15.0, 1800.0, 294.0],
            [0.0, 0.0, 6.0],
        ),
        part(
            "lateral-dir",
            "Lateral direita",
            white,
            [15.0, 1800.0, 294.0],
            [785.0, 0.0, 6.0],
        ),
        part("base", "Base", white, [770.0, 15.0, 294.0], [15.0, 0.0, 6.0]),
        part("tampo", "Tampo", white, [770.0, 15.0, 294.0], [15.0, 1785.0, 6.0]),
        part_as(
            PartRole::AdjustableShelf,
            "prateleira-1",
            "Prateleira 1",
            white,
            [770.0, 15.0, 280.0],
            [15.0, 450.0, 6.0],
        ),
        part_as(
            PartRole::AdjustableShelf,
            "prateleira-2",
            "Prateleira 2",
            white,
            [770.0, 15.0, 280.0],
            [15.0, 892.0, 6.0],
        ),
        part_as(
            PartRole::AdjustableShelf,
            "prateleira-3",
            "Prateleira 3",
            white,
            [770.0, 15.0, 280.0],
            [15.0, 1335.0, 6.0],
        ),
        part_as(
            PartRole::Back,
            "fundo",
            "Fundo",
            back,
            [800.0, 1800.0, 6.0],
            [0.0, 0.0, 0.0],
        ),
    ];

    create!(Furniture {
        tenant_id: tenant.id,
        name: "Estante 3 prateleiras",
        category: FurnitureCategory::Shelf,
        description: "Estante aberta em MDF branco com fundo de 6mm.",
        width_mm: 800.0,
        height_mm: 1800.0,
        depth_mm: 300.0,
        mounting: Mounting::FloorWall,
        load_profile: LoadProfile::Heavy,
        parts: banded(parts),
    })
    .await
}

async fn niche(tenant: &Tenant, freijo: &Material) -> laravel::Result<Furniture> {
    let parts = vec![
        part("base", "Base", freijo, [600.0, 18.0, 250.0], [0.0, 0.0, 0.0]),
        part("tampo", "Tampo", freijo, [600.0, 18.0, 250.0], [0.0, 282.0, 0.0]),
        part(
            "lateral-esq",
            "Lateral esquerda",
            freijo,
            [18.0, 264.0, 250.0],
            [0.0, 18.0, 0.0],
        ),
        part(
            "lateral-dir",
            "Lateral direita",
            freijo,
            [18.0, 264.0, 250.0],
            [582.0, 18.0, 0.0],
        ),
    ];

    create!(Furniture {
        tenant_id: tenant.id,
        name: "Nicho decorativo",
        category: FurnitureCategory::Shelf,
        description: "Nicho de parede em MDF Freijó.",
        width_mm: 600.0,
        height_mm: 300.0,
        depth_mm: 250.0,
        mounting: Mounting::Wall,
        load_profile: LoadProfile::Light,
        parts,
    })
    .await
}

async fn wardrobe(
    tenant: &Tenant,
    white: &Material,
    back: &Material,
    hinge: &Material,
    handle: &Material,
) -> laravel::Result<Furniture> {
    let parts = vec![
        part(
            "lateral-esq",
            "Lateral esquerda",
            white,
            [15.0, 2100.0, 530.0],
            [0.0, 0.0, 6.0],
        ),
        part(
            "lateral-dir",
            "Lateral direita",
            white,
            [15.0, 2100.0, 530.0],
            [885.0, 0.0, 6.0],
        ),
        part("base", "Base", white, [870.0, 15.0, 530.0], [15.0, 80.0, 6.0]),
        part("tampo", "Tampo", white, [870.0, 15.0, 530.0], [15.0, 2085.0, 6.0]),
        part_as(
            PartRole::Shelf,
            "prateleira",
            "Prateleira",
            white,
            [870.0, 15.0, 510.0],
            [15.0, 1700.0, 6.0],
        ),
        part("rodape", "Rodapé", white, [870.0, 80.0, 15.0], [15.0, 0.0, 500.0]),
        part_as(
            PartRole::Back,
            "fundo",
            "Fundo",
            back,
            [900.0, 2100.0, 6.0],
            [0.0, 0.0, 0.0],
        ),
        part_as(
            PartRole::Door,
            "porta-esq",
            "Porta esquerda",
            white,
            [447.0, 2010.0, 15.0],
            [1.5, 82.0, 537.0],
        ),
        part_as(
            PartRole::Door,
            "porta-dir",
            "Porta direita",
            white,
            [447.0, 2010.0, 15.0],
            [451.5, 82.0, 537.0],
        ),
    ];

    create!(Furniture {
        tenant_id: tenant.id,
        name: "Armário 2 portas",
        category: FurnitureCategory::Wardrobe,
        description: "Roupeiro com prateleira superior e duas portas de giro.",
        width_mm: 900.0,
        height_mm: 2100.0,
        depth_mm: 552.0,
        parts: banded(parts),
        mechanisms: vec![
            hinged("dobradica-esq", "porta-esq", "lateral-esq", HingeEdge::Left),
            hinged("dobradica-dir", "porta-dir", "lateral-dir", HingeEdge::Right),
        ],
        accessories: vec![accessory(hinge, 8.0), accessory(handle, 2.0)],
    })
    .await
}

/// Wider than a 2750mm sheet on purpose, so the oversize alert has something to show...
async fn tv_panel(tenant: &Tenant, freijo: &Material) -> laravel::Result<Furniture> {
    let parts = vec![
        part("painel", "Painel", freijo, [3000.0, 1100.0, 18.0], [0.0, 0.0, 0.0]),
        part_as(
            PartRole::Shelf,
            "prateleira",
            "Prateleira",
            freijo,
            [1800.0, 18.0, 350.0],
            [600.0, 300.0, 18.0],
        ),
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

/// Four metalon legs, a rail frame welded between their tops, and a top resting on legs and rails.
async fn industrial_table(tenant: &Tenant, tube: &Material, freijo: &Material) -> laravel::Result<Furniture> {
    let leg = [30.0, 720.0, 30.0];
    let long_rail = [1140.0, 30.0, 30.0];
    let short_rail = [30.0, 30.0, 640.0];

    let parts = vec![
        part("perna-te", "Perna traseira esquerda", tube, leg, [0.0, 0.0, 0.0]),
        part("perna-td", "Perna traseira direita", tube, leg, [1170.0, 0.0, 0.0]),
        part("perna-fe", "Perna frontal esquerda", tube, leg, [0.0, 0.0, 670.0]),
        part("perna-fd", "Perna frontal direita", tube, leg, [1170.0, 0.0, 670.0]),
        part(
            "travessa-tras",
            "Travessa traseira",
            tube,
            long_rail,
            [30.0, 690.0, 0.0],
        ),
        part(
            "travessa-frente",
            "Travessa frontal",
            tube,
            long_rail,
            [30.0, 690.0, 670.0],
        ),
        part(
            "travessa-esq",
            "Travessa esquerda",
            tube,
            short_rail,
            [0.0, 690.0, 30.0],
        ),
        part(
            "travessa-dir",
            "Travessa direita",
            tube,
            short_rail,
            [1170.0, 690.0, 30.0],
        ),
        part("tampo", "Tampo", freijo, [1200.0, 18.0, 700.0], [0.0, 720.0, 0.0]),
    ];

    create!(Furniture {
        tenant_id: tenant.id,
        name: "Mesa industrial",
        category: FurnitureCategory::Table,
        description: "Estrutura soldada de metalon 30×30 com tampo de MDF Freijó.",
        width_mm: 1200.0,
        height_mm: 738.0,
        depth_mm: 700.0,
        mounting: Mounting::Floor,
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

fn part_as(role: PartRole, uid: &str, name: &str, material: &Material, size: [f64; 3], at: [f64; 3]) -> Part {
    Part {
        role,
        ..part(uid, name, material, size, at)
    }
}

/// Edge tape where it shows: all around doors, along the front of everything else but the back.
fn banded(mut parts: Vec<Part>) -> Vec<Part> {
    for part in &mut parts {
        part.banded_edges = match part.role {
            PartRole::Door => vec![HingeEdge::Left, HingeEdge::Right, HingeEdge::Bottom, HingeEdge::Top],
            PartRole::Back => Vec::new(),
            _ if part.depth_mm <= part.width_mm.min(part.height_mm) => Vec::new(),
            _ => vec![HingeEdge::Front],
        };
    }
    parts
}

fn hinged(uid: &str, door_uid: &str, anchor_uid: &str, edge: HingeEdge) -> Mechanism {
    Mechanism {
        uid: uid.into(),
        kind: MechanismKind::Hinge,
        part_uids: vec![door_uid.into()],
        anchor_uid: Some(anchor_uid.into()),
        edge: Some(edge),
        limit: 110.0,
        count: None,
        clearance_mm: None,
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
