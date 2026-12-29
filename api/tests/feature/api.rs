use laravel::testing::prelude::*;

#[laravel::test]
async fn the_root_describes_the_api(app: Application) {
    app.get("/").await.assert_ok().assert_json(json!({ "api": "/api" }));
}
