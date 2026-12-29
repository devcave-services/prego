use laravel::db::Json;
use laravel::model::model;
use laravel::prelude::*;
use laravel::time::Timestamp;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::models::{SceneObject, tenant_owned};

/// What a piece of furniture is for.
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum FurnitureCategory {
    Wardrobe,
    Shelf,
    Cabinet,
    Table,
    Desk,
    Nightstand,
    Niche,
    Bed,
    #[default]
    Other,
}

/// How the furniture is held in place: standing on the floor, hanging on the wall, or both.
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Mounting {
    #[default]
    Floor,
    Wall,
    FloorWall,
}

/// Expected content load on shelves and other horizontal surfaces; the settings say how many kg/m² each one is.
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum LoadProfile {
    Light,
    #[default]
    Medium,
    Heavy,
}

/// What a part does in the furniture; the front-end uses it to pick fasteners (hinges for doors, pins for adjustable shelves…).
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum PartRole {
    #[default]
    Structure,
    Shelf,
    AdjustableShelf,
    Back,
    Door,
    /// The panel one pulls.
    DrawerFront,
    /// The box behind the front.
    Drawer,
}

/// How a group of parts moves: swinging on hinges (doors, flaps, lids) or sliding on runners (drawers).
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum MechanismKind {
    #[default]
    Hinge,
    Slide,
}

/// An edge of a part, seen from the front of the furniture: where its hinges go, or where it gets edge tape.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum HingeEdge {
    Left,
    Right,
    Bottom,
    Top,
    Back,
    Front,
}

impl HingeEdge {
    pub const ALL: [Self; 6] = [
        Self::Left,
        Self::Right,
        Self::Bottom,
        Self::Top,
        Self::Back,
        Self::Front,
    ];

    /// The axis this side faces (0 = X, 1 = Y, 2 = Z), and which way along it.
    pub fn facing(self) -> (usize, f64) {
        match self {
            Self::Left => (0, -1.0),
            Self::Right => (0, 1.0),
            Self::Bottom => (1, -1.0),
            Self::Top => (1, 1.0),
            Self::Back => (2, -1.0),
            Self::Front => (2, 1.0),
        }
    }
}

/// A fastener the user puts at an exact spot. Bolts come with a nut, and `weld` is a single bead.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum PartFastenerKind {
    Screw,
    Bolt,
    Rivet,
    Nail,
    Dowel,
    Weld,
}

/// How wood parts are joined unless a joint override says otherwise.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum WoodFastening {
    Screws,
    Minifix,
    Dowels,
}

/// How metal parts (tubes and profiles) are joined unless a joint override says otherwise.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum MetalFastening {
    Weld,
    Bolts,
}

/// The fastening a joint override forces on one joint.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum JointMethod {
    Screws,
    Nails,
    Dowels,
    Minifix,
    Groove,
    Brackets,
    Weld,
    Bolts,
    Glue,
    None,
}

#[model(table = "furniture")]
#[derive(JsonSchema)]
pub struct Furniture {
    pub id: i64,
    pub tenant_id: i64,
    pub name: String,
    #[default]
    pub category: FurnitureCategory,
    pub description: Option<String>,
    pub width_mm: f64,
    pub height_mm: f64,
    pub depth_mm: f64,
    #[default]
    pub mounting: Mounting,
    #[default]
    pub load_profile: LoadProfile,
    #[default]
    #[schemars(with = "Vec<Part>")]
    pub parts: Json<Vec<Part>>,
    #[default]
    #[schemars(with = "Vec<Mechanism>")]
    pub mechanisms: Json<Vec<Mechanism>>,
    #[default]
    #[schemars(with = "Vec<Accessory>")]
    pub accessories: Json<Vec<Accessory>>,
    #[default]
    #[schemars(with = "Fastening")]
    pub fastening: Json<Fastening>,
    #[default]
    #[schemars(with = "Vec<JointOverride>")]
    pub joint_overrides: Json<Vec<JointOverride>>,
    #[default]
    #[schemars(with = "Vec<SceneObject>")]
    pub decorations: Json<Vec<SceneObject>>,
    #[schemars(with = "String")]
    pub created_at: Timestamp,
    #[schemars(with = "String")]
    pub updated_at: Timestamp,
}

