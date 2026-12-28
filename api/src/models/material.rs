use laravel::db::Json;
use laravel::model::model;
use laravel::numeric::Decimal;
use laravel::prelude::*;
use laravel::time::Timestamp;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::models::{HardwareKind, tenant_owned};

/// `tube` (metalon, round tube) and `profile` (angle, flat bar, channel) are bars: `length_mm` is the bar length,
/// `width_mm`/`section_height_mm` the section and `thickness_mm` the wall.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum MaterialKind {
    Sheet,
    Lumber,
    Tube,
    Profile,
    Hardware,
    Finish,
    Other,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum MaterialUnit {
    Sheet,
    Piece,
    Meter,
    SquareMeter,
    Liter,
    Unit,
}

/// What the material is made of; its weight and strength come from it.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum MaterialFamily {
    Mdf,
    Mdp,
    Plywood,
    Osb,
    SolidWood,
    Steel,
    StainlessSteel,
    Aluminum,
    Glass,
    Other,
}

/// The cross-section of a tube or profile bar.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum SectionShape {
    Square,
    Rectangular,
    Round,
    Angle,
    Flat,
    Channel,
}

/// A photographed surface the front-end ships with, named for what it looks like. Wood runs its grain along the part.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum TexturePreset {
    Oak,
    LightOak,
    /// Warm grey-beige wood.
    Fendi,
    /// Orange-brown wood; the closest to freijó.
    Teak,
    Walnut,
    GreyWalnut,
    /// Strong dark and light stripes, like zebrano or imbuia.
    StripedWalnut,
    Cherry,
    /// Pale wood; the closest to marfim.
    Maple,
    /// Varnished, with knots.
    Pine,
    Plywood,
    Osb,
    /// Burnt cement.
    Concrete,
    WhiteMarble,
    BlackMarble,
    Travertine,
    BrushedMetal,
    Linen,
    /// Floor planks.
    LaminateFloor,
    /// Herringbone parquet floor.
    Herringbone,
}

/// How a material looks when it's rendered: a preset or an uploaded image (or neither, for a plain colour) and its shine.
#[laravel::input]
#[derive(Clone, Debug, Default, PartialEq, Serialize, JsonSchema)]
pub struct MaterialTexture {
    #[serde(default)]
    pub preset: Option<TexturePreset>,
    /// File name of an image uploaded to `/api/textures`; used instead of a preset.
    #[serde(default)]
    pub image: Option<String>,
    /// Real width the image covers, so its pattern keeps its true size on every part. Presets know their own.
    #[serde(default)]
    #[validate(between(10, 10000))]
    pub width_mm: Option<f64>,
    /// Turns the pattern 90°, across the part instead of along it.
    #[serde(default)]
    pub rotated: bool,
    /// Multiplies the image by the material's colour, as a stain would.
    #[serde(default)]
    pub tint: bool,
    /// 0 (matte) to 1 (mirror gloss); null keeps the surface's natural shine.
    #[serde(default)]
    #[validate(between(0, 1))]
    pub gloss: Option<f64>,
}

#[model]
#[derive(JsonSchema)]
pub struct Material {
    pub id: i64,
    pub tenant_id: i64,
    pub name: String,
    pub kind: MaterialKind,
    /// Always there on what parts are cut from: sheets, lumber, tubes and profiles.
    pub family: Option<MaterialFamily>,
    /// What a piece of hardware is; the analysis counts it by this.
    pub hardware_kind: Option<HardwareKind>,
    pub unit: MaterialUnit,
    pub length_mm: Option<f64>,
    pub width_mm: Option<f64>,
    pub thickness_mm: Option<f64>,
    /// Hardware only: with `length_mm`, tells one screw from another.
    pub diameter_mm: Option<f64>,
    /// How many come in one unit bought: 100 in a box of screws, 2 in a pair of slides.
    #[default]
    pub pack_quantity: i32,
    /// Hardware only: the weight a hinge or a pair of slides carries, when it isn't the usual.
    pub capacity_kg: Option<f64>,
    pub section: Option<SectionShape>,
    pub section_height_mm: Option<f64>,
    /// Thickness of the tape put on this sheet's banded edges, taken off the cut size.
    pub edge_band_mm: Option<f64>,
    /// The finish material that tape is bought as, for the estimate.
    pub edge_band_material_id: Option<i64>,
    #[default]
    #[schemars(with = "String")]
    pub unit_price: Decimal,
    #[default]
    pub stock_quantity: f64,
    #[default]
    pub color: String,
    #[schemars(with = "Option<MaterialTexture>")]
    pub texture: Option<Json<MaterialTexture>>,
    pub notes: Option<String>,
    #[schemars(with = "String")]
    pub created_at: Timestamp,
    #[schemars(with = "String")]
    pub updated_at: Timestamp,
}

tenant_owned!(Material);

impl Material {
    /// Tubes and profiles are bars, cut to length.
    pub fn is_bar(&self) -> bool {
        matches!(self.kind, MaterialKind::Tube | MaterialKind::Profile)
    }

    /// Whether panels of wood can be cut from it: not glass, metal or a bar.
    pub fn is_board(&self) -> bool {
        matches!(self.kind, MaterialKind::Sheet | MaterialKind::Lumber)
            && !self
                .family
                .is_some_and(|family| family.is_metal() || family == MaterialFamily::Glass)
    }

    pub fn is_glass_sheet(&self) -> bool {
        self.kind == MaterialKind::Sheet && self.family == Some(MaterialFamily::Glass)
    }

    pub fn takes_edge_tape(&self) -> bool {
        self.edge_band_mm.is_some() && self.is_board()
    }
}

impl MaterialFamily {
    pub fn is_metal(self) -> bool {
        matches!(self, Self::Steel | Self::StainlessSteel | Self::Aluminum)
    }
}
