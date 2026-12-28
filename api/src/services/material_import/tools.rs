use std::sync::{Mutex, PoisonError};

use serde_json::{Value, json};
use strands::{ToolError, tools};
use url::Url;

use super::candidate::MaterialCandidate;
use super::pages::{self, PageRequests};
use super::text;
use super::{MAX_PAGE_CHARS, is_html};

/// Pages the model may open beyond the one the user gave.
const MAX_EXTRA_PAGES: usize = 5;

/// The tools of one reading: they collect what the model proposes, and open pages of the site the user pointed at.
pub struct ImportTools {
    pages: PageRequests,
    site: Option<Url>,
    opened: Mutex<usize>,
    proposed: Mutex<Vec<MaterialCandidate>>,
}

impl ImportTools {
    pub fn new(pages: PageRequests, site: Option<Url>) -> Self {
        Self {
            pages,
            site,
            opened: Mutex::new(0),
            proposed: Mutex::new(Vec::new()),
        }
    }

    /// Takes what was proposed since the last call.
    pub fn take_proposed(&self) -> Vec<MaterialCandidate> {
        std::mem::take(&mut *self.proposed.lock().unwrap_or_else(PoisonError::into_inner))
    }
}

#[tools]
impl ImportTools {
    /// Registra os materiais encontrados para o usuário revisar. Mande todos, em uma ou mais chamadas de até 40.
    #[tool]
    pub async fn propose_materials(
        &self,
        /// Os materiais, um por produto e tamanho.
        materials: Vec<MaterialCandidate>,
    ) -> Result<Value, ToolError> {
        let found: Vec<MaterialCandidate> = materials
            .into_iter()
            .filter_map(MaterialCandidate::normalized)
            .collect();
        let count = found.len();
        self.proposed
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .extend(found);

        Ok(json!({ "registered": count }))
    }

    /// Abre outra página do mesmo site do link do usuário, quando faltam medidas ou preço de um produto. No máximo 5.
    #[tool]
    pub async fn read_page(
        &self,
        /// Endereço completo, tirado dos links da página.
        url: String,
    ) -> Result<Value, ToolError> {
        let target = pages::parse(&url).map_err(|error| ToolError::msg(error.to_string()))?;
        if !self.site.as_ref().is_some_and(|site| pages::same_host(site, &target)) {
            return Err(ToolError::msg(
                "só páginas do mesmo site do link do usuário podem ser abertas",
            ));
        }
        {
            let mut opened = self.opened.lock().unwrap_or_else(PoisonError::into_inner);
            if *opened >= MAX_EXTRA_PAGES {
                return Err(ToolError::msg("limite de páginas atingido; use o que já foi lido"));
            }
            *opened += 1;
        }

        let page = self
            .pages
            .read(target)
            .await
            .map_err(|error| ToolError::msg(error.to_string()))?;
        if !is_html(&page.content_type) {
            return Err(ToolError::msg("esse endereço não é uma página de texto"));
        }
        let content = text::page_text(&text::decode(&page.bytes), &page.url);

        Ok(json!({ "url": page.url.as_str(), "content": text::truncate(&content, MAX_PAGE_CHARS) }))
    }
}
