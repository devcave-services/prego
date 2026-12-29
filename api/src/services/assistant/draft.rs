//! The furniture the assistant works on: the editor's unsaved draft, changed by the agent's tools.

use std::collections::{BTreeMap, HashSet};

use laravel::str;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use crate::models::{
    Accessory, Entry, Fastening, FurnitureCategory, FurnitureModule, HingeEdge, JointOverride, LoadProfile, Material,
    MaterialKind, Mechanism, MechanismKind, Mounting, Part, PartCut, PartModule, PartRole, PartRotation, SceneObject,
};
use crate::services::carpentry::{Assembly, KitChoice, Order, Supplies, slide_for};
use crate::support::geometry::{Bounds, round};
use crate::support::rules::{Gaps, LIMITS, MAX_MECHANISMS, MAX_PARTS, RULES};

/// Parts may not be larger than this along any axis.
const MAX_SIZE_MM: f64 = 10_000.0;

/// A furniture as the editor holds it before saving: the same fields the furniture API stores.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct FurnitureDraft {
    pub name: String,
    pub category: FurnitureCategory,
    pub description: Option<String>,
    pub width_mm: f64,
    pub height_mm: f64,
    pub depth_mm: f64,
    pub mounting: Mounting,
    pub load_profile: LoadProfile,
    pub parts: Vec<Part>,
    pub mechanisms: Vec<Mechanism>,
    pub accessories: Vec<Accessory>,
    pub fastening: Fastening,
    pub joint_overrides: Vec<JointOverride>,
    /// Nothing here changes them, but the editor must get them back.
    pub decorations: Vec<SceneObject>,
}

impl Default for FurnitureDraft {
    fn default() -> Self {
        Self {
            name: "Novo móvel".to_owned(),
            category: FurnitureCategory::default(),
            description: None,
            width_mm: 0.0,
            height_mm: 0.0,
            depth_mm: 0.0,
            mounting: Mounting::default(),
            load_profile: LoadProfile::default(),
            parts: Vec::new(),
            mechanisms: Vec::new(),
            accessories: Vec::new(),
            fastening: Fastening::default(),
            joint_overrides: Vec::new(),
            decorations: Vec::new(),
        }
    }
}

impl FurnitureDraft {
    pub fn part(&self, uid: &str) -> Option<&Part> {
        self.parts.iter().find(|part| part.uid == uid)
    }

    /// The furniture's overall size is the bounding box of its parts.
    fn refresh_size(&mut self) {
        let Some(bounds) = self.parts.iter().map(Bounds::of).reduce(|a, b| a.union(&b)) else {
            return;
        };
        let size = bounds.size();
        [self.width_mm, self.height_mm, self.depth_mm] = size.map(|value| round(value.max(1.0)));
    }
}

/// A new part. Sizes and positions in mm.
#[derive(Clone, Debug, Deserialize, JsonSchema)]
pub struct NewPart {
    /// Nome, ex.: "Lateral esquerda", "Prateleira 1", "Porta 2".
    pub name: String,
    /// Função da peça; padrão structure. structure (laterais, base, tampo, divisórias, travessas, pernas), shelf
    /// (prateleira fixa), adjustable_shelf (prateleira sobre pinos), back (fundo), door (porta), drawer_front (frente de
    /// gaveta) ou drawer (caixa da gaveta: laterais, traseira e fundo).
    pub role: Option<PartRole>,
    /// Id do material (de list_materials).
    pub material_id: i64,
    /// Medida em X (largura).
    pub width_mm: f64,
    /// Medida em Y (altura).
    pub height_mm: f64,
    /// Medida em Z (profundidade).
    pub depth_mm: f64,
    /// Canto mínimo em X.
    pub x_mm: f64,
    /// Canto mínimo em Y (0 = no chão).
    pub y_mm: f64,
    /// Canto mínimo em Z (0 = encostado na parede/fundo).
    pub z_mm: f64,
    /// Giro da peça em torno do próprio centro, para ângulos que não são de 90° (ex.: mão-francesa a 45°).
    /// Vazio = alinhada aos eixos. Graus em torno dos eixos do móvel, no sentido anti-horário para quem olha da ponta do
    /// eixo: primeiro X, depois Y, depois Z.
    pub rotation: Option<PartRotation>,
    /// Bordas com fita, vistas de frente (left, right, top, bottom, back, front). As medidas são as finais, já com a fita.
    pub banded_edges: Option<Vec<HingeEdge>>,
    /// Pontas cortadas em ângulo (ex.: quadro em meia-esquadria). Vazio = cortes retos. `end` é o lado cortado;
    /// `long_side`, o lado vizinho que fica com o comprimento inteiro: o lado de fora do canto; `angle_deg`, os graus a
    /// partir do corte reto: 45 para duas peças iguais num canto.
    pub cuts: Option<Vec<PartCut>>,
}

