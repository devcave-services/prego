use std::collections::HashMap;

use laravel::str;
use schemars::JsonSchema;
use serde::Serialize;

use super::carpenter::CarpentryError;
use super::edge_tape;
use super::kit::Panel;
use crate::models::{
    HingeEdge, JointMethod, JointOverride, Mechanism, MechanismKind, Part, PartModule, PartRole, PartRotation,
};
use crate::support::geometry::round;

/// Thinner than any board, so a part this small came out of sizes that don't work.
const SMALLEST_PART_MM: f64 = 1.0;

/// What a recipe turned into: parts that already touch, and what makes some of them move.
#[derive(Clone, Debug, Default, PartialEq, Serialize, JsonSchema)]
pub struct Assembly {
    pub parts: Vec<Part>,
    pub mechanisms: Vec<Mechanism>,
    /// Joints that aren't fastened the usual way.
    pub joint_overrides: Vec<JointOverride>,
}

/// A part about to be cut.
#[derive(Clone, Debug)]
pub struct Cut {
    pub name: String,
    pub role: PartRole,
    pub panel: Panel,
    pub at: [f64; 3],
    pub size: [f64; 3],
}

impl Cut {
    pub fn new(name: impl Into<String>, panel: Panel, at: [f64; 3], size: [f64; 3]) -> Self {
        Self {
            name: name.into(),
            role: PartRole::Structure,
            panel,
            at,
            size,
        }
    }

    pub fn role(self, role: PartRole) -> Self {
        Self { role, ..self }
    }
}

impl Assembly {
    /// Another copy of these parts, with uids of its own.
    pub fn copy_of(parts: &[Part], mechanisms: &[Mechanism], joint_overrides: &[JointOverride]) -> Self {
        let uids: HashMap<&str, String> = parts.iter().map(|part| (part.uid.as_str(), str::random(10))).collect();
        let renamed = |uid: &str| uids.get(uid).cloned();

        Self {
            parts: parts
                .iter()
                .map(|part| Part {
                    uid: renamed(&part.uid).unwrap_or_default(),
                    ..part.clone()
                })
                .collect(),
            mechanisms: mechanisms
                .iter()
                .map(|mechanism| Mechanism {
                    uid: str::random(10),
                    part_uids: mechanism.part_uids.iter().filter_map(|uid| renamed(uid)).collect(),
                    anchor_uid: mechanism.anchor_uid.as_deref().and_then(renamed),
                    ..mechanism.clone()
                })
                .collect(),
            joint_overrides: joint_overrides
                .iter()
                .filter_map(|joint| {
                    let (a, b) = joint.key.split_once('|')?;

                    Some(JointOverride {
                        key: JointOverride::key_of(&renamed(a)?, &renamed(b)?),
                        ..joint.clone()
                    })
                })
                .collect(),
        }
    }

    /// Puts it somewhere else, as one module of a piece of furniture.
    pub fn placed(mut self, at: [f64; 3], module: &PartModule) -> Self {
        for part in &mut self.parts {
            part.x_mm = round(part.x_mm + at[0]);
            part.y_mm = round(part.y_mm + at[1]);
            part.z_mm = round(part.z_mm + at[2]);
            part.module = Some(module.clone());
        }

        self
    }

    /// Adds a part, with the usual tape on its edges, and returns its uid.
    pub fn cut(&mut self, cut: Cut) -> String {
        let [width_mm, height_mm, depth_mm] = cut.size.map(round);
        let [x_mm, y_mm, z_mm] = cut.at.map(round);
        let uid = str::random(10);
        let mut part = Part {
            uid: uid.clone(),
            name: cut.name,
            role: cut.role,
            material_id: cut.panel.material_id,
            width_mm,
            height_mm,
            depth_mm,
            x_mm,
            y_mm,
            z_mm,
            rotation: PartRotation::default(),
            banded_edges: Vec::new(),
            cuts: Vec::new(),
            fasteners: Vec::new(),
            module: None,
        };
        if cut.panel.taped {
            part.banded_edges = edge_tape::usual_edges(&part);
        }
        self.parts.push(part);

        uid
    }

    pub fn hang(&mut self, part_uid: String, edge: HingeEdge, limit: f64) {
        self.move_together(MechanismKind::Hinge, vec![part_uid], Some(edge), limit, None);
    }

    pub fn slide(&mut self, part_uids: Vec<String>, travel: f64, clearance_mm: Option<f64>) {
        self.move_together(MechanismKind::Slide, part_uids, None, travel, clearance_mm);
    }

    fn move_together(
        &mut self,
        kind: MechanismKind,
        part_uids: Vec<String>,
        edge: Option<HingeEdge>,
        limit: f64,
        clearance_mm: Option<f64>,
    ) {
        self.mechanisms.push(Mechanism {
            uid: str::random(10),
            kind,
            part_uids,
            anchor_uid: None,
            edge,
            limit,
            count: None,
            clearance_mm,
        });
    }

    pub fn fasten(&mut self, a: &str, b: &str, method: JointMethod) {
        self.joint_overrides.push(JointOverride {
            key: JointOverride::key_of(a, b),
            method: Some(method),
            count: None,
            diameter_mm: None,
            length_mm: None,
        });
    }

    pub fn ensure_it_fits(self) -> Result<Self, CarpentryError> {
        let too_small = self
            .parts
            .iter()
            .find(|part| part.width_mm.min(part.height_mm).min(part.depth_mm) < SMALLEST_PART_MM);

        match too_small {
            Some(part) => Err(CarpentryError::DoesNotFit(part.name.clone())),
            None => Ok(self),
        }
    }

    pub fn uid_of(&self, name: &str) -> Option<&str> {
        self.parts
            .iter()
            .find(|part| part.name == name)
            .map(|part| part.uid.as_str())
    }
}
