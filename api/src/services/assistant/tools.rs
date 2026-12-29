//! The tools the model designs with. They change the turn's [`Workbench`] and answer with what changed.

use std::collections::BTreeMap;
use std::sync::{Arc, Mutex, MutexGuard};

use schemars::JsonSchema;
use serde::Deserialize;
use serde_json::{Value, json};
use strands::{ToolError, tools};

use super::draft::{DraftError, InfoPatch, MechanismSpec, ModuleSpec, PartPatch, PartSpec, Workbench};
use super::inspection::{self, Severity};
use crate::models::{
    FurnitureCategory, HingeEdge, LoadProfile, Material, MaterialKind, MechanismKind, ModuleSection, Mounting, PartCut,
    PartRole, PartRotation,
};
use crate::services::carpentry::ModuleSummary;

/// The tools of one turn, sharing its workbench.
pub struct DesignTools {
    workbench: Arc<Mutex<Workbench>>,
}

impl DesignTools {
    pub fn new(workbench: Arc<Mutex<Workbench>>) -> Self {
        Self { workbench }
    }

    fn bench(&self) -> Result<MutexGuard<'_, Workbench>, ToolError> {
        self.workbench
            .lock()
            .map_err(|_| ToolError::msg("o rascunho ficou indisponível"))
    }

    /// The findings that name any of `uids`, so the model sees right away what its change broke.
    fn findings_for(bench: &Workbench, uids: &[String]) -> Vec<Value> {
        inspection::inspect(bench.draft(), bench.materials(), bench.gaps())
            .into_iter()
            .filter(|finding| finding.severity != Severity::Info)
            .filter(|finding| finding.part_uids.iter().any(|uid| uids.contains(uid)))
            .map(|finding| json!(finding))
            .collect()
    }
}

#[tools]
impl DesignTools {
    /// Lista os materiais cadastrados pelo usuário: id, nome, tipo e medidas. Use só estes ids nas peças.
    /// Chapas (sheet) têm comprimento × largura × espessura; tubos e perfis (tube/profile) têm o comprimento da barra e a
    /// seção largura × altura, com a espessura da parede.
    #[tool]
    pub async fn list_materials(
        &self,
        /// Filtra por tipo: sheet, lumber, tube, profile, hardware, finish ou other.
        kind: Option<String>,
    ) -> Result<Value, ToolError> {
        let bench = self.bench()?;
        let materials: Vec<Value> = bench
            .materials()
            .iter()
            .filter(|material| kind.as_deref().is_none_or(|kind| kind_name(material.kind) == kind))
            .map(describe_material)
            .collect();

        Ok(json!({ "materials": materials }))
    }

    /// Lista os módulos prontos (armários inferiores e aéreos, torres, gaveteiros, bancadas): id, o que é, medidas usuais
    /// e o que dá para escolher (params). Monte com add_module em vez de desenhar peça por peça o que já existe aqui.
    #[tool]
    pub async fn list_modules(
        &self,
        /// Filtra pelo lugar: base (no chão), wall (aéreo), tall (torre) ou standalone (móvel inteiro).
        section: Option<SectionInput>,
    ) -> Result<Value, ToolError> {
        let bench = self.bench()?;
        let section = section.map(ModuleSection::from);
        let modules: Vec<ModuleSummary> = bench
            .modules()
            .iter()
            .filter(|entry| section.is_none_or(|section| entry.record.section == section))
            .cloned()
            .map(ModuleSummary::from)
            .collect();

        Ok(json!({ "modules": modules }))
    }

