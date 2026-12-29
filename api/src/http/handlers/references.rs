//! Checks the records an input names. An `exists` rule looks up a single value, so a list with it would take a query for
//! each item, hundreds for a big piece of furniture; these take one for each table.

use laravel::prelude::*;
use laravel::validation::{Rule, Rules};

use crate::models::{Accessory, Material, Part, RoomType, SceneModel, SceneObject, Tenant};

/// The fields of a list's items that name something, such as `parts.0.material_id`, with what they name.
pub(super) fn fields<I, V: Into<Option<i64>>>(
    list: &str,
    field: &str,
    items: &[I],
    value: impl Fn(&I) -> V,
) -> Vec<(String, i64)> {
    items
        .iter()
        .enumerate()
        .filter_map(|(index, item)| Some((format!("{list}.{index}.{field}"), value(item).into()?)))
        .collect()
}

/// Refuses the fields whose value isn't a `known` one, which are only fetched if there is a field to check.
pub(super) async fn only_known<T: PartialEq>(
    rules: Rules,
    known: impl Future<Output = laravel::Result<Vec<T>>>,
    fields: Vec<(String, T)>,
) -> laravel::Result<Rules> {
    if fields.is_empty() {
        return Ok(rules);
    }
    let known = known.await?;

    Ok(fields
        .into_iter()
        .filter(|(_, value)| !known.contains(value))
        .fold(rules, |rules, (field, _)| {
            // Without any choice it always fails, with the same message as `exists`...
            rules.field(field, [Rule::one_of([""; 0])])
        }))
}

/// Parts and accessories may only use the tenant's own materials, and decorations its own models.
pub(super) async fn only_own_records(
    rules: Rules,
    tenant: &Tenant,
    parts: &[Part],
    accessories: &[Accessory],
    decorations: &[SceneObject],
) -> laravel::Result<Rules> {
    let mut materials = fields("parts", "material_id", parts, |part| part.material_id);
    materials.extend(fields("accessories", "material_id", accessories, |accessory| {
        accessory.material_id
    }));
    let rules = only_known(rules, Material::ids_of(tenant), materials).await?;

    only_own_models(rules, tenant, "decorations", decorations).await
}

/// Limits one optional field to the tenant's materials.
pub(super) fn only_own_material(rules: Rules, tenant: &Tenant, field: &str) -> Rules {
    rules.field(field, [Rule::exists(Material::id).filter(Material::owned_by(tenant))])
}

/// Limits the models of 3D objects to the tenant's own.
pub(super) async fn only_own_models(
    rules: Rules,
    tenant: &Tenant,
    list: &str,
    objects: &[SceneObject],
) -> laravel::Result<Rules> {
    let models = fields(list, "model_id", objects, |object| object.model_id);

    only_known(rules, SceneModel::ids_of(tenant), models).await
}

/// Limits `rooms` to the types a tenant sees or, without one, to the shared ones.
pub(super) async fn only_known_rooms(
    rules: Rules,
    tenant: Option<&Tenant>,
    rooms: &[String],
) -> laravel::Result<Rules> {
    let rooms = rooms
        .iter()
        .enumerate()
        .map(|(index, key)| (format!("rooms.{index}"), key.clone()))
        .collect();

    only_known(rules, RoomType::keys_for(tenant), rooms).await
}
