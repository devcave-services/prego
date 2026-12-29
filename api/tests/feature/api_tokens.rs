use crate::support;
use app::models::ApiToken;
use laravel::testing::prelude::*;

#[laravel::test]
async fn members_connect_list_and_revoke_programs(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let web = ApiToken::log_in(&member.user, "Navegador").await?;

    let created = app
        .post("/api/api-tokens")
        .token(&web)
        .json(json!({ "name": "Claude Code" }))
        .await;
    created.assert_created();
    let token: String = serde_json::from_value(created.json()["token"].clone()).unwrap();
    app.get("/api/materials").token(&token).await.assert_ok();

    let listed = app.get("/api/api-tokens").token(&web).await.json();
    assert_eq!(listed.as_array().map(Vec::len), Some(1), "{listed}");
    assert_eq!(listed[0]["name"], "Claude Code");
    assert!(listed[0].get("token").is_none());

    app.delete(format!("/api/api-tokens/{}", listed[0]["id"]))
        .token(&web)
        .await
        .assert_no_content();
    app.get("/api/materials").token(&token).await.assert_unauthorized();

    Ok(())
}

#[laravel::test]
async fn connections_of_others_are_out_of_reach(app: Application) -> laravel::Result<()> {
    let owner = support::member().await?;
    ApiToken::connect(&owner, "Claude Code").await?;
    let id = ApiToken::query().first().await?.unwrap().id;
    let stranger = support::member().await?;

    app.get("/api/api-tokens")
        .acting_as(&stranger.user)
        .await
        .assert_ok()
        .assert_json(json!([]));
    app.delete(format!("/api/api-tokens/{id}"))
        .acting_as(&stranger.user)
        .await
        .assert_not_found();

    Ok(())
}

#[laravel::test]
async fn a_connection_may_have_any_name(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;

    app.post("/api/api-tokens")
        .acting_as(&member.user)
        .json(json!({ "name": "" }))
        .await
        .assert_unprocessable()
        .assert_invalid(&["name"]);
    app.post("/api/api-tokens")
        .acting_as(&member.user)
        .json(json!({ "name": "web" }))
        .await
        .assert_created();

    // What it's called doesn't make it a login...
    app.get("/api/api-tokens")
        .acting_as(&member.user)
        .await
        .assert_json_count(1);

    Ok(())
}