    /// Monta um módulo pronto nas medidas pedidas, com os materiais do usuário, já com fita, dobradiças e corrediças.
    /// Devolve os uids das peças criadas e os problemas delas. Módulos lado a lado se encostam: o próximo começa em
    /// x_mm + width_mm do anterior.
    #[tool]
    #[allow(clippy::too_many_arguments, reason = "each argument is a field the model fills in")]
    pub async fn add_module(
        &self,
        /// Id do módulo (de list_modules).
        module_id: i64,
        /// Canto esquerdo.
        x_mm: f64,
        /// Altura da base: 0 no chão; aéreos costumam ficar a 1500 num móvel com armários embaixo.
        y_mm: f64,
        /// Canto de trás: 0 encostado na parede.
        z_mm: f64,
        /// Largura; sem ela, a usual do módulo.
        width_mm: Option<f64>,
        /// Altura; sem ela, a usual.
        height_mm: Option<f64>,
        /// Profundidade; sem ela, a usual.
        depth_mm: Option<f64>,
        /// Valores dos params do módulo, ex.: {"shelves": 2}.
        params: Option<BTreeMap<String, f64>>,
        /// Chapa da caixa, portas e gavetas; sem ela, a usual do usuário.
        material_id: Option<i64>,
    ) -> Result<Value, DraftError> {
        let mut bench = self.bench().map_err(|error| DraftError(error.to_string()))?;
        let uids = bench.add_module(ModuleSpec {
            module_id,
            position: [x_mm, y_mm, z_mm],
            size: [width_mm, height_mm, depth_mm],
            params: params.unwrap_or_default(),
            material_id,
        })?;
        let problems = Self::findings_for(&bench, &uids);

        Ok(json!({ "created": uids, "problems": problems }))
    }

    /// Mostra o móvel atual: nome, medidas, fixação, peças (uid, nome, função, material, medidas e posição) e mecanismos.
    #[tool]
    pub async fn get_furniture(&self) -> Result<Value, ToolError> {
        let bench = self.bench()?;
        let draft = bench.draft();
        let parts: Vec<Value> = draft
            .parts
            .iter()
            .map(|part| {
                json!({
                    "uid": part.uid,
                    "name": part.name,
                    "role": part.role,
                    "material_id": part.material_id,
                    "material": bench.material(part.material_id).map(|material| material.name.as_str()),
                    "size_mm": [part.width_mm, part.height_mm, part.depth_mm],
                    "position_mm": [part.x_mm, part.y_mm, part.z_mm],
                    "rotation": part.rotation,
                    "banded_edges": part.banded_edges,
                    "cuts": part.cuts,
                    "manual_fasteners": part.fasteners.len(),
                })
            })
            .collect();

        Ok(json!({
            "name": draft.name,
            "category": draft.category,
            "description": draft.description,
            "size_mm": [draft.width_mm, draft.height_mm, draft.depth_mm],
            "mounting": draft.mounting,
            "load_profile": draft.load_profile,
            "parts": parts,
            "mechanisms": draft.mechanisms,
        }))
    }

    /// Altera os dados do móvel. Só os campos informados mudam; as medidas totais são calculadas pelas peças.
    #[tool]
    pub async fn update_furniture(
        &self,
        /// Nome do móvel, ex.: "Guarda-roupa 2 portas".
        name: Option<String>,
        /// O que o móvel é: wardrobe (guarda-roupa), shelf (estante), cabinet (armário), table (mesa), desk
        /// (escrivaninha), nightstand (criado-mudo), niche (nicho), bed (cama) ou other.
        category: Option<FurnitureCategory>,
        /// Descrição curta.
        description: Option<String>,
        /// Como o móvel fica preso: floor (no chão), wall (suspenso na parede) ou floor_wall (no chão e preso na parede,
        /// para móveis altos).
        mounting: Option<MountingInput>,
        /// Carga esperada nas prateleiras: light, medium ou heavy.
        load_profile: Option<LoadInput>,
    ) -> Result<Value, DraftError> {
        let mut bench = self.bench().map_err(|error| DraftError(error.to_string()))?;
        bench.update_info(InfoPatch {
            name,
            category,
            description,
            mounting: mounting.map(Into::into),
            load_profile: load_profile.map(Into::into),
        })?;

        Ok(json!({ "ok": true }))
    }

    /// Adiciona peças ao móvel (todas ou nenhuma) e devolve os uids criados, com os problemas que elas já têm.
    /// Cada peça é uma caixa alinhada aos eixos, posicionada pelo canto mínimo: X = largura (esquerda → direita),
    /// Y = altura (chão = 0), Z = profundidade (parede/fundo = 0, frente = +Z). Mande um bloco do móvel por
    /// chamada, com até 25 peças: a estrutura, depois as prateleiras, depois portas e gavetas.
    #[tool]
    pub async fn add_parts(
        &self,
        /// As peças novas.
        parts: Vec<NewPart>,
    ) -> Result<Value, DraftError> {
        let mut bench = self.bench().map_err(|error| DraftError(error.to_string()))?;
        let uids = bench.add_parts(parts.into_iter().map(Into::into).collect())?;
        let problems = Self::findings_for(&bench, &uids);

        Ok(json!({ "created": uids, "problems": problems }))
    }

