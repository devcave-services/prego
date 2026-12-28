//! Builds furniture from recipes: the descriptions kept in the catalog, made to any size with the tenant's own materials.
//!
//! A [`Recipe`] says which boards, cabinets and drawers something has, in [`Formula`]s over its size. A [`Kit`] is what
//! it's made of. A [`Carpenter`] puts the two together into an [`Assembly`] of parts, mechanisms and joints.

mod assembly;
mod cabinet;
mod carpenter;
mod drawer;
mod edge_tape;
mod formula;
mod kit;
mod modules;
mod pieces;
mod recipe;
mod supplies;

pub use self::assembly::Assembly;
pub use self::carpenter::{Carpenter, CarpentryError, Order};
pub use self::formula::{Formula, FormulaError};
pub use self::kit::{Bar, Kit, KitChoice, KitError, Panel, slide_for};
pub use self::modules::{BuiltModule, ModuleSummary};
pub use self::recipe::{
    BoardStep, BottlesStep, CabinetStep, CabinetTop, Check, Column, DrawerStep, Hinge, JointTo, MaterialSlot, Need,
    Param, Recipe, Row, RowFront, Step, Variable,
};
pub use self::supplies::Supplies;
