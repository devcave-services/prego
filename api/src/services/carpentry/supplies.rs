use super::assembly::Assembly;
use super::carpenter::{Carpenter, CarpentryError, Order};
use super::kit::{Kit, KitChoice, KitError};
use super::recipe::Recipe;
use crate::models::{HardwareSpec, Material, Setting, Tenant};
use crate::support::rules::Gaps;

/// What a tenant can build with: its materials, the gaps it wants around fronts and the slides sold in shops.
#[derive(Clone, Debug)]
pub struct Supplies {
    pub materials: Vec<Material>,
    pub gaps: Gaps,
    pub slide_lengths: Vec<f64>,
}

impl Supplies {
    pub async fn of(tenant: &Tenant) -> laravel::Result<Self> {
        Ok(Self {
            materials: Material::query()
                .filter(Material::owned_by(tenant))
                .order_by(Material::name)
                .order_by(Material::id)
                .get()
                .await?,
            gaps: Gaps::from(&Setting::of(tenant).await?),
            slide_lengths: HardwareSpec::slide_lengths().await?,
        })
    }

    pub fn kit(&self, choice: KitChoice) -> Result<Kit, KitError> {
        Kit::pick(&self.materials, choice, self.gaps, self.slide_lengths.clone())
    }

    /// For what only takes tubes, so it can be made without having any sheet.
    pub fn metal_kit(&self, choice: KitChoice) -> Kit {
        Kit::of_metal(&self.materials, choice, self.gaps, self.slide_lengths.clone())
    }

    pub fn icon_kit(&self) -> Kit {
        Kit::for_icons(self.gaps, self.slide_lengths.clone())
    }

    /// Builds a recipe with the tenant's materials.
    pub fn build(&self, recipe: &Recipe, order: &Order, choice: KitChoice) -> Result<Assembly, CarpentryError> {
        Carpenter::new(&self.kit(choice)?).build(recipe, order)
    }

    /// Builds a recipe with materials that aren't the tenant's: to try it out, or for a picture.
    pub fn sketch(&self, recipe: &Recipe, order: &Order) -> Result<Assembly, CarpentryError> {
        Carpenter::new(&Kit::sample(self.gaps, self.slide_lengths.clone())).build(recipe, order)
    }
}
