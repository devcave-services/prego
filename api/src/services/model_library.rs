//! The free 3D models of Poly Haven (CC0). Its API asks each program to name itself, which a browser can't do, so the
//! catalogue is read here; the files themselves are downloaded by the browser.

use std::cmp::Reverse;
use std::collections::BTreeMap;

use laravel::cache;
use laravel::config::Section;
use laravel::container::singleton;
use laravel::http::client::Client;
use laravel::prelude::*;
use schemars::JsonSchema;
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use thiserror::Error;

use crate::config::services::PolyHaven;

const FILES_HOST: &str = "https://dl.polyhaven.org/";
const IMAGES_HOST: &str = "https://cdn.polyhaven.com/";
/// Categories that make sense inside a house; the rest are cliffs, ships and industrial yards.
const INDOORS: [&str; 17] = [
    "furniture",
    "seating",
    "table",
    "shelves",
    "bed",
    "office",
    "decorative",
    "wall decoration",
    "lighting",
    "appliances",
    "electronics",
    "vases",
    "potted plants",
    "dishes",
    "books",
    "food",
    "instrument",
];

#[derive(Debug, Error)]
pub enum LibraryError {
    #[error("A Poly Haven não respondeu. Tente de novo em instantes.")]
    Unavailable,
    #[error("Este modelo não existe na Poly Haven.")]
    Missing,
}

/// A model of the catalogue.
#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
pub struct LibraryModel {
    pub id: String,
    pub name: String,
    pub categories: Vec<String>,
    pub tags: Vec<String>,
    pub authors: Vec<String>,
    pub thumbnail_url: Option<String>,
    pub width_mm: Option<f64>,
    pub height_mm: Option<f64>,
    pub depth_mm: Option<f64>,
    pub polygons: Option<u64>,
}

/// What to download for a model: a glTF file and the ones it names, by the path it uses for them.
#[derive(Clone, Debug, Serialize, Deserialize, JsonSchema)]
pub struct LibraryFiles {
    pub url: String,
    pub include: BTreeMap<String, String>,
    pub size_bytes: u64,
}

#[derive(Deserialize)]
struct Asset {
    name: String,
    #[serde(default)]
    categories: Vec<String>,
    #[serde(default)]
    tags: Vec<String>,
    #[serde(default)]
    authors: BTreeMap<String, serde_json::Value>,
    thumbnail_url: Option<String>,
    /// Width, depth and height: Blender's Z points up.
    dimensions: Option<[f64; 3]>,
    polycount: Option<u64>,
    #[serde(default)]
    download_count: u64,
}

#[derive(Deserialize)]
struct Files {
    gltf: BTreeMap<String, Formats>,
}

#[derive(Deserialize)]
struct Formats {
    gltf: Gltf,
}

#[derive(Deserialize)]
struct Gltf {
    url: String,
    size: u64,
    #[serde(default)]
    include: BTreeMap<String, Included>,
}

#[derive(Deserialize)]
struct Included {
    url: String,
    size: u64,
}

pub struct ModelLibrary {
    http: Client,
    base_url: String,
}

#[singleton]
async fn model_library(config: Section<PolyHaven>) -> laravel::Result<ModelLibrary> {
    Ok(ModelLibrary {
        http: Client::new().timeout(20.seconds()).user_agent(&config.user_agent),
        base_url: config.base_url.trim_end_matches('/').to_owned(),
    })
}

impl ModelLibrary {
    /// What fits inside a house, most downloaded first. The catalogue changes a few times a month, so it's kept a day.
    pub async fn catalogue(&self) -> laravel::Result<Vec<LibraryModel>> {
        cache::remember("model-library:catalogue", 1.days(), async || {
            let assets: BTreeMap<String, Asset> = self.read("assets?type=models").await?;
            let mut models: Vec<(u64, LibraryModel)> = assets
                .into_iter()
                .filter(|(_, asset)| {
                    asset
                        .categories
                        .iter()
                        .any(|category| INDOORS.contains(&category.as_str()))
                })
                .map(|(id, asset)| (asset.download_count, asset.into_model(id)))
                .collect();
            models.sort_by_key(|(downloads, _)| Reverse(*downloads));

            Ok(models.into_iter().map(|(_, model)| model).collect())
        })
        .await
    }

    /// The smallest version of a model (1k textures): plenty for a room, and quick to open.
    pub async fn files(&self, id: &str) -> laravel::Result<LibraryFiles> {
        cache::remember(&format!("model-library:files:{id}"), 1.days(), async || {
            let mut files: Files = self.read(&format!("files/{id}")).await?;
            let gltf = files
                .gltf
                .remove("1k")
                .ok_or(LibraryError::Missing)
                .map_err(respond)?
                .gltf;
            let trusted = |url: &str| url.starts_with(FILES_HOST);
            if !trusted(&gltf.url) || !gltf.include.values().all(|file| trusted(&file.url)) {
                return Err(respond(LibraryError::Unavailable));
            }

            Ok(LibraryFiles {
                url: gltf.url,
                size_bytes: gltf.size + gltf.include.values().map(|file| file.size).sum::<u64>(),
                include: gltf.include.into_iter().map(|(path, file)| (path, file.url)).collect(),
            })
        })
        .await
    }

    async fn read<T: DeserializeOwned>(&self, path: &str) -> laravel::Result<T> {
        let unavailable = |error: laravel::http::client::Error| {
            tracing::warn!(%error, path, "Poly Haven could not be read");
            respond(LibraryError::Unavailable)
        };
        let response = self
            .http
            .get(format!("{}/{path}", self.base_url))
            .send()
            .await
            .map_err(unavailable)?;

        match response.status().as_u16() {
            200..300 => response.json().map_err(unavailable),
            400 | 404 => Err(respond(LibraryError::Missing)),
            _ => Err(respond(LibraryError::Unavailable)),
        }
    }
}

impl Asset {
    fn into_model(self, id: String) -> LibraryModel {
        let [width, depth, height] = self.dimensions.map_or([None; 3], |sizes| sizes.map(Some));

        LibraryModel {
            id,
            name: self.name,
            categories: self
                .categories
                .into_iter()
                .filter(|name| !name.starts_with("collection:"))
                .collect(),
            tags: self.tags,
            authors: self.authors.into_keys().collect(),
            thumbnail_url: self.thumbnail_url.filter(|url| url.starts_with(IMAGES_HOST)),
            width_mm: width,
            height_mm: height,
            depth_mm: depth,
            polygons: self.polycount,
        }
    }
}

fn respond(error: LibraryError) -> laravel::Error {
    let status = match error {
        LibraryError::Unavailable => 502,
        LibraryError::Missing => 404,
    };

    laravel::abort_with(status, error.to_string())
}
