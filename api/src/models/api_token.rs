use laravel::db::Condition;
use laravel::model::{create, model};
use laravel::prelude::*;
use laravel::str;
use laravel::time::Timestamp;
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::models::{Member, User};

/// What a token was given to: the web app when someone logs in, or another program the user connected.
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize, Enum, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub enum TokenKind {
    Web,
    #[default]
    Connection,
}

/// A personal access token. Only the SHA-256 of the token is stored, so a database leak exposes no live credentials...
#[model]
#[derive(JsonSchema)]
pub struct ApiToken {
    pub id: i64,
    pub user_id: u64,
    /// The only tenant a connection works for; a login works for every tenant its user is in.
    pub tenant_id: Option<i64>,
    #[default]
    pub kind: TokenKind,
    pub name: String,
    #[serde(skip)]
    pub token: String,
    #[schemars(with = "String")]
    pub created_at: Timestamp,
    #[schemars(with = "String")]
    pub updated_at: Timestamp,
}

impl ApiToken {
    /// The connections a member made to their tenant.
    pub fn connections_of(member: &Member) -> Condition {
        Self::user_id.eq(member.user.id) & Self::tenant_id.eq(member.tenant.id) & Self::kind.eq(TokenKind::Connection)
    }

    /// Logs the user in and returns the token's plain text, which is never retrievable again.
    pub async fn log_in(user: &User, device_name: &str) -> laravel::Result<String> {
        Self::issue(user, None, TokenKind::Web, device_name).await
    }

    /// Connects another program to the member's tenant, on their behalf.
    pub async fn connect(member: &Member, name: &str) -> laravel::Result<String> {
        Self::issue(&member.user, Some(member.tenant.id), TokenKind::Connection, name).await
    }

    async fn issue(user: &User, tenant_id: Option<i64>, kind: TokenKind, name: &str) -> laravel::Result<String> {
        let plain_text = str::random(48);

        create!(ApiToken {
            user_id: user.id,
            tenant_id,
            kind,
            name,
            token: digest(&plain_text),
        })
        .await?;

        Ok(plain_text)
    }

    pub async fn find_by_plain_text(plain_text: &str) -> laravel::Result<Option<Self>> {
        Self::first_where(Self::token.eq(digest(plain_text))).await
    }

    /// Ends every login of the user; the programs they connected stay.
    pub async fn log_out_everywhere(user: &User) -> laravel::Result<()> {
        Self::query()
            .filter(Self::user_id.eq(user.id))
            .filter(Self::kind.eq(TokenKind::Web))
            .delete()
            .await?;

        Ok(())
    }

    pub async fn revoke(plain_text: &str) -> laravel::Result<()> {
        Self::query()
            .filter(Self::token.eq(digest(plain_text)))
            .delete()
            .await?;

        Ok(())
    }
}

fn digest(plain_text: &str) -> String {
    hex::encode(Sha256::digest(plain_text.as_bytes()))
}
