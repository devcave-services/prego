use std::collections::HashSet;

use laravel::http::{Created, NoContent};
use laravel::model::{create, update};
use laravel::prelude::*;
use laravel::validation::{InvalidInput, Rule, Rules};
use schemars::JsonSchema;

use crate::http::middleware::Current;
use crate::models::{
    Accessory, Fastening, Furniture, FurnitureCategory, JointOverride, LoadProfile, Material, Mechanism, Member,
    Mounting, Part, PartCut, SceneModel, SceneObject, Tenant,
};

#[laravel::input(fills = Furniture)]
#[derive(JsonSchema)]
#[validate(authenticated, rules = Self::rules)]
pub struct FurnitureInput {
    #[validate(required, max_length(120))]
    pub name: String,
    #[validate(required)]
    pub category: FurnitureCategory,
    #[validate(max_length(2000))]
    pub description: Option<String>,
    #[validate(required, min_value(1))]
    pub width_mm: f64,
    #[validate(required, min_value(1))]
    pub height_mm: f64,
    #[validate(required, min_value(1))]
    pub depth_mm: f64,
    #[serde(default)]
    pub mounting: Mounting,
    #[serde(default)]
    pub load_profile: LoadProfile,
    #[serde(default)]
    #[validate(max_items(500))]
    pub parts: Vec<Part>,
    #[serde(default)]
    #[validate(max_items(200))]
    pub mechanisms: Vec<Mechanism>,
    #[serde(default)]
    #[validate(max_items(200))]
    pub accessories: Vec<Accessory>,
    #[serde(default)]
    pub fastening: Fastening,
    #[serde(default)]
    #[validate(max_items(1000))]
    pub joint_overrides: Vec<JointOverride>,
    /// Imported 3D models shown on the furniture, such as a vase on a shelf. They are never built, cut or priced.
    #[serde(default)]
    #[validate(max_items(100))]
    pub decorations: Vec<SceneObject>,
}

impl FurnitureInput {
    /// Parts and accessories may only use the tenant's own materials, and decorations its own models.
    async fn rules(&self, request: &Request, rules: Rules) -> laravel::Result<Rules> {
        let member = Current::of(request)?;

        Ok(only_own_records(
            rules,
            &member.tenant,
            self.parts.len(),
            self.accessories.len(),
            self.decorations.len(),
        ))
    }
}

/// Lists the user's furniture with all of its parts, latest first.
#[mcp::tool(name = "list_furniture")]
pub async fn index(Current(member): Current<Member>) -> laravel::Result<Json<Vec<Furniture>>> {
    let furniture = Furniture::query()
        .filter(Furniture::owned_by(&member.tenant))
        .latest(Furniture::updated_at)
        .order_by(Furniture::id)
        .get()
        .await?;

    Ok(Json(furniture))
}

/// Creates a piece of furniture from its parts. Look up `material_id`s with `list_materials` first.
#[mcp::tool(name = "create_furniture")]
pub async fn store(
    Current(member): Current<Member>,
    Valid(input): Valid<FurnitureInput>,
) -> laravel::Result<Created<Furniture>> {
    check_part_references(&input.parts, &input.mechanisms, &input.joint_overrides)?;

    let furniture = create!(Furniture {
        tenant_id: member.tenant.id,
        ..input
    })
    .await?;

    Ok(Created(furniture))
}

/// Shows one piece of furniture with its parts, mechanisms, accessories and fastening.
#[mcp::tool(name = "get_furniture")]
pub async fn show(Current(member): Current<Member>, furniture: Furniture) -> laravel::Result<Json<Furniture>> {
    member.ensure_owns(&furniture)?;

    Ok(Json(furniture))
}

/// Replaces a piece of furniture. Send every field, starting from `get_furniture`: lists left out become empty.
#[mcp::tool(name = "update_furniture")]
pub async fn update(
    Current(member): Current<Member>,
    mut furniture: Furniture,
    Valid(input): Valid<FurnitureInput>,
) -> laravel::Result<Json<Furniture>> {
    member.ensure_owns(&furniture)?;
    check_part_references(&input.parts, &input.mechanisms, &input.joint_overrides)?;

    update!(furniture { ..input }).await?;

    Ok(Json(furniture))
}

pub async fn destroy(Current(member): Current<Member>, furniture: Furniture) -> laravel::Result<NoContent> {
    member.ensure_owns(&furniture)?;

    furniture.delete().await?;

    Ok(NoContent)
}