/// Changes to one part; missing fields stay as they are.
#[derive(Clone, Debug, Deserialize, JsonSchema)]
pub struct PartChange {
    /// Uid da peça.
    pub uid: String,
    pub name: Option<String>,
    /// Função da peça, como em add_parts.
    pub role: Option<PartRole>,
    pub material_id: Option<i64>,
    pub width_mm: Option<f64>,
    pub height_mm: Option<f64>,
    pub depth_mm: Option<f64>,
    pub x_mm: Option<f64>,
    pub y_mm: Option<f64>,
    pub z_mm: Option<f64>,
    /// Troca o giro inteiro, como em add_parts; os ângulos que faltarem viram 0.
    pub rotation: Option<PartRotation>,
    /// Troca as bordas com fita; lista vazia tira a fita.
    pub banded_edges: Option<Vec<HingeEdge>>,
    /// Troca os cortes em ângulo, como em add_parts; lista vazia volta aos cortes retos.
    pub cuts: Option<Vec<PartCut>>,
}

/// A module of the catalog to add, as the assistant describes it. Missing sizes are the module's own.
#[derive(Clone, Debug, Default)]
pub struct ModuleSpec {
    pub module_id: i64,
    pub position: [f64; 3],
    pub size: [Option<f64>; 3],
    pub params: BTreeMap<String, f64>,
    pub material_id: Option<i64>,
}

/// A new mechanism, as the assistant describes it.
#[derive(Clone, Debug)]
pub struct MechanismSpec {
    pub kind: MechanismKind,
    pub part_uids: Vec<String>,
    pub anchor_uid: Option<String>,
    pub edge: Option<HingeEdge>,
    pub limit: Option<f64>,
    pub count: Option<i64>,
    pub clearance_mm: Option<f64>,
}

/// Changes to the furniture itself; `None` keeps the current value.
#[derive(Clone, Debug, Default)]
pub struct InfoPatch {
    pub name: Option<String>,
    pub category: Option<FurnitureCategory>,
    pub description: Option<String>,
    pub mounting: Option<Mounting>,
    pub load_profile: Option<LoadProfile>,
}

/// Why the assistant's change was refused, in words it can act on.
#[derive(Clone, Debug, PartialEq, Eq, thiserror::Error)]
#[error("{0}")]
pub struct DraftError(pub String);

impl DraftError {
    pub fn new(message: impl Into<String>) -> Self {
        Self(message.into())
    }
}

/// The draft the assistant changes during one turn, with what the user has to build with.
///
/// `revision` grows with every change, so the turn knows when to send the editor a new draft.
#[derive(Debug)]
pub struct Workbench {
    draft: FurnitureDraft,
    supplies: Supplies,
    modules: Vec<Entry<FurnitureModule>>,
    revision: u64,
    next_uid: u64,
}

impl Workbench {
    pub fn new(draft: FurnitureDraft, supplies: Supplies, modules: Vec<Entry<FurnitureModule>>) -> Self {
        Self {
            draft,
            supplies,
            modules,
            revision: 0,
            next_uid: 1,
        }
    }

    pub fn draft(&self) -> &FurnitureDraft {
        &self.draft
    }

    pub fn materials(&self) -> &[Material] {
        &self.supplies.materials
    }

    pub fn modules(&self) -> &[Entry<FurnitureModule>] {
        &self.modules
    }

    pub fn gaps(&self) -> Gaps {
        self.supplies.gaps
    }

    pub fn material(&self, id: i64) -> Option<&Material> {
        self.materials().iter().find(|material| material.id == id)
    }

    pub fn revision(&self) -> u64 {
        self.revision
    }

