use crate::support;
use app::http::middleware::TENANT_HEADER;
use app::models::{ApiToken, Invitation, Member, MemberRole, Membership, Tenant, User};
use laravel::model::create;
use laravel::testing::prelude::*;

/// Someone else in the same tenant.
async fn colleague_of(owner: &Member, role: MemberRole) -> laravel::Result<Member> {
    let user = User::factory().create().await?;
    create!(Membership {
        tenant_id: owner.tenant.id,
        user_id: user.id,
        role,
    })
    .await?;

    Ok(Member {
        user,
        tenant: owner.tenant.clone(),
        role,
    })
}

async fn membership_of(member: &Member) -> laravel::Result<Membership> {
    Ok(Membership::between(&member.user, member.tenant.id).await?.unwrap())
}

#[laravel::test]
async fn registering_opens_a_tenant(app: Application) {
    let registered = app
        .post("/api/auth/register")
        .json(json!({
            "name": "Ana",
            "email": "ana@example.com",
            "password": "segredo123",
            "password_confirmation": "segredo123",
            "tenant_name": "Marcenaria da Ana",
        }))
        .await;

    registered
        .assert_created()
        .assert_json(json!({ "tenants": [{ "name": "Marcenaria da Ana", "role": "owner" }], "invitations": [] }));
}

#[laravel::test]
async fn everyone_in_a_tenant_works_on_the_same_records(app: Application) -> laravel::Result<()> {
    let owner = support::member().await?;
    let colleague = colleague_of(&owner, MemberRole::Member).await?;
    let mdf = support::mdf_sheet(&owner).await?;

    app.get("/api/materials")
        .acting_as(&colleague.user)
        .await
        .assert_ok()
        .assert_json(json!([{ "id": mdf.id }]));
    app.delete(format!("/api/materials/{}", mdf.id))
        .acting_as(&colleague.user)
        .await
        .assert_no_content();

    Ok(())
}

#[laravel::test]
async fn the_header_picks_one_of_the_users_tenants(app: Application) -> laravel::Result<()> {
    let first = support::member().await?;
    let second = Tenant::open("Segunda", &first.user).await?;
    let stranger = support::member().await?;
    let mdf = support::mdf_sheet(&second).await?;
    let materials_of = |tenant: String| {
        app.get("/api/materials")
            .acting_as(&first.user)
            .header(TENANT_HEADER, tenant)
    };

    app.get("/api/auth/me")
        .acting_as(&first.user)
        .await
        .assert_json_count_at("tenants", 2);
    app.get("/api/materials")
        .acting_as(&first.user)
        .await
        .assert_json_count(0);
    materials_of(second.tenant.id.to_string())
        .await
        .assert_json(json!([{ "id": mdf.id }]));
    materials_of(stranger.tenant.id.to_string()).await.assert_forbidden();
    materials_of("minha".to_owned()).await.assert_bad_request();

    Ok(())
}

#[laravel::test]
async fn a_connection_only_works_for_the_tenant_it_was_made_in(app: Application) -> laravel::Result<()> {
    let first = support::member().await?;
    let second = Tenant::open("Segunda", &first.user).await?;
    let mdf = support::mdf_sheet(&second).await?;
    let token = ApiToken::connect(&second, "Claude Code").await?;

    app.get("/api/materials")
        .token(&token)
        .header(TENANT_HEADER, first.tenant.id.to_string())
        .await
        .assert_json(json!([{ "id": mdf.id }]));

    Ok(())
}

#[laravel::test]
async fn people_without_a_tenant_may_open_one(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    app.get("/api/materials").acting_as(&user).await.assert_forbidden();
    app.post("/api/tenants")
        .acting_as(&user)
        .json(json!({ "name": "Nova" }))
        .await
        .assert_created()
        .assert_json(json!({ "name": "Nova", "role": "owner" }));
    app.get("/api/materials").acting_as(&user).await.assert_ok();

    Ok(())
}

#[laravel::test]
async fn owners_invite_and_the_invited_person_answers(app: Application) -> laravel::Result<()> {
    let owner = support::member().await?;
    let guest = support::member().await?;
    let invite = |email: String| {
        app.post("/api/tenant/invitations")
            .acting_as(&owner.user)
            .json(json!({ "email": email }))
    };

    invite(guest.user.email.to_uppercase()).await.assert_created();
    invite(guest.user.email.clone()).await.assert_invalid(&["email"]);
    invite(owner.user.email.clone()).await.assert_invalid(&["email"]);

    let account = app.get("/api/auth/me").acting_as(&guest.user).await.json();
    assert_eq!(account["invitations"][0]["tenant"], "Marcenaria", "{account}");
    let uri = format!("/api/received-invitations/{}", account["invitations"][0]["id"]);

    app.put(&uri).acting_as(&owner.user).await.assert_not_found();
    app.put(&uri)
        .acting_as(&guest.user)
        .await
        .assert_ok()
        .assert_json(json!({ "tenants": [{ "id": guest.tenant.id }, { "id": owner.tenant.id, "role": "member" }], "invitations": [] }));
    app.assert_database_count("invitations", 0).await;

    Ok(())
}

