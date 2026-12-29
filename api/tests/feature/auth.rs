use crate::support;
use app::models::User;
use laravel::model::create;
use laravel::testing::prelude::*;

#[laravel::test]
async fn users_can_register_and_receive_a_token(app: Application) {
    let response = app
        .post("/api/auth/register")
        .json(json!({
            "name": "Ana Marceneira",
            "email": "Ana@Example.com",
            "password": "segredo123",
            "password_confirmation": "segredo123",
        }))
        .await;

    response
        .assert_created()
        .assert_json(json!({ "user": { "name": "Ana Marceneira", "email": "ana@example.com" } }))
        .assert_json_missing_path("user.password");

    let token: String = serde_json::from_value(response.json()["token"].clone()).unwrap();

    app.get("/api/auth/me")
        .token(&token)
        .await
        .assert_ok()
        .assert_json(json!({ "user": { "email": "ana@example.com" } }));
}

#[laravel::test]
async fn registration_requires_a_unique_email_and_a_confirmed_password(app: Application) -> laravel::Result<()> {
    support::member().await?;
    let taken = User::query().first().await?.unwrap().email;

    app.post("/api/auth/register")
        .json(json!({ "name": "Ana", "email": taken, "password": "curta", "password_confirmation": "outra" }))
        .await
        .assert_unprocessable()
        .assert_invalid(&["email", "password"]);

    Ok(())
}

#[laravel::test]
async fn users_can_log_in_with_valid_credentials(app: Application) -> laravel::Result<()> {
    create!(User::factory() { email: "ana@example.com", password: "segredo123" }).await?;

    let response = app
        .post("/api/auth/login")
        .json(json!({ "email": "ANA@example.com", "password": "segredo123" }))
        .await;

    response
        .assert_ok()
        .assert_json(json!({ "user": { "email": "ana@example.com" } }));

    let token: String = serde_json::from_value(response.json()["token"].clone()).unwrap();

    app.get("/api/auth/me").token(&token).await.assert_ok();

    Ok(())
}

#[laravel::test]
async fn a_wrong_password_is_rejected(app: Application) -> laravel::Result<()> {
    create!(User::factory() { email: "ana@example.com", password: "segredo123" }).await?;

    app.post("/api/auth/login")
        .json(json!({ "email": "ana@example.com", "password": "errada" }))
        .await
        .assert_unprocessable()
        .assert_invalid_messages(&[("email", "E-mail ou senha incorretos.")]);

    Ok(())
}

#[laravel::test]
async fn logging_out_revokes_the_token(app: Application) -> laravel::Result<()> {
    create!(User::factory() { email: "ana@example.com", password: "segredo123" }).await?;

    let login = app
        .post("/api/auth/login")
        .json(json!({ "email": "ana@example.com", "password": "segredo123" }))
        .await;
    let token: String = serde_json::from_value(login.json()["token"].clone()).unwrap();

    app.post("/api/auth/logout").token(&token).await.assert_no_content();

    app.get("/api/auth/me").token(&token).await.assert_unauthorized();

    Ok(())
}

#[laravel::test]
async fn guests_cannot_reach_the_workshop(app: Application) {
    app.get("/api/materials")
        .header("accept", "application/json")
        .await
        .assert_unauthorized();
    app.get("/api/auth/me")
        .token("not-a-real-token")
        .await
        .assert_unauthorized();
}

#[laravel::test]
async fn auth_errors_are_in_portuguese(app: Application) -> laravel::Result<()> {
    support::member().await?;
    let taken = User::query().first().await?.unwrap().email;

    app.post("/api/auth/register")
        .json(json!({ "name": "", "email": taken, "password": "curta", "password_confirmation": "curta" }))
        .await
        .assert_invalid_messages(&[
            ("name", "Informe seu nome."),
            ("email", "Este e-mail já está cadastrado."),
            ("password", "A senha precisa ter pelo menos 8 caracteres."),
        ]);

    app.post("/api/auth/login")
        .json(json!({ "email": "nao-e-email" }))
        .await
        .assert_invalid_messages(&[
            ("email", "Informe um e-mail válido."),
            ("password", "Informe sua senha."),
        ]);

    Ok(())
}