    pub fn update_info(&mut self, patch: InfoPatch) -> Result<(), DraftError> {
        if let Some(name) = patch.name {
            self.draft.name = required_text(&name, "nome", 120)?;
        }
        if let Some(category) = patch.category {
            self.draft.category = category;
        }
        if let Some(description) = patch.description {
            let description = description.trim();
            if description.chars().count() > 2000 {
                return Err(DraftError::new("A descrição pode ter no máximo 2000 caracteres."));
            }
            self.draft.description = (!description.is_empty()).then(|| description.to_owned());
        }
        if let Some(mounting) = patch.mounting {
            self.draft.mounting = mounting;
        }
        if let Some(load_profile) = patch.load_profile {
            self.draft.load_profile = load_profile;
        }
        self.changed();
        Ok(())
    }

    /// Adds the parts, all or none, and returns their new uids.
    pub fn add_parts(&mut self, specs: Vec<NewPart>) -> Result<Vec<String>, DraftError> {
        if specs.is_empty() {
            return Err(DraftError::new("Informe ao menos uma peça."));
        }
        if self.draft.parts.len() + specs.len() > MAX_PARTS {
            return Err(DraftError::new(format!(
                "Um móvel pode ter no máximo {MAX_PARTS} peças."
            )));
        }

        let mut parts = Vec::with_capacity(specs.len());
        for (index, spec) in specs.into_iter().enumerate() {
            let label = format!("Peça {} (\"{}\")", index + 1, spec.name);
            let part = self
                .build_part(spec)
                .map_err(|error| DraftError::new(format!("{label}: {error}")))?;
            parts.push(part);
        }

        let uids = parts.iter().map(|part| part.uid.clone()).collect();
        self.draft.parts.extend(parts);
        self.changed();
        Ok(uids)
    }

    /// Builds a module at a spot of the furniture and returns the uids of its parts.
    pub fn add_module(&mut self, spec: ModuleSpec) -> Result<Vec<String>, DraftError> {
        let position = checked(spec.position, check_position)?;
        if let Some(material_id) = spec.material_id {
            self.check_material(material_id)?;
        }
        let module = self
            .modules
            .iter()
            .map(|entry| &entry.record)
            .find(|module| module.id == spec.module_id)
            .ok_or_else(|| {
                DraftError::new(format!(
                    "O módulo {} não existe. Veja os ids com list_modules.",
                    spec.module_id
                ))
            })?;

        let usual = module.size();
        let mut size = usual;
        for (axis, asked) in spec.size.into_iter().enumerate() {
            size[axis] = check_size(asked.unwrap_or(usual[axis]))?;
        }
        let order = Order {
            params: spec.params,
            ..Order::sized(size)
        };
        let choice = KitChoice {
            main: spec.material_id,
            ..KitChoice::default()
        };
        let assembly = module
            .assemble(&self.supplies, &order, choice)
            .map_err(|error| DraftError::new(error.to_string()))?;

        let label = PartModule {
            uid: str::random(10),
            name: module.name.clone(),
        };
        let accessories = module.accessories.to_vec();
        self.take_in(assembly.placed(position, &label), accessories)
    }

    fn take_in(&mut self, assembly: Assembly, accessories: Vec<Accessory>) -> Result<Vec<String>, DraftError> {
        if self.draft.parts.len() + assembly.parts.len() > MAX_PARTS
            || self.draft.mechanisms.len() + assembly.mechanisms.len() > MAX_MECHANISMS
        {
            return Err(DraftError::new(format!(
                "Um móvel pode ter no máximo {MAX_PARTS} peças e {MAX_MECHANISMS} mecanismos."
            )));
        }

        let uids = assembly.parts.iter().map(|part| part.uid.clone()).collect();
        self.draft.parts.extend(assembly.parts);
        self.draft.mechanisms.extend(assembly.mechanisms);
        self.draft.joint_overrides.extend(assembly.joint_overrides);
        for accessory in accessories {
            match self
                .draft
                .accessories
                .iter_mut()
                .find(|existing| existing.material_id == accessory.material_id)
            {
                Some(existing) => existing.quantity += accessory.quantity,
                None => self.draft.accessories.push(accessory),
            }
        }
        self.changed();

        Ok(uids)
    }

