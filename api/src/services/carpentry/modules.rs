use schemars::JsonSchema;
use serde::Serialize;

use super::assembly::Assembly;
use super::carpenter::{CarpentryError, Order};
use super::kit::KitChoice;
use super::recipe::Param;
use super::supplies::Supplies;
use crate::models::{Entry, FurnitureModule, ModuleSection, Mounting};

impl FurnitureModule {
    pub fn size(&self) -> [f64; 3] {
        [self.width_mm, self.height_mm, self.depth_mm]
    }

    /// A new copy of the module, built to order when it has a recipe.
    pub fn assemble(&self, supplies: &Supplies, order: &Order, choice: KitChoice) -> Result<Assembly, CarpentryError> {
        let Some(recipe) = &self.recipe else {
            if order.size != self.size() {
                return Err(CarpentryError::FixedSize);
            }

            return Ok(Assembly::copy_of(&self.parts, &self.mechanisms, &self.joint_overrides));
        };

        supplies.build(
            recipe,
            order,
            KitChoice {
                main: choice.main.or(self.material_id),
                back: choice.back.or(self.back_material_id),
                ..choice
            },
        )
    }
}

/// A module as the tenant gets it: at its usual size, in the tenant's materials.
#[derive(Clone, Debug, Serialize, JsonSchema)]
pub struct BuiltModule {
    #[serde(flatten)]
    pub entry: Entry<FurnitureModule>,
    /// Why it can't be built with what the tenant has. Its parts are only a picture then.
    pub unavailable: Option<String>,
}

impl BuiltModule {
    pub fn new(mut entry: Entry<FurnitureModule>, supplies: &Supplies) -> Self {
        let module = &mut entry.record;
        let Some(recipe) = &module.recipe else {
            return Self {
                entry,
                unavailable: None,
            };
        };

        let order = Order::sized(module.size());
        let (assembly, unavailable) = match module.assemble(supplies, &order, KitChoice::default()) {
            Ok(assembly) => (assembly, None),
            Err(error) => (
                supplies.sketch(recipe, &order).unwrap_or_default(),
                Some(error.to_string()),
            ),
        };
        module.parts = assembly.parts.into();
        module.mechanisms = assembly.mechanisms.into();
        module.joint_overrides = assembly.joint_overrides.into();

        Self { entry, unavailable }
    }
}

/// What a module is, without its parts: enough to choose one.
#[derive(Clone, Debug, Serialize, JsonSchema)]
pub struct ModuleSummary {
    pub id: i64,
    pub name: String,
    pub description: Option<String>,
    pub section: ModuleSection,
    /// Keys of the room types it's for; empty for all.
    pub rooms: Vec<String>,
    pub mounting: Mounting,
    pub width_mm: f64,
    pub height_mm: f64,
    pub depth_mm: f64,
    /// Whether it can be built in other sizes.
    pub any_size: bool,
    /// What can be chosen besides the size.
    pub params: Vec<Param>,
}

impl From<Entry<FurnitureModule>> for ModuleSummary {
    fn from(entry: Entry<FurnitureModule>) -> Self {
        let module = entry.record;
        let recipe = module.recipe.map(|recipe| recipe.0);

        Self {
            id: module.id,
            name: module.name,
            description: module.description,
            section: module.section,
            rooms: module.rooms.0,
            mounting: module.mounting,
            width_mm: module.width_mm,
            height_mm: module.height_mm,
            depth_mm: module.depth_mm,
            any_size: recipe.is_some(),
            params: recipe.map(|recipe| recipe.params).unwrap_or_default(),
        }
    }
}