/// Limits so many parts and accessories to the tenant's materials, and so many decorations to its 3D models.
pub(super) fn only_own_records(
    rules: Rules,
    tenant: &Tenant,
    parts: usize,
    accessories: usize,
    decorations: usize,
) -> Rules {
    let parts = (0..parts).map(|index| format!("parts.{index}.material_id"));
    let accessories = (0..accessories).map(|index| format!("accessories.{index}.material_id"));

    let rules = (0..decorations).fold(rules, |rules, index| {
        rules.field(
            format!("decorations.{index}.model_id"),
            [Rule::exists(SceneModel::id).filter(SceneModel::owned_by(tenant))],
        )
    });

    parts
        .chain(accessories)
        .fold(rules, |rules, field| only_own_material(rules, tenant, field))
}

/// Limits a field to the tenant's materials.
pub(super) fn only_own_material(rules: Rules, tenant: &Tenant, field: impl Into<String>) -> Rules {
    rules.field(
        field.into(),
        [Rule::exists(Material::id).filter(Material::owned_by(tenant))],
    )
}

/// Mechanisms and joint overrides name parts by uid, so they must name parts of the same furniture or module.
pub(super) fn check_part_references(
    parts: &[Part],
    mechanisms: &[Mechanism],
    joint_overrides: &[JointOverride],
) -> laravel::Result<()> {
    let mut errors = InvalidInput::new();
    let uids: HashSet<&str> = parts.iter().map(|part| part.uid.as_str()).collect();

    check_cuts(parts, &mut errors);
    check_mechanisms(mechanisms, &uids, &mut errors);
    check_joint_overrides(joint_overrides, &uids, &mut errors);

    if errors.is_empty() { Ok(()) } else { Err(errors.into()) }
}

/// Each side of a part is cut once, sloping toward a neighbouring side.
fn check_cuts(parts: &[Part], errors: &mut InvalidInput) {
    for (index, part) in parts.iter().enumerate() {
        if let Some((position, problem)) = PartCut::conflict(&part.cuts) {
            errors.add(format!("parts.{index}.cuts.{position}.long_side"), problem);
        }
    }
}

/// A mechanism may only move parts of this furniture, each part may only have one, and it can't be anchored to itself.
fn check_mechanisms(mechanisms: &[Mechanism], uids: &HashSet<&str>, errors: &mut InvalidInput) {
    let mut moving = HashSet::new();

    for (index, mechanism) in mechanisms.iter().enumerate() {
        for (position, uid) in mechanism.part_uids.iter().enumerate() {
            let field = format!("mechanisms.{index}.part_uids.{position}");

            if !uids.contains(uid.as_str()) {
                errors.add(field, format!("A peça \"{uid}\" não existe neste móvel."));
            } else if !moving.insert(uid.as_str()) {
                errors.add(field, format!("A peça \"{uid}\" já se move em outro mecanismo."));
            }
        }

        if let Some(anchor) = &mechanism.anchor_uid {
            let field = format!("mechanisms.{index}.anchor_uid");

            if !uids.contains(anchor.as_str()) {
                errors.add(field, format!("A peça \"{anchor}\" não existe neste móvel."));
            } else if mechanism.part_uids.contains(anchor) {
                errors.add(field, "O mecanismo não pode ficar preso numa peça que ele mesmo move.");
            }
        }
    }
}

/// A joint is keyed `"<uidA>|<uidB>"`: two different parts of this furniture in ascending order, overridden only once.
fn check_joint_overrides(joint_overrides: &[JointOverride], uids: &HashSet<&str>, errors: &mut InvalidInput) {
    let mut keys = HashSet::new();

    for (index, joint) in joint_overrides.iter().enumerate() {
        let field = format!("joint_overrides.{index}.key");
        let pair = joint.key.split_once('|').filter(|(_, second)| !second.contains('|'));

        let Some((first, second)) = pair else {
            errors.add(field, "A junta deve ter o formato \"<peça>|<peça>\".");
            continue;
        };

        if let Some(missing) = [first, second].into_iter().find(|uid| !uids.contains(uid)) {
            errors.add(field, format!("A peça \"{missing}\" não existe neste móvel."));
        } else if first >= second {
            errors.add(
                field,
                "As peças da junta devem ser diferentes e estar em ordem crescente.",
            );
        } else if !keys.insert(joint.key.as_str()) {
            errors.add(field, "Esta junta já foi configurada.");
        }
    }
}