    /// Applies each change, all or none.
    pub fn update_parts(&mut self, changes: Vec<PartChange>) -> Result<(), DraftError> {
        if changes.is_empty() {
            return Err(DraftError::new("Informe ao menos uma alteração."));
        }

        let mut parts = self.draft.parts.clone();
        for change in changes {
            let uid = change.uid.clone();
            let part = parts.iter_mut().find(|part| part.uid == uid).ok_or_else(|| {
                DraftError::new(format!(
                    "A peça \"{uid}\" não existe. Use get_furniture para ver as peças."
                ))
            })?;
            self.apply_change(part, change)
                .map_err(|error| DraftError::new(format!("Peça \"{uid}\": {error}")))?;
        }

        self.draft.parts = parts;
        self.changed();
        Ok(())
    }

    /// Removes the parts, and the mechanisms and joint settings that named them. Returns how many went.
    pub fn remove_parts(&mut self, uids: &[String]) -> Result<usize, DraftError> {
        if let Some(missing) = uids.iter().find(|uid| self.draft.part(uid).is_none()) {
            return Err(DraftError::new(format!("A peça \"{missing}\" não existe.")));
        }
        let gone: HashSet<&str> = uids.iter().map(String::as_str).collect();
        self.retain_parts(|part| !gone.contains(part.uid.as_str()));
        Ok(gone.len())
    }

    /// Removes every part, to start the furniture over.
    pub fn clear_parts(&mut self) -> usize {
        let count = self.draft.parts.len();
        self.retain_parts(|_| false);
        count
    }

    pub fn add_mechanism(&mut self, spec: MechanismSpec) -> Result<String, DraftError> {
        if self.draft.mechanisms.len() >= MAX_MECHANISMS {
            return Err(DraftError::new(format!(
                "Um móvel pode ter no máximo {MAX_MECHANISMS} mecanismos."
            )));
        }
        if spec.part_uids.is_empty() {
            return Err(DraftError::new("Informe as peças que o mecanismo move."));
        }

        let moving: HashSet<&str> = self
            .draft
            .mechanisms
            .iter()
            .flat_map(|mechanism| mechanism.part_uids.iter().map(String::as_str))
            .collect();
        let mut seen = HashSet::new();
        for uid in &spec.part_uids {
            if self.draft.part(uid).is_none() {
                return Err(DraftError::new(format!("A peça \"{uid}\" não existe.")));
            }
            if moving.contains(uid.as_str()) {
                return Err(DraftError::new(format!(
                    "A peça \"{uid}\" já se move em outro mecanismo."
                )));
            }
            if !seen.insert(uid.as_str()) {
                return Err(DraftError::new(format!("A peça \"{uid}\" está repetida.")));
            }
        }
        if let Some(anchor) = &spec.anchor_uid {
            if self.draft.part(anchor).is_none() {
                return Err(DraftError::new(format!("A peça de apoio \"{anchor}\" não existe.")));
            }
            if spec.part_uids.contains(anchor) {
                return Err(DraftError::new(
                    "O mecanismo não pode ficar preso numa peça que ele mesmo move.",
                ));
            }
        }

        let limit = match (spec.kind, spec.limit) {
            (_, Some(limit)) if !(0.0..=3000.0).contains(&limit) => {
                return Err(DraftError::new("O limite deve ficar entre 0 e 3000."));
            }
            (_, Some(limit)) => limit,
            (MechanismKind::Hinge, None) => RULES.hinge_limit_deg,
            (MechanismKind::Slide, None) => self.slide_travel(&spec.part_uids),
        };
        if let Some(count) = spec.count
            && !(1..=12).contains(&count)
        {
            return Err(DraftError::new("A quantidade deve ficar entre 1 e 12."));
        }

        if let Some(clearance) = spec.clearance_mm
            && !(0.0..=RULES.max_slide_clearance_mm).contains(&clearance)
        {
            return Err(DraftError::new(format!(
                "A folga da corrediça deve ficar entre 0 e {} mm.",
                RULES.max_slide_clearance_mm
            )));
        }

        let uid = self.unique_uid("m");
        self.draft.mechanisms.push(Mechanism {
            uid: uid.clone(),
            kind: spec.kind,
            part_uids: spec.part_uids,
            anchor_uid: spec.anchor_uid,
            edge: spec.edge,
            limit,
            count: spec.count,
            clearance_mm: spec.clearance_mm.filter(|_| spec.kind == MechanismKind::Slide),
        });
        self.changed();
        Ok(uid)
    }

