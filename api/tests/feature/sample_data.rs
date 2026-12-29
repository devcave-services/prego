use crate::support;
use laravel::testing::prelude::*;

#[laravel::test]
async fn sample_data_is_added_to_the_current_user(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    let other = support::member().await?;

    app.post("/api/sample-data")
        .acting_as(&member.user)
        .await
        .assert_created()
        .assert_exact_json(json!({ "materials": 12, "furniture": 5, "part_templates": 1, "houses": 1 }));

    for (uri, count) in [("/api/materials", 12), ("/api/furniture", 5), ("/api/houses", 1)] {
        app.get(uri)
            .acting_as(&member.user)
            .await
            .assert_ok()
            .assert_json_count(count);
        app.get(uri)
            .acting_as(&other.user)
            .await
            .assert_ok()
            .assert_json_count(0);
    }

    Ok(())
}

#[laravel::test]
async fn sample_data_adds_to_what_the_user_already_has(app: Application) -> laravel::Result<()> {
    let member = support::member().await?;
    support::mdf_sheet(&member).await?;

    app.post("/api/sample-data")
        .acting_as(&member.user)
        .await
        .assert_created();
    app.post("/api/sample-data")
        .acting_as(&member.user)
        .await
        .assert_created();

    app.get("/api/materials")
        .acting_as(&member.user)
        .await
        .assert_ok()
        .assert_json_count(25);
    app.get("/api/houses")
        .acting_as(&member.user)
        .await
        .assert_ok()
        .assert_json_count(2);

    Ok(())
}

#[laravel::test]
async fn sample_data_requires_authentication(app: Application) {
    app.post("/api/sample-data")
        .header("accept", "application/json")
        .await
        .assert_unauthorized();
}
