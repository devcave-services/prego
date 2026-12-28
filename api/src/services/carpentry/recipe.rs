use laravel::db;
use laravel::prelude::Enum;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use super::formula::Formula;
use crate::models::{HingeEdge, JointMethod, PartRole};

/// How to build something at any size.
///
/// Formulas may use the size (`W`, `H`, `D`), the thickness of the main sheet (`t`), of the `back` and of the `glass`,
/// the `wood` boards (thickness) and `wood_width`, the tube's section (`tube_w`, `tube_h`), the `gap` between fronts and
/// the `edge` gap around them, the slide's `clearance`, `has_tube` and `has_glass` (0 or 1), the recipe's own params and
/// variables and, in anything repeated, `i` (from 0) and `n` (from 1). Pieces of the palette also get the measures typed
/// in them (`own_w`, `own_h`, `own_d`, 0 when empty) and `has_host`, for when they go on an existing part.
#[laravel::input]
#[derive(Clone, Debug, Default, PartialEq, Serialize, JsonSchema)]
#[serde(default, deny_unknown_fields)]
pub struct Recipe {
    /// Materials it can't be built without, besides a sheet.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    #[validate(max_items(2), distinct)]
    pub needs: Vec<Need>,
    /// What people may choose besides the size, such as how many shelves.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    #[validate(max_items(12))]
    pub params: Vec<Param>,
    /// Values used more than once, each one able to use those before it.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    #[validate(max_items(40))]
    pub variables: Vec<Variable>,
    /// What has to be true for it to fit, and what to say otherwise.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    #[validate(max_items(12))]
    pub checks: Vec<Check>,
    #[validate(max_items(60))]
    pub steps: Vec<Step>,
}

/// Something a recipe asks of its size.
#[laravel::input]
#[derive(Clone, Debug, PartialEq, Serialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Check {
    /// Fails when this is 0.
    pub ensure: Formula,
    #[validate(required, max_length(200))]
    pub message: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum Need {
    Tube,
    Glass,
}

/// A whole number people may choose. Between 0 and 1 it's a yes or no.
#[laravel::input]
#[derive(Clone, Debug, PartialEq, Serialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Param {
    #[validate(required, max_length(30))]
    pub key: String,
    #[validate(required, max_length(60))]
    pub label: String,
    pub default: f64,
    pub min: f64,
    pub max: f64,
}

#[laravel::input]
#[derive(Clone, Debug, PartialEq, Serialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Variable {
    #[validate(required, max_length(30))]
    pub name: String,
    pub value: Formula,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema, db::Json)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Step {
    Cabinet(CabinetStep),
    Board(BoardStep),
    Drawer(DrawerStep),
    Bottles(BottlesStep),
}

/// What a part is made of.
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum MaterialSlot {
    /// The sheet for carcasses, doors and drawers.
    #[default]
    Main,
    /// The thinnest sheet, for backs and bottoms.
    Back,
    /// Solid boards; the main sheet when there are none.
    Wood,
    Tube,
    Glass,
}

/// One part, or a row of alike ones.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct BoardStep {
    /// `{n}` stands for the number of a repeated part.
    pub name: String,
    #[serde(default)]
    pub role: PartRole,
    #[serde(default)]
    pub material: MaterialSlot,
    /// Its lower left back corner: x, y, z.
    pub at: [Formula; 3],
    /// Width, height and depth.
    pub size: [Formula; 3],
    /// How many there are; one without it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub repeat: Option<Formula>,
    /// Left out when this is 0.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub when: Option<Formula>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hinge: Option<Hinge>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub joint: Option<JointTo>,
}

/// Makes a board open around one of its edges.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Hinge {
    pub edge: HingeEdge,
    /// How far it opens, in degrees.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub limit: Option<Formula>,
}

/// Fastens a board to an earlier one in a way that isn't the usual.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct JointTo {
    /// Name of the earlier part. When the recipe has none by that name, it's the existing part the piece goes on.
    pub to: String,
    pub method: JointMethod,
}

/// A box with a front of doors, drawers and open space.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct CabinetStep {
    /// Its corner; the origin without it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub at: Option<[Formula; 3]>,
    /// The whole size without it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub size: Option<[Formula; 3]>,
    #[serde(default)]
    pub top: CabinetTop,
    /// Without a back when this is 0.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub back: Option<Formula>,
    /// From left to right, with a divider between them.
    pub columns: Vec<Column>,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum CabinetTop {
    #[default]
    Panel,
    /// Two rails, for under a sink or a countertop.
    Rails,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub struct Column {
    /// Share of the width; 1 without it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub share: Option<Formula>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub repeat: Option<Formula>,
    /// From the top down, as one looks at the cabinet.
    pub rows: Vec<Row>,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(default, deny_unknown_fields)]
pub struct Row {
    pub front: RowFront,
    /// Clear height; rows without it split what is left by their `share`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub height: Option<Formula>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub share: Option<Formula>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub shelves: Option<Formula>,
    /// Cells for bottles lying down: across, then up.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bottles: Option<[Formula; 2]>,
    /// Clothes rail near the top.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub rail: bool,
    /// Glass doors.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub glass: bool,
    /// The side a single door's hinges are on; left without it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hinge: Option<HingeEdge>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub repeat: Option<Formula>,
    /// Left out when this is 0.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub when: Option<Formula>,
}

/// What closes the front of a row.
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum RowFront {
    #[default]
    Open,
    Door,
    /// Two doors that open to the sides.
    Doors,
    /// A door that opens upwards.
    Flap,
    Drawer,
    /// A fixed panel beside a door, for the blind corner of a kitchen.
    Corner,
}

/// A drawer on slides: its box fills a clear space, and its front stands before it.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct DrawerStep {
    /// Corner of the clear space between the sides.
    pub at: [Formula; 3],
    pub size: [Formula; 3],
    /// Left and bottom of the front.
    pub front_at: [Formula; 2],
    /// Width and height of the front.
    pub front_size: [Formula; 2],
}

/// Cells for bottles lying down.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct BottlesStep {
    pub at: [Formula; 3],
    pub size: [Formula; 3],
    pub across: Formula,
    pub up: Formula,
}