    pub fn remove_mechanisms(&mut self, uids: &[String]) -> Result<usize, DraftError> {
        if let Some(missing) = uids
            .iter()
            .find(|uid| !self.draft.mechanisms.iter().any(|m| &m.uid == *uid))
        {
            return Err(DraftError::new(format!("O mecanismo \"{missing}\" não existe.")));
        }
        let before = self.draft.mechanisms.len();
        self.draft.mechanisms.retain(|mechanism| !uids.contains(&mechanism.uid));
        self.changed();
        Ok(before - self.draft.mechanisms.len())
    }

    /// A slide is as long as the longest standard length that fits the drawer's depth.
    fn slide_travel(&self, uids: &[String]) -> f64 {
        let depth = uids
            .iter()
            .filter_map(|uid| self.draft.part(uid))
            .map(|part| part.depth_mm)
            .fold(0.0, f64::max);
        slide_for(&self.supplies.slide_lengths, depth).unwrap_or_else(|| depth.max(1.0).round())
    }

    fn build_part(&mut self, spec: NewPart) -> Result<Part, DraftError> {
        let name = required_text(&spec.name, "nome", 120)?;
        self.check_material(spec.material_id)?;
        let size = checked([spec.width_mm, spec.height_mm, spec.depth_mm], check_size)?;
        let position = checked([spec.x_mm, spec.y_mm, spec.z_mm], check_position)?;

        Ok(Part {
            uid: self.unique_uid("p"),
            name,
            role: spec.role.unwrap_or_default(),
            material_id: spec.material_id,
            width_mm: size[0],
            height_mm: size[1],
            depth_mm: size[2],
            x_mm: position[0],
            y_mm: position[1],
            z_mm: position[2],
            rotation: check_rotation(spec.rotation.unwrap_or_default())?,
            banded_edges: check_edges(spec.banded_edges.unwrap_or_default())?,
            cuts: check_cuts(spec.cuts.unwrap_or_default())?,
            fasteners: Vec::new(),
            module: None,
        })
    }

    fn apply_change(&self, part: &mut Part, change: PartChange) -> Result<(), DraftError> {
        if let Some(name) = change.name {
            part.name = required_text(&name, "nome", 120)?;
        }
        if let Some(role) = change.role {
            part.role = role;
        }
        if let Some(material_id) = change.material_id {
            self.check_material(material_id)?;
            part.material_id = material_id;
        }
        if let Some(rotation) = change.rotation {
            part.rotation = check_rotation(rotation)?;
        }
        if let Some(edges) = change.banded_edges {
            part.banded_edges = check_edges(edges)?;
        }
        if let Some(cuts) = change.cuts {
            part.cuts = check_cuts(cuts)?;
        }
        let sizes = [&mut part.width_mm, &mut part.height_mm, &mut part.depth_mm];
        for (target, value) in sizes
            .into_iter()
            .zip([change.width_mm, change.height_mm, change.depth_mm])
        {
            if let Some(value) = value {
                *target = check_size(value)?;
            }
        }
        let positions = [&mut part.x_mm, &mut part.y_mm, &mut part.z_mm];
        for (target, value) in positions.into_iter().zip([change.x_mm, change.y_mm, change.z_mm]) {
            if let Some(value) = value {
                *target = check_position(value)?;
            }
        }
        Ok(())
    }

    fn check_material(&self, id: i64) -> Result<(), DraftError> {
        let Some(material) = self.material(id) else {
            return Err(DraftError::new(format!(
                "O material {id} não existe. Use list_materials para ver os materiais do usuário."
            )));
        };
        if matches!(material.kind, MaterialKind::Hardware | MaterialKind::Finish) {
            return Err(DraftError::new(format!(
                "\"{}\" é ferragem/acabamento, não serve para peças. Escolha uma chapa, madeira, tubo ou perfil.",
                material.name
            )));
        }
        Ok(())
    }