    /// Altera peças existentes (todas ou nenhuma). Só os campos informados mudam.
    #[tool]
    pub async fn update_parts(
        &self,
        /// As alterações, uma por peça.
        changes: Vec<PartChange>,
    ) -> Result<Value, DraftError> {
        let mut bench = self.bench().map_err(|error| DraftError(error.to_string()))?;
        let uids: Vec<String> = changes.iter().map(|change| change.uid.clone()).collect();
        bench.update_parts(changes.into_iter().map(PartChange::into_patch).collect())?;
        let problems = Self::findings_for(&bench, &uids);

        Ok(json!({ "updated": uids, "problems": problems }))
    }

    /// Remove peças pelo uid, junto com os mecanismos e ajustes de junta delas. Com `all` = true remove todas, para
    /// recomeçar o móvel.
    #[tool]
    pub async fn remove_parts(
        &self,
        /// Uids das peças a remover.
        uids: Option<Vec<String>>,
        /// Remove todas as peças.
        all: Option<bool>,
    ) -> Result<Value, DraftError> {
        let mut bench = self.bench().map_err(|error| DraftError(error.to_string()))?;
        let removed = if all == Some(true) {
            bench.clear_parts()
        } else {
            bench.remove_parts(&uids.unwrap_or_default())?
        };

        Ok(json!({ "removed": removed }))
    }

    /// Faz peças se moverem: `hinge` (dobradiça) para portas e tampas basculantes, `slide` (corrediça) para gavetas.
    /// A dobradiça gira as peças em torno de uma aresta (`edge`) da primeira; a corrediça puxa as peças para a frente.
    /// Uma peça só pode estar em um mecanismo.
    #[tool]
    #[allow(clippy::too_many_arguments, reason = "each argument is a field the model fills in")]
    pub async fn add_mechanism(
        &self,
        /// hinge (dobradiça) ou slide (corrediça).
        kind: MechanismInput,
        /// Peças que se movem juntas: a porta, ou todas as peças de uma gaveta (frente, laterais, traseira, fundo).
        part_uids: Vec<String>,
        /// Peça fixa onde o mecanismo prende, ex.: a lateral do móvel.
        anchor_uid: Option<String>,
        /// Aresta das dobradiças, vista de frente: left, right, top, bottom, back ou front.
        edge: Option<EdgeInput>,
        /// Ângulo máximo em graus (dobradiça, padrão 110) ou curso em mm (corrediça, padrão pela profundidade).
        limit: Option<f64>,
        /// Quantidade de dobradiças, de 1 a 12; sem ela, o editor recomenda pela altura da porta.
        count: Option<i64>,
        /// Só corrediça: folga mínima horizontal em mm de cada lado da caixa da gaveta (telescópica 12,7, o padrão).
        clearance_mm: Option<f64>,
    ) -> Result<Value, DraftError> {
        let mut bench = self.bench().map_err(|error| DraftError(error.to_string()))?;
        let uid = bench.add_mechanism(MechanismSpec {
            kind: kind.into(),
            part_uids,
            anchor_uid,
            edge: edge.map(Into::into),
            limit,
            count,
            clearance_mm,
        })?;

        Ok(json!({ "created": uid }))
    }

    /// Remove mecanismos pelo uid.
    #[tool]
    pub async fn remove_mechanisms(
        &self,
        /// Uids dos mecanismos.
        uids: Vec<String>,
    ) -> Result<Value, DraftError> {
        let mut bench = self.bench().map_err(|error| DraftError(error.to_string()))?;
        let removed = bench.remove_mechanisms(&uids)?;

        Ok(json!({ "removed": removed }))
    }

    /// Confere o móvel inteiro: peças que não cabem no material ou fogem da espessura/seção dele, peças que se
    /// atravessam, peças soltas (sem contato com nada que chegue ao chão ou à parede), portas sem dobradiça ou sem folga e
    /// gavetas sem espaço para as corrediças.
    /// Corrija os erros e avisos antes de responder ao usuário.
    #[tool]
    pub async fn check_furniture(&self) -> Result<Value, ToolError> {
        let bench = self.bench()?;
        let findings = inspection::inspect(bench.draft(), bench.materials(), bench.gaps());
        let errors = findings
            .iter()
            .filter(|finding| finding.severity == Severity::Error)
            .count();
        let warnings = findings
            .iter()
            .filter(|finding| finding.severity == Severity::Warning)
            .count();

        Ok(json!({ "errors": errors, "warnings": warnings, "findings": findings }))
    }
}

