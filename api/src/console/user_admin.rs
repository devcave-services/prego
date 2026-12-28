use laravel::console::{Console, command};
use laravel::model::update;

use crate::models::User;

/// Let a user edit the catalog every tenant shares, or take that away with --revoke
#[command("user:admin")]
async fn user_admin(
    console: &mut Console,
    /// E-mail the user signs in with
    email: String,
    /// Take the permission away
    #[arg(long)]
    revoke: bool,
) -> laravel::Result<u8> {
    let Some(mut user) = User::first_where(User::email.eq(email.trim().to_lowercase())).await? else {
        console.error(format!("There is no user with the e-mail {email}."));

        return Ok(1);
    };

    update!(user { is_admin: !revoke }).await?;
    console.success(if revoke {
        format!("{} is no longer an administrator.", user.name)
    } else {
        format!("{} is now an administrator.", user.name)
    });

    Ok(0)
}
