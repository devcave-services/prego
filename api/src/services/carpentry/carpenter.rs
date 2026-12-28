use std::collections::BTreeMap;

use super::assembly::{Assembly, Cut};
use super::cabinet::{Cabinet, Stack, Tally, bottle_cells};
use super::drawer::Drawer;
use super::formula::{Formula, FormulaError, Scope};
use super::kit::{Kit, KitError};
use super::recipe::{BoardStep, BottlesStep, CabinetStep, DrawerStep, Recipe, Step};
use crate::models::HingeEdge;
use crate::support::rules::RULES;

/// The most parts a piece of furniture may have.
pub const MAX_PARTS: usize = 500;

/// The size something was ordered in, and what was chosen for it.
#[derive(Clone, Debug, Default)]
pub struct Order {
    /// Width, height and depth.
    pub size: [f64; 3],
    /// Measures typed for it, instead of the ones the recipe works out.
    pub own_size: [Option<f64>; 3],
    /// The existing part it goes on.
    pub host_uid: Option<String>,
    /// Values for the recipe's params; those left out take their defaults.
    pub params: BTreeMap<String, f64>,
    /// Room for each slide, when they aren't the usual ones.
    pub clearance: Option<f64>,
}

/// Why something can't be built.
#[derive(Clone, Debug, PartialEq, thiserror::Error)]
pub enum CarpentryError {
    #[error(transparent)]
    Kit(#[from] KitError),
    #[error("A receita tem um problema: {0}.")]
    Formula(#[from] FormulaError),
    #[error("A receita tem um problema: a peça \"{0}\", citada numa junta, não existe antes dela.")]
    UnknownPart(String),
    #[error("\"{0}\" não cabe nestas medidas. Aumente o tamanho ou escolha menos divisões.")]
    DoesNotFit(String),
    #[error("Seriam mais de {MAX_PARTS} peças. Diminua o tamanho ou as divisões.")]
    TooManyParts,
    #[error("As medidas deste módulo são fixas: ele foi guardado com as peças prontas.")]
    FixedSize,
    #[error("{0}")]
    Refused(String),
}

/// Follows recipes with one kit of materials.
pub struct Carpenter<'a> {
    kit: &'a Kit,
}

impl Order {
    pub fn sized(size: [f64; 3]) -> Self {
        Self {
            size,
            ..Self::default()
        }
    }

    /// Whether a yes-or-no param was chosen.
    pub fn is_on(&self, param: &str) -> bool {
        self.params.get(param).is_some_and(|value| *value != 0.0)
    }
}

impl<'a> Carpenter<'a> {
    pub fn new(kit: &'a Kit) -> Self {
        Self { kit }
    }

    pub fn build(&self, recipe: &Recipe, order: &Order) -> Result<Assembly, CarpentryError> {
        self.kit.check(&recipe.needs)?;

        let mut job = Job {
            kit: self.kit,
            scope: self.scope(recipe, order)?,
            order,
            assembly: Assembly::default(),
            tally: Tally::default(),
        };
        for check in &recipe.checks {
            if !check.ensure.holds_in(&job.scope)? {
                return Err(CarpentryError::Refused(check.message.clone()));
            }
        }
        for step in &recipe.steps {
            job.follow(step)?;
        }

        job.assembly.ensure_it_fits()
    }

    /// The names a recipe's formulas may use.
    fn scope(&self, recipe: &Recipe, order: &Order) -> Result<Scope, FormulaError> {
        let kit = self.kit;
        let [w, h, d] = order.size;
        let own = order.own_size.map(Option::unwrap_or_default);
        let bar = kit.tube.map_or([0.0, 0.0], |bar| [bar.width, bar.height]);
        let mut scope = Scope::default();
        for (name, value) in [
            ("W", w),
            ("H", h),
            ("D", d),
            ("t", kit.main.thickness),
            ("back", kit.back.thickness),
            ("wood", kit.wood.thickness),
            ("wood_width", kit.wood_width),
            ("glass", kit.glass.map_or(0.0, |glass| glass.thickness)),
            ("tube_w", bar[0]),
            ("tube_h", bar[1]),
            ("has_tube", f64::from(kit.tube.is_some())),
            ("has_glass", f64::from(kit.glass.is_some())),
            ("gap", kit.gaps.door_mm),
            ("edge", kit.gaps.edge_mm),
            ("own_w", own[0]),
            ("own_h", own[1]),
            ("own_d", own[2]),
            ("has_host", f64::from(order.host_uid.is_some())),
            ("clearance", order.clearance.unwrap_or(RULES.slide_clearance_mm)),
        ] {
            scope.set(name, value);
        }
        for param in &recipe.params {
            let chosen = order.params.get(&param.key).copied().unwrap_or(param.default);
            scope.set(&param.key, chosen.round().max(param.min).min(param.max));
        }
        for variable in &recipe.variables {
            let value = variable.value.in_scope(&scope)?;
            scope.set(&variable.name, value);
        }

        Ok(scope)
    }
}

/// One recipe being followed.
struct Job<'a> {
    kit: &'a Kit,
    scope: Scope,
    order: &'a Order,
    assembly: Assembly,
    tally: Tally,
}