tenant_owned!(Furniture);

/// A rectangular panel or board, sized along X/Y/Z and placed by its minimum corner (the furniture's front faces +Z).
/// `rotation` then turns it about its own centre; sizes, cuts, edges and fasteners stay the ones from before the turn.
/// The furniture input checks that `material_id` is one of the user's materials, since only it knows the user.
#[laravel::input]
#[derive(Clone, Debug, PartialEq, Serialize, JsonSchema)]
pub struct Part {
    #[validate(required, max_length(64))]
    pub uid: String,
    #[validate(required, max_length(120))]
    pub name: String,
    #[serde(default)]
    pub role: PartRole,
    #[validate(required)]
    pub material_id: i64,
    #[validate(required, min_value(1))]
    pub width_mm: f64,
    #[validate(required, min_value(1))]
    pub height_mm: f64,
    #[validate(required, min_value(1))]
    pub depth_mm: f64,
    #[validate(required)]
    pub x_mm: f64,
    #[validate(required)]
    pub y_mm: f64,
    #[validate(required)]
    pub z_mm: f64,
    /// How the part is turned about its own centre, for angles other than 90°: a brace at 45°, splayed legs…
    #[serde(default)]
    pub rotation: PartRotation,
    /// Edges finished with tape. Sizes are the finished ones: the cut plan takes off the tape's thickness.
    #[serde(default)]
    #[validate(max_items(4), distinct)]
    pub banded_edges: Vec<HingeEdge>,
    /// Ends or edges cut at an angle, one cut per side. Sizes stay the ones before the cut, from long point to long point.
    #[serde(default)]
    #[validate(max_items(6))]
    pub cuts: Vec<PartCut>,
    /// Fasteners placed by hand, driven into this part from one of its faces; they follow the part when it moves.
    #[serde(default)]
    #[validate(max_items(100))]
    pub fasteners: Vec<PartFastener>,
    /// The module it came with; parts of one module are selected and moved together.
    #[serde(default)]
    pub module: Option<PartModule>,
}

/// Degrees about the furniture's axes, counterclockwise seen from the tip of each: first X, then Y, then Z. All zero
/// for a part along the axes; quarter turns swap the part's sizes instead.
#[laravel::input]
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, JsonSchema)]
#[serde(default)]
pub struct PartRotation {
    #[validate(between(-180.0, 180.0))]
    pub x_deg: f64,
    #[validate(between(-180.0, 180.0))]
    pub y_deg: f64,
    #[validate(between(-180.0, 180.0))]
    pub z_deg: f64,
}

/// A module that was added to a piece of furniture.
#[laravel::input]
#[derive(Clone, Debug, PartialEq, Serialize, JsonSchema)]
pub struct PartModule {
    /// Tells it from another copy of the same module.
    #[validate(required, max_length(64))]
    pub uid: String,
    #[validate(required, max_length(120))]
    pub name: String,
}

/// An end or edge of a part sawn at an angle instead of square, as in a mitred frame.
#[laravel::input]
#[derive(Clone, Debug, PartialEq, Serialize, JsonSchema)]
pub struct PartCut {
    /// The side of the part that is cut.
    #[validate(required)]
    pub end: HingeEdge,
    /// The side, next to `end`, that keeps its full length: the outer side of a mitred corner.
    #[validate(required)]
    pub long_side: HingeEdge,
    /// Degrees away from a square cut: 45 for a mitre between two equal parts.
    #[validate(required, between(1.0, 80.0))]
    pub angle_deg: f64,
}

impl PartCut {
    /// What makes these cuts of one part impossible together: the position of the wrong one, and why.
    pub fn conflict(cuts: &[Self]) -> Option<(usize, &'static str)> {
        cuts.iter().enumerate().find_map(|(index, cut)| {
            if cut.end.facing().0 == cut.long_side.facing().0 {
                Some((index, "O lado comprido deve ser vizinho da ponta cortada."))
            } else if cuts[..index].iter().any(|earlier| earlier.end == cut.end) {
                Some((index, "Esta ponta já tem um corte."))
            } else {
                None
            }
        })
    }
}

