use laravel::console::{Console, command};
use laravel::mail;

use crate::mail::TestMessage;

/// Send a message to an address right away, to check the e-mail settings
#[command("mail:test")]
async fn mail_test(
    console: &mut Console,
    /// Where to send it
    email: String,
) -> laravel::Result<u8> {
    let config = laravel::config();
    let mailer = config.mail.default.clone();
    let from = config.mail.from.to_string();

    if let Err(error) = mail::to(email.as_str())
        .send(TestMessage { mailer: mailer.clone() })
        .await
    {
        console.error(format!("{mailer} refused the message from {from}: {error}"));

        return Ok(1);
    }

    console.success(if mailer == "log" {
        "MAIL_MAILER is \"log\": the message was only written to the log.".to_owned()
    } else {
        format!("{mailer} took the message from {from} to {email}.")
    });

    Ok(0)
}
