use laravel::model::model;
use laravel::prelude::*;
use laravel::time::Timestamp;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// What a piece of hardware is, both in the standards and among a tenant's materials.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum HardwareKind {
    Screw,
    /// Goes right through, with a nut.
    Bolt,
    /// The nut of a bolt, with its washers.
    Nut,
    Nail,
    Rivet,
    Dowel,
    Minifix,
    /// Holds an adjustable shelf.
    Pin,
    Hinge,
    Slide,
    Bracket,
    WallAnchor,
    /// Gas strut or folding stay of a flap.
    Stay,
    Weld,
    Handle,
    Other,
}

/// Which job a size is made for, when a kind has several.
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum HardwareUse {
    #[default]
    General,
    /// Wood screws for panels.
    Chipboard,
    /// Pan-head screws through a thin metal wall into wood.
    MetalToWood,
    /// Screws that drill metal by themselves.
    SelfDrilling,
    /// Long wood screws, for what the usual ones don't reach.
    Long,
    GasStrut,
    FoldingStay,
}

/// A size of hardware sold in shops and what it holds. The analysis picks fasteners among these.
#[model]
#[derive(JsonSchema)]
pub struct HardwareSpec {
    pub id: i64,
    pub kind: HardwareKind,
    #[default]
    pub r#use: HardwareUse,
    pub diameter_mm: Option<f64>,
    pub length_mm: Option<f64>,
    /// Safe load across it, in newtons.
    pub shear_n: Option<f64>,
    /// Safe load pulling it out, in newtons.
    pub tension_n: Option<f64>,
    /// Push of a gas strut, in newtons.
    pub force_n: Option<f64>,
    /// Weight a hinge or a pair of slides carries.
    pub capacity_kg: Option<f64>,
    #[schemars(with = "String")]
    pub created_at: Timestamp,
    #[schemars(with = "String")]
    pub updated_at: Timestamp,
}

impl HardwareSpec {
    /// Every size, the smallest of each kind first.
    pub async fn catalog() -> laravel::Result<Vec<Self>> {
        Self::query()
            .order_by(Self::kind)
            .order_by(Self::diameter_mm)
            .order_by(Self::length_mm)
            .order_by(Self::id)
            .get()
            .await
    }

    /// The lengths slides come in.
    pub async fn slide_lengths() -> laravel::Result<Vec<f64>> {
        let slides = Self::query().filter(Self::kind.eq(HardwareKind::Slide)).get().await?;

        Ok(slides.into_iter().filter_map(|slide| slide.length_mm).collect())
    }
}