/// A fastener at an exact spot of a part's face, driven straight into it. Missing sizes are chosen by the front-end.
#[laravel::input]
#[derive(Clone, Debug, PartialEq, Serialize, JsonSchema)]
pub struct PartFastener {
    #[validate(required, max_length(64))]
    pub uid: String,
    #[validate(required)]
    pub kind: PartFastenerKind,
    /// The face it goes in through.
    #[validate(required)]
    pub face: HingeEdge,
    /// Distance from the part's minimum corner along the face's first axis (X, or Y on the left and right faces).
    #[validate(required, between(0.0, 20000.0))]
    pub u_mm: f64,
    /// Distance along the face's other axis (Z, or Y on the front and back faces).
    #[validate(required, between(0.0, 20000.0))]
    pub v_mm: f64,
    #[validate(between(1.0, 30.0))]
    pub diameter_mm: Option<f64>,
    #[validate(between(5.0, 400.0))]
    pub length_mm: Option<f64>,
}

/// Parts that move together: a hinge swings them around one edge of the first part, a slide pulls them out to the front.
/// `limit` is the opening angle in degrees for hinges and the travel in mm for slides; `count` overrides the number of
/// hinges the front-end recommends. Missing `edge`/`anchor_uid` are inferred by the front-end from the parts' contacts.
#[laravel::input]
#[derive(Clone, Debug, PartialEq, Serialize, JsonSchema)]
pub struct Mechanism {
    #[validate(required, max_length(64))]
    pub uid: String,
    #[validate(required)]
    pub kind: MechanismKind,
    #[validate(required, max_items(50), distinct, each(required, max_length(64)))]
    pub part_uids: Vec<String>,
    #[validate(max_length(64))]
    pub anchor_uid: Option<String>,
    pub edge: Option<HingeEdge>,
    #[validate(required, min_value(0), max_value(3000))]
    pub limit: f64,
    #[validate(min_value(1), max_value(12))]
    pub count: Option<i64>,
    /// Slides only: the least room the slide needs on each side of the drawer box. 12.7 mm when missing.
    #[validate(between(0.0, 40.0))]
    pub clearance_mm: Option<f64>,
}

#[laravel::input]
#[derive(Clone, Debug, PartialEq, Serialize, JsonSchema)]
pub struct Accessory {
    #[validate(required)]
    pub material_id: i64,
    #[validate(required, min_value(0))]
    pub quantity: f64,
}

/// The furniture's default fastening: the front-end spaces screws `screw_spacing_mm` apart (nails `nail_spacing_mm`),
/// keeping them `edge_distance_mm` from the ends of the joint. Missing fields take their defaults.
#[laravel::input]
#[derive(Clone, Debug, PartialEq, Serialize, JsonSchema)]
#[serde(default)]
pub struct Fastening {
    pub wood_method: WoodFastening,
    pub metal_method: MetalFastening,
    #[validate(between(50.0, 1000.0))]
    pub screw_spacing_mm: f64,
    #[validate(between(10.0, 200.0))]
    pub edge_distance_mm: f64,
    #[validate(between(30.0, 500.0))]
    pub nail_spacing_mm: f64,
}

impl Default for Fastening {
    fn default() -> Self {
        Self {
            wood_method: WoodFastening::Screws,
            metal_method: MetalFastening::Weld,
            screw_spacing_mm: 150.0,
            edge_distance_mm: 40.0,
            nail_spacing_mm: 100.0,
        }
    }
}

/// Forces the fastening of the joint between two parts. `key` is `"<uidA>|<uidB>"` with the uids sorted, and a
/// `null` field keeps what the front-end would choose.
#[laravel::input]
#[derive(Clone, Debug, PartialEq, Serialize, JsonSchema)]
pub struct JointOverride {
    #[validate(required, max_length(140))]
    pub key: String,
    pub method: Option<JointMethod>,
    #[validate(min_value(0), max_value(500))]
    pub count: Option<i64>,
    #[validate(between(1.0, 30.0))]
    pub diameter_mm: Option<f64>,
    #[validate(between(5.0, 400.0))]
    pub length_mm: Option<f64>,
}

impl JointOverride {
    /// The key of the joint between two parts, whichever comes first.
    pub fn key_of(a: &str, b: &str) -> String {
        let (first, second) = if a < b { (a, b) } else { (b, a) };

        format!("{first}|{second}")
    }
}