    fn retain_parts(&mut self, keep: impl Fn(&Part) -> bool) {
        self.draft.parts.retain(|part| keep(part));
        let uids: HashSet<String> = self.draft.parts.iter().map(|part| part.uid.clone()).collect();

        for mechanism in &mut self.draft.mechanisms {
            mechanism.part_uids.retain(|uid| uids.contains(uid));
            if mechanism
                .anchor_uid
                .as_ref()
                .is_some_and(|anchor| !uids.contains(anchor))
            {
                mechanism.anchor_uid = None;
            }
        }
        self.draft
            .mechanisms
            .retain(|mechanism| !mechanism.part_uids.is_empty());
        self.draft
            .joint_overrides
            .retain(|joint| joint.key.split('|').all(|uid| uids.contains(uid)));
        self.changed();
    }

    /// A uid no part or mechanism of the draft uses yet, such as `ia-p7`.
    fn unique_uid(&mut self, kind: &str) -> String {
        loop {
            let uid = format!("ia-{kind}{}", self.next_uid);
            self.next_uid += 1;
            let taken = self.draft.parts.iter().any(|part| part.uid == uid)
                || self.draft.mechanisms.iter().any(|mechanism| mechanism.uid == uid);
            if !taken {
                return uid;
            }
        }
    }

    fn changed(&mut self) {
        self.draft.refresh_size();
        self.revision += 1;
    }
}

fn required_text(value: &str, field: &str, max: usize) -> Result<String, DraftError> {
    let value = value.trim();
    if value.is_empty() {
        return Err(DraftError::new(format!("O {field} não pode ficar vazio.")));
    }
    if value.chars().count() > max {
        return Err(DraftError::new(format!(
            "O {field} pode ter no máximo {max} caracteres."
        )));
    }
    Ok(value.to_owned())
}

/// Runs a check on a measure of each axis.
fn checked(values: [f64; 3], check: impl Fn(f64) -> Result<f64, DraftError>) -> Result<[f64; 3], DraftError> {
    let [x, y, z] = values;

    Ok([check(x)?, check(y)?, check(z)?])
}

fn check_size(value: f64) -> Result<f64, DraftError> {
    if !value.is_finite() || value < 1.0 || value > MAX_SIZE_MM {
        return Err(DraftError::new(format!(
            "medidas devem ficar entre 1 e {MAX_SIZE_MM} mm (recebi {value})."
        )));
    }
    Ok(round(value))
}

fn check_edges(mut edges: Vec<HingeEdge>) -> Result<Vec<HingeEdge>, DraftError> {
    let mut seen = Vec::new();
    edges.retain(|edge| {
        let new = !seen.contains(edge);
        seen.push(*edge);
        new
    });
    if edges.len() > 4 {
        return Err(DraftError::new("Uma chapa só tem 4 bordas para receber fita."));
    }
    Ok(edges)
}

fn check_cuts(cuts: Vec<PartCut>) -> Result<Vec<PartCut>, DraftError> {
    if let Some((_, problem)) = PartCut::conflict(&cuts) {
        return Err(DraftError::new(problem));
    }
    if cuts
        .iter()
        .any(|cut| !(LIMITS.cut_min_deg..=LIMITS.cut_max_deg).contains(&cut.angle_deg))
    {
        return Err(DraftError::new(format!(
            "O ângulo do corte deve ficar entre {} e {} graus.",
            LIMITS.cut_min_deg, LIMITS.cut_max_deg
        )));
    }
    Ok(cuts)
}

fn check_rotation(rotation: PartRotation) -> Result<PartRotation, DraftError> {
    let angles = [rotation.x_deg, rotation.y_deg, rotation.z_deg];
    if angles.iter().any(|angle| !(-180.0..=180.0).contains(angle)) {
        return Err(DraftError::new(
            "Os ângulos de rotation devem ficar entre -180 e 180 graus.",
        ));
    }
    Ok(rotation)
}

fn check_position(value: f64) -> Result<f64, DraftError> {
    if !value.is_finite() || value.abs() > MAX_SIZE_MM {
        return Err(DraftError::new(format!(
            "posições devem ficar entre -{MAX_SIZE_MM} e {MAX_SIZE_MM} mm."
        )));
    }
    Ok(round(value))
}
