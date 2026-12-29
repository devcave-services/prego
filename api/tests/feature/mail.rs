use crate::support;
use app::mail::{ContactMessage, InvitationReceived, PasswordResetLink};
use app::models::{ApiToken, Invitation, User};
use laravel::mail;
use laravel::model::create;
use laravel::testing::prelude::*;

const OLD: &str = "segredo123";
const NEW: &str = "outrasenha456";

#[laravel::test]
async fn an_invitation_reaches_the_address(app: Application) -> laravel::Result<()> {
    let mail = mail::fake();
    let owner = support::member().await?;
    let invite = |email: &str| {
        app.post("/api/tenant/invitations")
            .acting_as(&owner.user)
            .json(json!({ "email": email }))
    };

    invite("nova@example.com").await.assert_created();
    mail.assert_queued_where::<InvitationReceived>(|sent| {
        sent.has_to("nova@example.com")
            && sent.subject() == format!("{} convidou você para Marcenaria", owner.user.name)
            && sent.mailable().url.ends_with("/cadastro?email=nova%40example.com")
    });

    let guest = support::member().await?;
    invite(&guest.user.email).await.assert_created();
    mail.assert_queued_where::<InvitationReceived>(|sent| {
        sent.has_to(&guest.user.email) && sent.mailable().url.contains("/login?email=")
    });

    Ok(())
}

#[laravel::test]
async fn a_refused_invitation_sends_nothing(app: Application) -> laravel::Result<()> {
    let mail = mail::fake();
    let owner = support::member().await?;

    app.post("/api/tenant/invitations")
        .acting_as(&owner.user)
        .json(json!({ "email": owner.user.email }))
        .await
        .assert_invalid(&["email"]);

    mail.assert_nothing_sent();
    assert_eq!(Invitation::query().count().await?, 0);

    Ok(())
}

#[laravel::test]
async fn names_cannot_break_the_subject_or_the_page(app: Application) -> laravel::Result<()> {
    let mail = mail::fake();
    let owner = support::member().await?;
    app.put("/api/tenant")
        .acting_as(&owner.user)
        .json(json!({ "name": "Oficina <b>\nBcc: x@example.com" }))
        .await
        .assert_ok();

    app.post("/api/tenant/invitations")
        .acting_as(&owner.user)
        .json(json!({ "email": "nova@example.com" }))
        .await
        .assert_created();

    mail.assert_queued_where::<InvitationReceived>(|sent| {
        !sent.subject().contains('\n') && sent.html().is_some_and(|html| !html.contains("<b>"))
    });

    Ok(())
}

#[laravel::test]
async fn a_forgotten_password_is_changed_through_the_link(app: Application) -> laravel::Result<()> {
    let mail = mail::fake();
    let user = create!(User::factory() { email: "ana@example.com", password: OLD }).await?;
    let member = app::models::Tenant::open("Marcenaria", &user).await?;
    let login = ApiToken::log_in(&user, "Navegador").await?;
    let connection = ApiToken::connect(&member, "Claude Code").await?;

    app.post("/api/auth/password-resets")
        .json(json!({ "email": "ANA@example.com" }))
        .await
        .assert_no_content();

    let link = mail.queued::<PasswordResetLink>()[0].mailable().url.clone();
    assert!(
        link.contains("/nova-senha?token=") && link.ends_with("&email=ana%40example.com"),
        "{link}"
    );
    let token = link
        .split("token=")
        .nth(1)
        .unwrap()
        .split('&')
        .next()
        .unwrap()
        .to_owned();
    let change = |token: String| {
        app.put("/api/auth/password-resets").json(json!({
            "token": token,
            "email": "ana@example.com",
            "password": NEW,
            "password_confirmation": NEW,
        }))
    };

    change("errado".to_owned())
        .await
        .assert_invalid_messages(&[("email", "Este link expirou ou já foi usado. Peça outro.")]);
    change(token.clone()).await.assert_no_content();
    change(token).await.assert_invalid(&["email"]);

    app.get("/api/auth/me").token(&login).await.assert_unauthorized();
    app.get("/api/materials").token(&connection).await.assert_ok();
    let log_in = |password: &str| {
        app.post("/api/auth/login")
            .json(json!({ "email": "ana@example.com", "password": password }))
    };
    log_in(OLD).await.assert_unprocessable();
    log_in(NEW).await.assert_ok();

    Ok(())
}

#[laravel::test]
async fn asking_for_a_link_does_not_tell_who_has_an_account(app: Application) {
    let mail = mail::fake();

    app.post("/api/auth/password-resets")
        .json(json!({ "email": "ninguem@example.com" }))
        .await
        .assert_no_content();

    mail.assert_nothing_sent();
}

#[laravel::test]
async fn the_front_knows_when_mail_only_reaches_the_log(app: Application) {
    app.get("/api/mail")
        .await
        .assert_ok()
        .assert_json(json!({ "configured": false }));
}

fn app_that_takes_messages() -> Application {
    app::testing::configure()
        .with_envs([
            ("CONTACT_ADDRESS", "ola@example.com"),
            ("MAIL_MAILER", "resend"),
            ("RESEND_API_KEY", "re_test"),
        ])
        .create()
}

fn written(message: &str, website: &str) -> serde_json::Value {
    json!({
        "name": "Rita\nBcc: x@example.com",
        "email": "rita@example.com",
        "topic": "Planos",
        "language": "pt-PT",
        "message": message,
        "website": website,
    })
}

#[laravel::test(app = app_that_takes_messages)]
async fn a_visitor_writes_through_the_site(app: Application) {
    let mail = mail::fake();
    let send = |body| app.post("/api/contact-messages").json(body);

    send(json!({ "email": "rita" }))
        .await
        .assert_invalid(&["name", "email", "topic", "message"]);
    send(written("Olá", "http://spam.example")).await.assert_no_content();
    mail.assert_nothing_sent();

    send(written("Olá!\n\nQuero <b>saber</b> mais.", ""))
        .await
        .assert_no_content();
    mail.assert_queued_where::<ContactMessage>(|sent| {
        sent.has_to("ola@example.com")
            && !sent.subject().contains('\n')
            && sent.mailable().email == "rita@example.com"
            && sent
                .html()
                .is_some_and(|html| html.contains("mais.") && !html.contains("<b>"))
    });
}

#[laravel::test]
async fn a_message_nobody_would_get_is_refused(app: Application) {
    app.post("/api/contact-messages")
        .json(written("Olá", ""))
        .await
        .assert_status(503);
}