impl Job<'_> {
    fn follow(&mut self, step: &Step) -> Result<(), CarpentryError> {
        match step {
            Step::Cabinet(cabinet) => self.cabinet(cabinet)?,
            Step::Board(board) => self.boards(board)?,
            Step::Drawer(drawer) => self.drawer(drawer)?,
            Step::Bottles(bottles) => self.bottles(bottles)?,
        }
        if self.assembly.parts.len() > MAX_PARTS {
            return Err(CarpentryError::TooManyParts);
        }

        Ok(())
    }

    fn cabinet(&mut self, step: &CabinetStep) -> Result<(), CarpentryError> {
        let at = step.at.as_ref().map_or(Ok([0.0; 3]), |at| values(at, &self.scope))?;
        let size = step
            .size
            .as_ref()
            .map_or(Ok(self.order.size), |size| values(size, &self.scope))?;
        let has_back = step.back.as_ref().map_or(Ok(true), |back| back.holds_in(&self.scope))?;
        let stacks = Stack::all(&step.columns, &self.scope)?;
        if stacks.iter().map(Stack::len).sum::<usize>() > MAX_PARTS {
            return Err(CarpentryError::TooManyParts);
        }

        Cabinet::new(self.kit, &mut self.assembly, &mut self.tally, at, size, has_back).build(&stacks, step.top)?;

        Ok(())
    }

    fn boards(&mut self, step: &BoardStep) -> Result<(), CarpentryError> {
        let times = step
            .repeat
            .as_ref()
            .map_or(Ok(1), |repeat| repeat.count_in(&self.scope))?;
        if times > MAX_PARTS {
            return Err(CarpentryError::TooManyParts);
        }

        let panel = self.kit.panel(step.material);
        for index in 0..times {
            let scope = self.scope.with("i", index as f64).with("n", (index + 1) as f64);
            if let Some(when) = &step.when
                && !when.holds_in(&scope)?
            {
                continue;
            }

            let name = step.name.replace("{n}", &(index + 1).to_string());
            let cut = Cut::new(name, panel?, values(&step.at, &scope)?, values(&step.size, &scope)?);
            let uid = self.assembly.cut(cut.role(step.role));

            if let Some(joint) = &step.joint {
                let other = self
                    .assembly
                    .uid_of(&joint.to)
                    .or(self.order.host_uid.as_deref())
                    .ok_or_else(|| CarpentryError::UnknownPart(joint.to.clone()))?
                    .to_owned();
                self.assembly.fasten(&uid, &other, joint.method);
            }
            if let Some(hinge) = &step.hinge {
                let usual = if hinge.edge == HingeEdge::Top {
                    RULES.flap_limit_deg
                } else {
                    RULES.hinge_limit_deg
                };
                let limit = hinge.limit.as_ref().map_or(Ok(usual), |limit| limit.in_scope(&scope))?;
                self.assembly.hang(uid, hinge.edge, limit);
            }
        }

        Ok(())
    }

    fn drawer(&mut self, step: &DrawerStep) -> Result<(), CarpentryError> {
        self.tally.drawers += 1;

        Drawer {
            number: self.tally.drawers,
            at: values(&step.at, &self.scope)?,
            size: values(&step.size, &self.scope)?,
            front_at: values(&step.front_at, &self.scope)?,
            front_size: values(&step.front_size, &self.scope)?,
            clearance: self.order.clearance,
        }
        .build(self.kit, &mut self.assembly);

        Ok(())
    }

    fn bottles(&mut self, step: &BottlesStep) -> Result<(), CarpentryError> {
        let at = values(&step.at, &self.scope)?;
        let size = values(&step.size, &self.scope)?;
        let across = step.across.count_in(&self.scope)?.max(1);
        let up = step.up.count_in(&self.scope)?.max(1);
        if across.saturating_mul(up) > MAX_PARTS {
            return Err(CarpentryError::TooManyParts);
        }

        bottle_cells(&mut self.assembly, self.kit.main, at, size, across, up);

        Ok(())
    }
}

fn values<const N: usize>(formulas: &[Formula; N], scope: &Scope) -> Result<[f64; N], FormulaError> {
    let mut values = [0.0; N];
    for (value, formula) in values.iter_mut().zip(formulas) {
        *value = formula.in_scope(scope)?;
    }

    Ok(values)
}