/// A new part. Sizes and positions in mm.
#[derive(Debug, Deserialize, JsonSchema)]
pub struct NewPart {
    /// Nome, ex.: "Lateral esquerda", "Prateleira 1", "Porta 2".
    pub name: String,
    /// Função da peça; padrão structure.
    pub role: Option<RoleInput>,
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
    /// Vazio = alinhada aos eixos.
    pub rotation: Option<RotationInput>,
    /// Bordas com fita, vistas de frente (left, right, top, bottom, back, front). As medidas são as finais, já com a fita.
    pub banded_edges: Option<Vec<EdgeInput>>,
    /// Pontas cortadas em ângulo (ex.: quadro em meia-esquadria). Vazio = cortes retos.
    pub cuts: Option<Vec<CutInput>>,
}

impl From<NewPart> for PartSpec {
    fn from(part: NewPart) -> Self {
        Self {
            name: part.name,
            role: part.role.map_or(PartRole::Structure, Into::into),
            material_id: part.material_id,
            size: [part.width_mm, part.height_mm, part.depth_mm],
            position: [part.x_mm, part.y_mm, part.z_mm],
            rotation: part.rotation.map(Into::into).unwrap_or_default(),
            banded_edges: part.banded_edges.map(into_edges).unwrap_or_default(),
            cuts: part.cuts.map(into_cuts).unwrap_or_default(),
        }
    }
}

/// Changes to one part; missing fields stay as they are.
#[derive(Debug, Deserialize, JsonSchema)]
pub struct PartChange {
    /// Uid da peça.
    pub uid: String,
    pub name: Option<String>,
    pub role: Option<RoleInput>,
    pub material_id: Option<i64>,
    pub width_mm: Option<f64>,
    pub height_mm: Option<f64>,
    pub depth_mm: Option<f64>,
    pub x_mm: Option<f64>,
    pub y_mm: Option<f64>,
    pub z_mm: Option<f64>,
    /// Troca o giro inteiro; os ângulos que faltarem viram 0.
    pub rotation: Option<RotationInput>,
    /// Troca as bordas com fita; lista vazia tira a fita.
    pub banded_edges: Option<Vec<EdgeInput>>,
    /// Troca os cortes em ângulo; lista vazia volta aos cortes retos.
    pub cuts: Option<Vec<CutInput>>,
}

impl PartChange {
    fn into_patch(self) -> (String, PartPatch) {
        let patch = PartPatch {
            name: self.name,
            role: self.role.map(Into::into),
            material_id: self.material_id,
            size: [self.width_mm, self.height_mm, self.depth_mm],
            position: [self.x_mm, self.y_mm, self.z_mm],
            rotation: self.rotation.map(Into::into),
            banded_edges: self.banded_edges.map(into_edges),
            cuts: self.cuts.map(into_cuts),
        };
        (self.uid, patch)
    }
}

/// What a part does: structure (laterais, base, tampo, divisórias, travessas, pernas), shelf (prateleira fixa),
/// adjustable_shelf (prateleira sobre pinos), back (fundo), door (porta), drawer_front (frente de gaveta) or drawer
/// (caixa da gaveta: laterais, traseira e fundo).
#[derive(Clone, Copy, Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum RoleInput {
    Structure,
    Shelf,
    AdjustableShelf,
    Back,
    Door,
    DrawerFront,
    Drawer,
}

