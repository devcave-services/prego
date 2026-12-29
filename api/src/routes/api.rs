use laravel::auth::Authenticate;
use laravel::http::middleware::{CacheHeaders, LimitUploads, Throttle};
use laravel::prelude::*;
use laravel::routing::resource;
use serde_json::json;

use crate::http::guards::ApiTokens;
use crate::http::handlers::{
    api_tokens, assistant, builds, contact_messages, current_user, furniture, furniture_assistant, furniture_modules,
    houses, invitations, mail, material_imports, materials, memberships, model_library, module_summaries,
    part_templates, password_resets, received_invitations, registrations, room_types, sample_data, scene_models,
    sessions, settings, standards, tenant, tenants, textures,
};
use crate::http::middleware::{admins_only, identify_member};

pub fn routes(route: &mut Router) {
    route.get("/version", async || Json(json!({ "laravel": laravel::VERSION })));

    route.get("/mail", mail::show);
    route
        .post("/contact-messages", contact_messages::store)
        .middleware(Throttle::per_hour(10).bucket("contact"));

    route
        .prefix("/auth")
        .middleware(Throttle::per_minute(10).bucket("auth"))
        .group(|route| {
            route.post("/register", registrations::store);
            route.post("/login", sessions::store);
            route.post("/password-resets", password_resets::store);
            route.put("/password-resets", password_resets::update);
        });

    route
        .get("/textures/{image}", textures::show)
        .middleware(CacheHeaders::new().public().max_age(365.days()).immutable());

    route
        .get("/model-files/{file}", scene_models::file)
        .middleware(CacheHeaders::new().public().max_age(365.days()).immutable());

    route.middleware(Authenticate::via::<ApiTokens>()).group(|route| {
        route.get("/auth/me", current_user::show);
        route.post("/auth/logout", sessions::destroy);
        route.put("/received-invitations/{invitation}", received_invitations::update);
        route.delete("/received-invitations/{invitation}", received_invitations::destroy);
        resource!(tenants::{store});
    });

    route
        .middleware(Authenticate::via::<ApiTokens>())
        .middleware(identify_member)
        .group(|route| {
            resource!(tenant::{show, update, destroy}).single();
            route.prefix("/tenant").group(|route| {
                resource!(memberships::{index, update, destroy});
                resource!(invitations::{index, destroy});
                // Each one sends an e-mail to an address of their choice...
                route
                    .post("/invitations", invitations::store)
                    .middleware(Throttle::per_hour(30).bucket("invitations"));
            });

            resource!(api_tokens::{index, store, destroy});
            route.get("/assistant", assistant::show);
            resource!(materials);
            route
                .post("/textures", textures::store)
                .middleware(Throttle::per_minute(30).bucket("textures"));
            route
                .post("/material-imports", material_imports::store)
                .middleware(LimitUploads::megabytes(material_imports::MAX_UPLOAD_MB))
                .middleware(Throttle::per_minute(10).bucket("material-imports"));
            resource!(furniture);
            route.prefix("/furniture/{furniture}/assistant").group(|route| {
                route.get("/", furniture_assistant::show);
                route.delete("/", furniture_assistant::destroy);
                route
                    .post("/", furniture_assistant::store)
                    .middleware(Throttle::per_minute(20).bucket("assistant"));
            });
            resource!(furniture_modules);
            resource!(module_summaries::{index});
            resource!(part_templates);
            resource!(room_types::{index, store, update, destroy});
            resource!(builds::{store});
            route.get("/standards", standards::show);
            route.prefix("/shared").middleware(admins_only).group(shared_catalog);
            resource!(scene_models::{index, update, destroy});
            route
                .post("/scene-models", scene_models::store)
                .middleware(LimitUploads::megabytes(scene_models::MAX_UPLOAD_MB))
                .middleware(Throttle::per_minute(30).bucket("scene-models"));
            route
                .middleware(Throttle::per_minute(60).bucket("model-library"))
                .group(|route| {
                    route.get("/model-library", model_library::index);
                    route.get("/model-library/{model}", model_library::show);
                });
            resource!(houses);
            resource!(settings).single();
            resource!(sample_data::{store});
        });
}

/// What every tenant sees until it makes a version of its own.
fn shared_catalog(route: &mut Router) {
    use crate::http::handlers::shared::{
        furniture_modules, hardware_specs, material_families, part_templates, room_types,
    };

    resource!(furniture_modules::{index, store, update, destroy});
    resource!(part_templates::{index, store, update, destroy});
    resource!(room_types::{index, store, update, destroy});
    resource!(hardware_specs::{index, store, update, destroy});
    route.put("/material-families/{material_family_spec}", material_families::update);
}