#[laravel::test]
async fn an_invitation_can_be_turned_down_or_taken_back(app: Application) -> laravel::Result<()> {
    let owner = support::member().await?;
    let guest = support::member().await?;
    let invited = async || {
        create!(Invitation {
            tenant_id: owner.tenant.id,
            email: &guest.user.email,
        })
        .await
    };

    let first = invited().await?;
    app.delete(format!("/api/received-invitations/{}", first.id))
        .acting_as(&guest.user)
        .await
        .assert_no_content();

    let second = invited().await?;
    let uri = format!("/api/tenant/invitations/{}", second.id);
    app.delete(&uri).acting_as(&guest.user).await.assert_not_found();
    app.delete(&uri).acting_as(&owner.user).await.assert_no_content();

    assert_eq!(Member::all_of(&guest.user).await?.len(), 1);

    Ok(())
}

#[laravel::test]
async fn only_owners_manage_people(app: Application) -> laravel::Result<()> {
    let owner = support::member().await?;
    let colleague = colleague_of(&owner, MemberRole::Member).await?;
    let stranger = support::member().await?;
    let uri = format!("/api/tenant/memberships/{}", membership_of(&owner).await?.id);

    app.get("/api/tenant/memberships")
        .acting_as(&colleague.user)
        .await
        .assert_ok()
        .assert_json_count(2);
    app.get("/api/tenant/invitations")
        .acting_as(&colleague.user)
        .await
        .assert_forbidden();
    app.put("/api/tenant")
        .acting_as(&colleague.user)
        .json(json!({ "name": "Outra" }))
        .await
        .assert_forbidden();
    app.delete(&uri).acting_as(&colleague.user).await.assert_forbidden();
    app.delete(&uri).acting_as(&stranger.user).await.assert_not_found();

    Ok(())
}

#[laravel::test]
async fn a_tenant_always_keeps_an_owner(app: Application) -> laravel::Result<()> {
    let owner = support::member().await?;
    let colleague = colleague_of(&owner, MemberRole::Member).await?;
    let own = format!("/api/tenant/memberships/{}", membership_of(&owner).await?.id);
    let other = format!("/api/tenant/memberships/{}", membership_of(&colleague).await?.id);

    app.delete(&own).acting_as(&owner.user).await.assert_conflict();
    app.put(&own)
        .acting_as(&owner.user)
        .json(json!({ "role": "member" }))
        .await
        .assert_conflict();

    app.put(&other)
        .acting_as(&owner.user)
        .json(json!({ "role": "owner" }))
        .await
        .assert_ok()
        .assert_json(json!({ "role": "owner", "email": colleague.user.email }));
    app.delete(&own).acting_as(&owner.user).await.assert_no_content();
    app.get("/api/materials")
        .acting_as(&owner.user)
        .await
        .assert_forbidden();

    Ok(())
}

#[laravel::test]
async fn whoever_leaves_takes_their_connections_with_them(app: Application) -> laravel::Result<()> {
    let owner = support::member().await?;
    let colleague = colleague_of(&owner, MemberRole::Member).await?;
    let token = ApiToken::connect(&colleague, "Claude Code").await?;

    app.delete(format!(
        "/api/tenant/memberships/{}",
        membership_of(&colleague).await?.id
    ))
    .acting_as(&colleague.user)
    .await
    .assert_no_content();
    app.get("/api/materials").token(&token).await.assert_unauthorized();

    Ok(())
}

#[laravel::test]
async fn only_an_empty_tenant_can_be_closed(app: Application) -> laravel::Result<()> {
    let owner = support::member().await?;
    let mdf = support::mdf_sheet(&owner).await?;

    app.delete("/api/tenant").acting_as(&owner.user).await.assert_conflict();
    mdf.delete().await?;
    app.delete("/api/tenant")
        .acting_as(&owner.user)
        .await
        .assert_no_content();
    app.assert_database_count("tenants", 0).await;

    Ok(())
}