impl From<RoleInput> for PartRole {
    fn from(role: RoleInput) -> Self {
        match role {
            RoleInput::Structure => Self::Structure,
            RoleInput::Shelf => Self::Shelf,
            RoleInput::AdjustableShelf => Self::AdjustableShelf,
            RoleInput::Back => Self::Back,
            RoleInput::Door => Self::Door,
            RoleInput::DrawerFront => Self::DrawerFront,
            RoleInput::Drawer => Self::Drawer,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum SectionInput {
    Base,
    Wall,
    Tall,
    Standalone,
}

impl From<SectionInput> for ModuleSection {
    fn from(section: SectionInput) -> Self {
        match section {
            SectionInput::Base => Self::Base,
            SectionInput::Wall => Self::Wall,
            SectionInput::Tall => Self::Tall,
            SectionInput::Standalone => Self::Standalone,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum MountingInput {
    Floor,
    Wall,
    FloorWall,
}

impl From<MountingInput> for Mounting {
    fn from(mounting: MountingInput) -> Self {
        match mounting {
            MountingInput::Floor => Self::Floor,
            MountingInput::Wall => Self::Wall,
            MountingInput::FloorWall => Self::FloorWall,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum LoadInput {
    Light,
    Medium,
    Heavy,
}

impl From<LoadInput> for LoadProfile {
    fn from(load: LoadInput) -> Self {
        match load {
            LoadInput::Light => Self::Light,
            LoadInput::Medium => Self::Medium,
            LoadInput::Heavy => Self::Heavy,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum MechanismInput {
    Hinge,
    Slide,
}

impl From<MechanismInput> for MechanismKind {
    fn from(kind: MechanismInput) -> Self {
        match kind {
            MechanismInput::Hinge => Self::Hinge,
            MechanismInput::Slide => Self::Slide,
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum EdgeInput {
    Left,
    Right,
    Top,
    Bottom,
    Back,
    Front,
}

impl From<EdgeInput> for HingeEdge {
    fn from(edge: EdgeInput) -> Self {
        match edge {
            EdgeInput::Left => Self::Left,
            EdgeInput::Right => Self::Right,
            EdgeInput::Top => Self::Top,
            EdgeInput::Bottom => Self::Bottom,
            EdgeInput::Back => Self::Back,
            EdgeInput::Front => Self::Front,
        }
    }
}

/// Graus em torno dos eixos do móvel, no sentido anti-horário para quem olha da ponta do eixo: primeiro X, depois Y,
/// depois Z.
#[derive(Clone, Copy, Debug, Default, Deserialize, JsonSchema)]
#[serde(default)]
pub struct RotationInput {
    pub x_deg: f64,
    pub y_deg: f64,
    pub z_deg: f64,
}

impl From<RotationInput> for PartRotation {
    fn from(rotation: RotationInput) -> Self {
        Self {
            x_deg: rotation.x_deg,
            y_deg: rotation.y_deg,
            z_deg: rotation.z_deg,
        }
    }
}

/// Uma ponta ou borda serrada em ângulo.
#[derive(Clone, Copy, Debug, Deserialize, JsonSchema)]
pub struct CutInput {
    /// Lado cortado.
    pub end: EdgeInput,
    /// Lado vizinho que fica com o comprimento inteiro: o lado de fora do canto.
    pub long_side: EdgeInput,
    /// Graus a partir do corte reto; 45 para duas peças iguais num canto.
    pub angle_deg: f64,
}

fn into_cuts(cuts: Vec<CutInput>) -> Vec<PartCut> {
    cuts.into_iter()
        .map(|cut| PartCut {
            end: cut.end.into(),
            long_side: cut.long_side.into(),
            angle_deg: cut.angle_deg,
        })
        .collect()
}

fn into_edges(edges: Vec<EdgeInput>) -> Vec<HingeEdge> {
    edges.into_iter().map(Into::into).collect()
}

fn describe_material(material: &Material) -> Value {
    let mut value = json!({
        "id": material.id,
        "name": material.name,
        "kind": kind_name(material.kind),
        "family": material.family,
        "hardware_kind": material.hardware_kind,
        "unit_price": material.unit_price,
        "stock_quantity": material.stock_quantity,
    });
    let fields = match material.kind {
        MaterialKind::Tube | MaterialKind::Profile => json!({
            "bar_length_mm": material.length_mm,
            "section": material.section,
            "section_mm": [material.width_mm, material.section_height_mm.or(material.width_mm)],
            "wall_mm": material.thickness_mm,
        }),
        _ => json!({
            "length_mm": material.length_mm,
            "width_mm": material.width_mm,
            "thickness_mm": material.thickness_mm,
            "edge_band_mm": material.edge_band_mm,
        }),
    };
    if let (Some(value), Value::Object(fields)) = (value.as_object_mut(), fields) {
        value.extend(fields);
    }
    value
}

fn kind_name(kind: MaterialKind) -> &'static str {
    match kind {
        MaterialKind::Sheet => "sheet",
        MaterialKind::Lumber => "lumber",
        MaterialKind::Tube => "tube",
        MaterialKind::Profile => "profile",
        MaterialKind::Hardware => "hardware",
        MaterialKind::Finish => "finish",
        MaterialKind::Other => "other",
    }
}
