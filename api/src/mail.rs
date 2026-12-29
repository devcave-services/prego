//! The e-mails people get. Their views are in `resources/views/mail`.

use laravel::mail::Mailable;

use crate::config::services::Front;
use crate::models::{Invitation, Member, User};

/// Tells someone that a tenant asked them to join.
#[derive(Mailable)]
#[mail(subject = "{inviter} convidou você para {tenant}")]
pub struct InvitationReceived {
    pub inviter: String,
    pub tenant: String,
    pub email: String,
    pub is_owner: bool,
    /// Whether the address can already sign in, or has to open an account first.
    pub has_account: bool,
    pub url: String,
}

impl InvitationReceived {
    pub async fn new(invitation: &Invitation, from: &Member) -> laravel::Result<Self> {
        let has_account = User::first_where(User::email.eq(invitation.email.as_str()))
            .await?
            .is_some();
        let page = if has_account { "/login" } else { "/cadastro" };

        Ok(Self {
            inviter: one_line(&from.user.name),
            tenant: one_line(&from.tenant.name),
            email: invitation.email.clone(),
            is_owner: invitation.role == crate::models::MemberRole::Owner,
            has_account,
            url: Front::link(page, &[("email", &invitation.email)])?,
        })
    }
}

/// Lets someone who forgot their password choose another.
#[derive(Mailable)]
#[mail(subject = "Escolha uma senha nova")]
pub struct PasswordResetLink {
    pub name: String,
    pub url: String,
}

impl PasswordResetLink {
    pub fn new(user: &User, email: &str, token: &str) -> laravel::Result<Self> {
        Ok(Self {
            name: user.name.clone(),
            url: Front::link("/nova-senha", &[("token", token), ("email", email)])?,
        })
    }
}

/// What a visitor wrote on the site's contact page. Answering it answers them.
#[derive(Mailable)]
#[mail(subject = "Contato pelo site: {name}")]
pub struct ContactMessage {
    pub name: String,
    #[mail(reply_to)]
    pub email: String,
    pub topic: String,
    /// The language they read the site in, to answer in it.
    pub language: String,
    pub paragraphs: Vec<String>,
}

impl ContactMessage {
    pub fn new(name: &str, email: &str, topic: &str, language: &str, message: &str) -> Self {
        Self {
            name: one_line(name),
            email: email.to_owned(),
            topic: one_line(topic),
            language: one_line(language),
            paragraphs: message
                .lines()
                .map(str::trim)
                .filter(|line| !line.is_empty())
                .map(str::to_owned)
                .collect(),
        }
    }
}

/// Shows that sending works.
#[derive(Mailable)]
#[mail(subject = "O e-mail do Martellus está funcionando")]
pub struct TestMessage {
    pub mailer: String,
}

/// People choose these names, and a subject can't have line breaks.
fn one_line(name: &str) -> String {
    name.split_whitespace().collect::<Vec<_>>().join(" ")
}
