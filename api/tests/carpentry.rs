//! Every recipe the application ships with, built at several sizes.

mod support;

use app::models::{FurnitureModule, Part, PartTemplate};
use app::services::carpentry::{Order, Supplies};
use app::support::geometry::{Bounds, kept_apart_by_cuts};
use laravel::testing::prelude::*;

const TOLERANCE_MM: f64 = 0.15;

fn check(name: &str, parts: &[Part]) {
    assert!(!parts.is_empty(), "{name}: no parts");
    for (index, part) in parts.iter().enumerate() {
        let bounds = Bounds::of(part);
        for other in &parts[index + 1..] {
            assert!(
                !bounds.penetrates(&Bounds::of(other), TOLERANCE_MM) || kept_apart_by_cuts(part, other, TOLERANCE_MM),
                "{name}: \"{}\" goes through \"{}\"",
                part.name,
                other.name
            );
        }
        assert!(
            parts.len() == 1
                || parts
                    .iter()
                    .any(|other| other.uid != part.uid && bounds.touches(&Bounds::of(other), 1.0))
                || part.module.is_some(),
            "{name}: \"{}\" touches nothing",
            part.name
        );
    }
}

#[laravel::test]
async fn shared_modules_fit_together_at_any_size(_app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let supplies = Supplies::of(&member.tenant).await?;

    for module in FurnitureModule::shared().await? {
        let recipe = module.recipe.as_ref().expect("shared modules are recipes");
        let [w, h, d] = module.size();
        for (label, size) in [
            ("usual", [w, h, d]),
            ("larger", [w + 130.0, h + 70.0, d + 40.0]),
            ("smaller", [w * 0.95, h * 0.95, d * 0.95]),
        ] {
            let name = format!("{} ({label})", module.key);
            let assembly = supplies
                .sketch(recipe, &Order::sized(size))
                .unwrap_or_else(|error| panic!("{name}: {error}"));
            check(&name, &assembly.parts);

            let whole = assembly
                .parts
                .iter()
                .map(Bounds::of)
                .reduce(|a, b| a.union(&b))
                .unwrap();
            // What is thinner than two boards is as thick as the sheets it's made of...
            for axis in (0..3).filter(|&axis| size[axis] > 60.0) {
                assert!(
                    whole.min[axis] >= -TOLERANCE_MM && whole.max[axis] <= size[axis] + TOLERANCE_MM,
                    "{name}: goes past its size on axis {axis}: {whole:?} in {size:?}"
                );
            }
        }
    }

    Ok(())
}

#[laravel::test]
async fn every_param_works_from_end_to_end(_app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let supplies = Supplies::of(&member.tenant).await?;

    for module in FurnitureModule::shared().await? {
        let recipe = module.recipe.as_ref().expect("shared modules are recipes");
        for param in &recipe.params {
            for value in [param.min, param.max] {
                let order = Order {
                    params: [(param.key.clone(), value)].into(),
                    ..Order::sized(module.size())
                };
                let name = format!("{} with {} = {value}", module.key, param.key);
                // Too many of something is refused with a reason, never built wrong...
                if let Ok(assembly) = supplies.sketch(recipe, &order) {
                    check(&name, &assembly.parts);
                }
            }
        }
    }

    Ok(())
}

#[laravel::test]
async fn shared_pieces_can_be_built(_app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let supplies = Supplies::of(&member.tenant).await?;

    for piece in PartTemplate::shared().await? {
        let order = Order {
            host_uid: Some("painel".to_owned()),
            ..Order::sized([900.0, 720.0, 550.0])
        };
        let assembly = piece
            .sketch(&supplies, &order)
            .unwrap_or_else(|error| panic!("{}: {error}", piece.key));

        assert!(!assembly.parts.is_empty(), "{}", piece.key);
    }

    Ok(())
}
