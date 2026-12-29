//! The contact form of the presentation site, which has no server of its own.

use laravel::http::NoContent;
use laravel::mail;
use laravel::prelude::*;

use crate::config::services::Contact;
use crate::mail::ContactMessage;

/// The site has its own words for each error, in each language: it only reads which fields failed.
#[laravel::input]
#[validate(anyone)]
pub struct ContactInput {
    #[validate(required, max_length(120))]
    name: String,
    #[transform(lowercase)]
    #[validate(required, email, max_length(255))]
    email: String,
    #[validate(required, max_length(120))]
    topic: String,
    #[validate(required, max_length(10))]
    language: String,
    #[validate(required, max_length(5000))]
    message: String,
    /// A field people don't see. Whoever fills it in is a program.
    website: Option<String>,
}

pub async fn store(Valid(input): Valid<ContactInput>) -> laravel::Result<NoContent> {
    if input.website.is_some_and(|website| !website.is_empty()) {
        return Ok(NoContent);
    }

    let config = laravel::config();
    let address = config.section::<Contact>().address.clone().filter(|a| !a.is_empty());
    let Some(address) = address.filter(|_| config.mail.default != "log") else {
        laravel::abort!(
            503,
            "O contato não está configurado: defina CONTACT_ADDRESS e MAIL_MAILER na API."
        );
    };

    let message = ContactMessage::new(&input.name, &input.email, &input.topic, &input.language, &input.message);
    mail::to(address.as_str()).queue(message).await?;

    Ok(NoContent)
}
