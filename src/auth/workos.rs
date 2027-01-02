//! WorkOS, which says who everybody is. A person signs in with a device code and keeps one session, which reaches
//! every organization they belong to; an application exchanges its secret for a token of its organization.

use std::{thread::sleep, time::Duration};

use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use jsonwebtoken::{
    Algorithm, DecodingKey, Validation, decode, decode_header, errors::ErrorKind, jwk::JwkSet,
};
use serde_json::{Value, json};
use url::Url;

use super::store::{Access, Config, Identity, Organization, PRODUCTION, Profile, Secret, User, Vault};
use crate::{
    api::http::{Lost, Request, Response},
    failure::{Failure, Next, Reason, Result},
    terminal::{context::Context, output::clean},
};

const DEVICE_GRANT: &str = "urn:ietf:params:oauth:grant-type:device_code";
/// The CLI's own WorkOS application, which each environment publishes as client metadata (RFC 7591).
const CLIENT_METADATA: &str = "/.well-known/oauth-client/arbol-cli";
/// The authorization servers of an environment's API (RFC 9728).
const RESOURCE_METADATA: &str = "/.well-known/oauth-protected-resource";
/// Who signs people in to production. The API of no other environment may receive its tokens.
const PRODUCTION_ISSUER: &str = "https://mango.getarbol.com";
/// Who may receive a sign-in's codes and tokens, whatever an environment publishes.
const ISSUERS: [&str; 2] = [PRODUCTION_ISSUER, "https://api.workos.com"];
/// Who may receive an application's secret: Arbol's authorization server, or one that WorkOS hosts.
const AUTHORITY: &str = "https://auth.getarbol.com";
const PATIENCE: Duration = Duration::from_secs(15);
/// What an organization may ask of whoever enters it, while the session goes on in the others.
const OWN_SIGN_IN: [&str; 5] = [
    "sso_required",
    "mfa_enrollment",
    "mfa_challenge",
    "organization_authentication_methods_required",
    "organization_selection_required",
];

pub fn now() -> i64 {
    jiff::Timestamp::now().as_millisecond()
}

fn identifier(value: &str, prefix: &str) -> bool {
    value
        .strip_prefix(prefix)
        .is_some_and(|id| (1..=64).contains(&id.len()) && id.chars().all(|c| c.is_ascii_alphanumeric()))
}

pub fn is_organization(value: &str) -> bool {
    identifier(value, "org_")
}

/// Where an issuer's endpoints and signing keys are.
pub struct Endpoints {
    device: String,
    authenticate: String,
    logout: String,
    jwks: String,
    organizations: String,
}

/// The endpoints of a WorkOS issuer; none when the value is not one. The issuer names the environment's
/// default client, which is not the CLI's own, and signs every application's tokens with its keys.
pub fn endpoints_of(issuer: &str) -> Option<Endpoints> {
    let origin = ISSUERS.into_iter().find(|origin| issuer.starts_with(&format!("{origin}/")))?;
    let client = issuer.strip_prefix(origin)?.strip_prefix("/user_management/")?;
    identifier(client, "client_").then(|| Endpoints {
        device: format!("{origin}/user_management/authorize/device"),
        authenticate: format!("{origin}/user_management/authenticate"),
        logout: format!("{origin}/user_management/sessions/logout"),
        jwks: format!("{origin}/sso/jwks/{client}"),
        organizations: format!("{origin}/client/graphql"),
    })
}

/// How to sign in to an environment, as it publishes it.
#[derive(Debug, Clone, PartialEq)]
pub struct Client {
    pub issuer: String,
    pub id: String,
}

impl Client {
    fn endpoints(&self) -> Result<Endpoints> {
        endpoints_of(&self.issuer).ok_or_else(|| {
            Failure::new(Reason::InvalidConfig, "This profile does not sign in through WorkOS.")
        })
    }

    /// The one a person's profile signed in with, and that person.
    pub fn of(profile: &Profile) -> Option<(Self, &User)> {
        match &profile.identity {
            Identity::Person { user, issuer, client_id } => {
                Some((Self { issuer: issuer.clone(), id: client_id.clone() }, user))
            }
            _ => None,
        }
    }
}

/// Why WorkOS gave no session.
#[derive(Debug)]
enum Refusal {
    /// It answered an error: its status and OAuth code, never the body.
    Answered(u16, Option<String>),
    Lost(Lost),
    /// It answered something that is not a session for this CLI.
    Invalid(String),
    /// Its answer could not be checked: it came broken, its signing keys could not be read, or the time is wrong
    /// here. With the refresh token it carried, which is the session's newest.
    Unchecked(String, Option<String>),
}

impl Refusal {
    /// Whether the same request may still succeed.
    fn transient(&self) -> bool {
        match self {
            // WorkOS refuses with a code. An answer without one may be the page of a proxy or a firewall.
            Self::Answered(status, code) => code.is_none() || *status >= 500 || [408, 429].contains(status),
            Self::Lost(_) | Self::Unchecked(..) => true,
            Self::Invalid(_) => false,
        }
    }

    fn code(&self) -> Option<&str> {
        match self {
            Self::Answered(_, code) => code.as_deref(),
            _ => None,
        }
    }
}

impl std::fmt::Display for Refusal {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Answered(status, Some(code)) => write!(f, "WorkOS answered {status} ({code})."),
            Self::Answered(status, None) => write!(f, "WorkOS answered {status}."),
            Self::Lost(lost) => write!(f, "Couldn't reach WorkOS. {lost}."),
            Self::Invalid(cause) | Self::Unchecked(cause, _) => f.write_str(cause),
        }
    }
}

impl From<Refusal> for Box<Failure> {
    fn from(refusal: Refusal) -> Self {
        let reason = match refusal {
            Refusal::Lost(_) => Reason::NetworkError,
            _ => Reason::LoginFailed,
        };
        Failure::new(reason, refusal.to_string())
    }
}

fn get(cx: &Context, url: &str) -> std::result::Result<Response, Lost> {
    let headers = vec![("accept".into(), "application/json".into())];
    let request = Request {
        method: "GET".into(),
        url: url.into(),
        headers,
        body: None,
        patience: PATIENCE,
        download: false,
    };
    cx.send(&request, None)
}

fn json_of(response: Response) -> Option<Value> {
    serde_json::from_slice(&response.bytes().ok()?).ok().filter(Value::is_object)
}

/// One form request to WorkOS.
fn post(cx: &Context, url: &str, form: &[(&str, &str)]) -> std::result::Result<Value, Refusal> {
    let body = url::form_urlencoded::Serializer::new(String::new()).extend_pairs(form).finish();
    let request = Request {
        method: "POST".into(),
        url: url.into(),
        headers: vec![
            ("accept".into(), "application/json".into()),
            ("content-type".into(), "application/x-www-form-urlencoded".into()),
        ],
        body: Some(body.into_bytes()),
        patience: PATIENCE,
        download: false,
    };
    let response = cx.send(&request, None).map_err(Refusal::Lost)?;
    let (ok, status) = (response.ok(), response.status);
    let body = json_of(response);
    if ok {
        return body.ok_or(Refusal::Unchecked("WorkOS answered something other than JSON.".into(), None));
    }
    let word = |code: &&str| code.len() <= 64 && code.chars().all(|c| c.is_ascii_alphanumeric() || c == '_');
    let code = body.as_ref().and_then(|body| body["error"].as_str().or(body["code"].as_str()).filter(word));
    Err(Refusal::Answered(status, code.map(String::from)))
}

/// What an environment publishes about how to reach it. It is never redirected.
fn published(cx: &Context, api: &str, document: &str) -> Result<Value> {
    let response = get(cx, &format!("{api}{document}"))
        .map_err(|lost| Failure::new(Reason::NetworkError, format!("Couldn't reach {api}. {lost}.")))?;
    let refuse = |cause: &str| Failure::new(Reason::LoginFailed, format!("{api} {cause}"));
    if !response.ok() {
        return Err(refuse(&format!("answered {} when asked how to log in.", response.status)));
    }
    json_of(response).ok_or_else(|| refuse("answered no document on how to log in."))
}

/// The CLI's sign-in for people, as an environment publishes it.
pub fn discover(cx: &Context, api: &str) -> Result<Client> {
    let client = published(cx, api, CLIENT_METADATA)?;
    let refuse = |cause: &str| Failure::new(Reason::LoginFailed, format!("{api} {cause}"));
    let issuer = client["issuer"]
        .as_str()
        .filter(|issuer| endpoints_of(issuer).is_some())
        .ok_or_else(|| refuse("does not offer the CLI a WorkOS sign-in."))?;
    if issuer.starts_with(PRODUCTION_ISSUER) && api != PRODUCTION.1 {
        return Err(refuse(&format!("offers production's sign-in, which is only for {}.", PRODUCTION.1)));
    }
    let id = client["client_id"].as_str().filter(|id| identifier(id, "client_"));
    let id = id.ok_or_else(|| refuse("names no WorkOS client."))?;
    if client["token_endpoint_auth_method"] != "none" || client.get("client_secret").is_some() {
        return Err(refuse("must offer the CLI a public client without a secret."));
    }
    let grants = client["grant_types"].as_array().map(Vec::as_slice).unwrap_or_default();
    let native = client.get("application_type").is_none_or(|kind| kind == "native");
    if !native
        || grants.len() != 2
        || ![DEVICE_GRANT, "refresh_token"].iter().all(|it| grants.contains(&json!(it)))
    {
        return Err(refuse("must offer the CLI the native device and refresh grants."));
    }
    Ok(Client { issuer: issuer.into(), id: id.into() })
}

/// A verified session, whose organization may still be missing.
struct Tokens {
    access: Access,
    refresh_token: String,
    session_id: String,
    user: String,
    organization: Option<String>,
}

/// The session WorkOS answered, once its signature, issuer, client and expiry are verified.
fn verified(cx: &Context, client: &Client, body: &Value) -> std::result::Result<Tokens, Refusal> {
    let invalid = |cause: &str| Refusal::Invalid(cause.into());
    // What is wrong with it is said by name, and never with what the token holds.
    let not_a_session =
        |cause: &str| invalid(&format!("Expected a WorkOS user session for the Arbol CLI. {cause}."));
    let text = |key: &str| body[key].as_str().filter(|value| !value.is_empty()).map(String::from);
    let (Some(access_token), Some(refresh_token)) = (text("access_token"), text("refresh_token")) else {
        return Err(invalid("WorkOS answered without a session."));
    };
    let unchecked = |cause: String| Refusal::Unchecked(cause, Some(refresh_token.clone()));
    // A session just given is of now, unless the time is wrong here.
    let wrong_time =
        || unchecked("This machine's clock does not agree with WorkOS's. Set it, and try again.".into());
    let unsigned = |cause: String| unchecked(format!("Couldn't check the session's signature. {cause}."));
    let jwks = endpoints_of(&client.issuer).ok_or_else(|| not_a_session("Its issuer is not WorkOS"))?.jwks;
    let response = get(cx, &jwks).map_err(|lost| unsigned(lost.to_string()))?;
    if !response.ok() {
        return Err(unsigned(format!("WorkOS answered {}", response.status)));
    }
    let keys = json_of(response).and_then(|keys| serde_json::from_value::<JwkSet>(keys).ok());
    let keys = keys.ok_or_else(|| unsigned("WorkOS answered no keys".into()))?;
    let bad_signature = |cause: &str| invalid(&format!("The session's signature is not WorkOS's. {cause}."));
    let kid = decode_header(&access_token).ok().and_then(|header| header.kid);
    let key = match &kid {
        Some(kid) => keys.find(kid),
        None => keys.keys.first().filter(|_| keys.keys.len() == 1),
    };
    let key = key
        .and_then(|key| DecodingKey::from_jwk(key).ok())
        .ok_or_else(|| bad_signature("None of its published keys signed it"))?;
    let mut validation = Validation::new(Algorithm::RS256);
    validation.set_issuer(&[&client.issuer]);
    validation.set_required_spec_claims(&["exp", "iss", "sub"]);
    validation.leeway = 0;
    // The audience is checked below: WorkOS leaves it out, or names the client.
    validation.validate_aud = false;
    let claims = decode::<Value>(&access_token, &key, &validation)
        .map_err(|error| match error.kind() {
            ErrorKind::ExpiredSignature => wrong_time(),
            ErrorKind::InvalidIssuer => not_a_session("Another issuer gave it"),
            ErrorKind::MissingRequiredClaim(claim) => not_a_session(&format!("It has no {claim}")),
            ErrorKind::InvalidSignature => bad_signature("It does not match the published key"),
            ErrorKind::InvalidAlgorithm => bad_signature("It is not signed with RS256"),
            _ => bad_signature("The token cannot be read"),
        })?
        .claims;
    let claim = |key: &str| claims[key].as_str().filter(|value| !value.is_empty()).map(String::from);
    let seconds = |key: &str| claims[key].as_i64().filter(|seconds| *seconds > 0);
    // Who has none in an organization gets no list of them.
    let permitted = claims["permissions"].is_null()
        || claims["permissions"]
            .as_array()
            .is_some_and(|list| list.iter().all(|it| it.as_str().is_some_and(|it| it.len() <= 255)));
    let direct = claim("client_id").as_ref() == Some(&client.id)
        && claims.get("aud").is_none_or(|aud| *aud == json!(client.id))
        && claims.get("act").is_none()
        && claims.get("impersonator").is_none()
        && permitted;
    let user = claim("sub").filter(|sub| identifier(sub, "user_"));
    let (Some(user), Some(session_id), Some(issued), Some(expires)) =
        (user, claim("sid"), seconds("iat"), seconds("exp"))
    else {
        return Err(not_a_session("Its sub, sid, iat or exp is missing or wrong"));
    };
    if !direct {
        return Err(not_a_session(
            "Its client_id, aud, act, impersonator or permissions are not those of a login here",
        ));
    }
    if expires <= issued {
        return Err(not_a_session("It ends before it starts"));
    }
    if issued > now() / 1000 + 60 {
        return Err(wrong_time());
    }
    let access = Access { token: access_token, expires_at: expires * 1000 };
    let organization = claim("org_id").filter(|id| is_organization(id));
    Ok(Tokens { access, refresh_token, session_id, user, organization })
}

/// Open an address in the person's browser. False when it could not start.
pub fn open_browser(url: &str) -> bool {
    let system = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
    let rundll = format!(r"{system}\System32\rundll32.exe");
    let (program, args) = match std::env::consts::OS {
        "macos" => ("/usr/bin/open", vec![url]),
        // By its absolute path: a bare name would run a rundll32.exe of the current directory first.
        "windows" => (rundll.as_str(), vec!["url.dll,FileProtocolHandler", url]),
        _ => ("xdg-open", vec![url]),
    };
    let quiet = std::process::Stdio::null;
    let mut command = std::process::Command::new(program);
    command.args(args).stdin(quiet()).stdout(quiet()).stderr(quiet()).spawn().is_ok()
}

/// Ask for the session until the person approves the device, denies it or its code expires.
fn approved(cx: &Context, client: &Client, device: &str, seconds: f64, interval: f64) -> Result<Value> {
    let deadline = now() as f64 + seconds * 1000.0;
    let mut wait = interval;
    let url = client.endpoints()?.authenticate;
    while (now() as f64) + wait * 1000.0 < deadline {
        sleep(Duration::from_secs_f64(wait));
        let form = [("grant_type", DEVICE_GRANT), ("device_code", device), ("client_id", &client.id)];
        match post(cx, &url, &form) {
            Ok(body) => return Ok(body),
            Err(refusal) => match refusal.code() {
                Some("access_denied") => {
                    return Err(Failure::new(Reason::LoginFailed, "The sign-in was denied in the browser."));
                }
                Some("expired_token") => break,
                Some("slow_down") => wait += 5.0,
                Some("authorization_pending") => {}
                // The answer may have carried the session, and WorkOS gives it once: the next one says.
                _ if refusal.transient() => {}
                _ => return Err(refusal.into()),
            },
        }
    }
    Err(Failure::new(Reason::LoginFailed, "The code expired before it was approved.")
        .next(Next::new("Get a new code", ["login"])))
}

/// Exchange a session's refresh token for an access token to one of the person's organizations. WorkOS checks that
/// they belong to it (https://workos.com/docs/authkit/sessions).
fn renew(
    cx: &Context,
    client: &Client,
    refresh_token: &str,
    user: &str,
    organization: &str,
) -> std::result::Result<Tokens, Refusal> {
    let url = endpoints_of(&client.issuer).expect("a client that was discovered").authenticate;
    let form = [
        ("grant_type", "refresh_token"),
        ("refresh_token", refresh_token),
        ("client_id", &client.id),
        ("organization_id", organization),
    ];
    let tokens = verified(cx, client, &post(cx, &url, &form)?)?;
    match tokens.user == user && tokens.organization.as_deref() == Some(organization) {
        true => Ok(tokens),
        false => Err(Refusal::Invalid("WorkOS answered with another user or organization.".into())),
    }
}

/// Every organization a person belongs to, which WorkOS tells whoever holds their session
/// (https://workos.com/docs/widgets-api/organizations). None when it does not say.
pub fn organizations(cx: &Context, client: &Client, token: &str) -> Option<Vec<Organization>> {
    let query = json!({ "query": "query Organizations { organizations { id name } }" });
    let request = Request {
        method: "POST".into(),
        url: endpoints_of(&client.issuer)?.organizations,
        headers: vec![
            ("accept".into(), "application/json".into()),
            ("content-type".into(), "application/json".into()),
            ("authorization".into(), format!("Bearer {token}")),
        ],
        body: Some(query.to_string().into_bytes()),
        patience: PATIENCE,
        download: false,
    };
    let answer = json_of(cx.send(&request, None).ok().filter(Response::ok)?)?;
    let organization = |it: &Value| {
        let id = it["id"].as_str().filter(|id| is_organization(id))?.to_string();
        Some(Organization { id, name: it["name"].as_str().and_then(name), time_zone: None })
    };
    let found = answer["data"]["organizations"].as_array()?.iter().filter_map(organization);
    Some(found.collect::<Vec<_>>()).filter(|found| !found.is_empty())
}

/// An organization's name as somebody wrote it: shown on one line, and never as more than a name.
pub fn name(text: &str) -> Option<String> {
    Some(clean(text)).filter(|text| (1..=120).contains(&text.chars().count()))
}

#[derive(Default)]
pub struct Wanted<'a> {
    pub no_open: bool,
    /// The organization to sign in to, by its id or its name; otherwise the one the browser is in.
    pub organization: Option<&'a str>,
    /// The only user who may approve it.
    pub user: Option<&'a str>,
}

/// A session a person approved, in one of their organizations.
pub struct SignedIn {
    pub secret: Secret,
    pub user: User,
    pub organization: Organization,
    /// All of theirs, when WorkOS says them.
    pub organizations: Option<Vec<Organization>>,
}

/// A page where the person approves the device, over HTTPS and with no credential in it.
fn approval_page(value: &Value) -> Option<Url> {
    let page = Url::parse(value.as_str()?).ok()?;
    (page.scheme() == "https" && page.username().is_empty() && page.password().is_none()).then_some(page)
}

/// The organization a person asked for, among theirs, or the one they are in.
fn chosen(
    cx: &Context,
    wanted: Option<&str>,
    current: Option<&str>,
    all: Option<&[Organization]>,
) -> Result<Organization> {
    let known = |id: &str| all.into_iter().flatten().find(|it| it.id == id).cloned();
    let by_id = |id: &str| known(id).unwrap_or_else(|| Organization::unnamed(id));
    let labels = || all.into_iter().flatten().map(|it| it.label().to_string()).collect::<Vec<_>>();
    let refuse = |message: String| {
        Failure::new(Reason::LoginFailed, message)
            .row("Organizations", labels().join(", "))
            .data("organizations", json!(all.unwrap_or_default()))
    };
    match (wanted, current, all.unwrap_or_default()) {
        (Some(id), ..) if is_organization(id) => Ok(by_id(id)),
        (Some(wanted), _, all) => {
            let found: Vec<&Organization> = all.iter().filter(|it| it.is(wanted)).collect();
            match found.as_slice() {
                [only] => Ok((*only).clone()),
                [] => Err(refuse(format!("You don't belong to an organization called {}.", clean(wanted)))),
                _ => Err(refuse(format!("Several are called {}. Name one by its id.", clean(wanted)))),
            }
        }
        (None, Some(current), _) => Ok(by_id(current)),
        (None, None, [only]) => Ok(only.clone()),
        (None, None, [_, ..]) if cx.interactive() => {
            let at = cx.choose("Which organization?", &labels(), 0)?;
            Ok(all.unwrap_or_default()[at].clone())
        }
        _ => Err(refuse("The sign-in has no organization. Name one with --organization.".into())),
    }
}

/// Have a person approve a session in their browser. A device authorization takes no organization and opens in the
/// one the browser was last in, so a session wanted in another one is moved there, or ended before it is kept.
pub fn sign_in(cx: &Context, client: &Client, wanted: &Wanted) -> Result<SignedIn> {
    let device = post(cx, &client.endpoints()?.device, &[("client_id", &client.id)])?;
    let incomplete =
        || Failure::new(Reason::LoginFailed, "WorkOS answered without a page and a code to approve.");
    let code = device["user_code"].as_str().filter(|code| {
        (1..=64).contains(&code.len()) && code.chars().all(|c| c.is_ascii_alphanumeric() || "-_".contains(c))
    });
    let secret = device["device_code"].as_str().filter(|code| !code.is_empty());
    let seconds = device["expires_in"].as_u64().filter(|seconds| *seconds > 0);
    let (Some(code), Some(secret), Some(seconds)) = (code, secret, seconds) else { return Err(incomplete()) };
    let page = approval_page(&device["verification_uri"]).ok_or_else(incomplete)?;
    let complete = match device.get("verification_uri_complete") {
        Some(complete) => approval_page(complete).ok_or_else(incomplete)?,
        None => page.clone(),
    };
    if page.origin() != complete.origin() {
        return Err(incomplete());
    }
    cx.tell("Approve this sign-in in a browser:");
    cx.row("Address", page.as_str());
    cx.row("Code", code);
    let opens = !wanted.no_open && cx.interactive() && cx.variable("SSH_CONNECTION").is_none();
    if opens && !(cx.browser)(complete.as_str()) {
        cx.tell("  Couldn't open a browser. Open the address above.");
    }
    let interval = device["interval"].as_f64().filter(|seconds| *seconds > 0.0).unwrap_or(5.0);
    let answer =
        cx.waiting("Waiting for approval…", || approved(cx, client, secret, seconds as f64, interval))?;
    let first = verified(cx, client, &answer)?;
    let session_id = first.session_id.clone();
    let settle = || {
        if wanted.user.is_some_and(|user| user != first.user) {
            return Err(Failure::new(
                Reason::LoginFailed,
                "Another user approved the sign-in. Nothing was saved.",
            ));
        }
        let organizations = organizations(cx, client, &first.access.token);
        let organization =
            chosen(cx, wanted.organization, first.organization.as_deref(), organizations.as_deref())?;
        let tokens =
            match first.organization.as_ref() == Some(&organization.id) {
                true => first,
                false => renew(cx, client, &first.refresh_token, &first.user, &organization.id).map_err(
                    |refusal| match refusal {
                        Refusal::Answered(..) if !refusal.transient() => {
                            let message = format!("WorkOS did not let you into {}.", organization.label());
                            Failure::new(Reason::PermissionDenied, message).row(
                                "Fix",
                                "Check that you belong to it, or sign in to it in the browser first.",
                            )
                        }
                        refusal => refusal.into(),
                    },
                )?,
            };
        // What WorkOS says of the person is only shown; the signed token says who they are.
        let person = Some(&answer["user"]).filter(|person| person["id"] == json!(tokens.user));
        let text = |key: &str| {
            person.and_then(|person| person[key].as_str()).map(clean).filter(|text| !text.is_empty())
        };
        let names: Vec<String> = ["first_name", "last_name"].into_iter().filter_map(text).collect();
        let user = User {
            id: tokens.user,
            email: text("email"),
            name: (!names.is_empty()).then(|| names.join(" ")),
        };
        let secret = Secret {
            secret: tokens.refresh_token,
            session_id: Some(tokens.session_id),
            renewing: false,
            access: [(organization.id.clone(), tokens.access)].into(),
        };
        Ok(SignedIn { secret, user, organization, organizations })
    };
    settle().inspect_err(|_| {
        end_session(cx, client, &session_id);
    })
}

/// Ask WorkOS to end a session, which stops its refresh token; whether WorkOS answered. This is the
/// sign-out address a browser visits: it takes the session's id and no credential, and its redirect to the
/// application's page is not followed.
pub fn end_session(cx: &Context, client: &Client, session_id: &str) -> bool {
    let address = client
        .endpoints()
        .ok()
        .and_then(|endpoints| Url::parse_with_params(&endpoints.logout, [("session_id", session_id)]).ok());
    address.is_some_and(|url| get(cx, url.as_str()).is_ok_and(|response| response.status < 400))
}

/// A person's token for a profile's organization: the one there is while it is fresh, or a new one, asked under a
/// lock. `check` asks WorkOS even when there is a fresh one.
///
/// WorkOS gives a new refresh token on every renewal, and its answer can be lost. So the session is marked before
/// one is sent, and a marked session is renewed again with the same token before anything else: WorkOS takes a
/// token again for a while, and answers the session's newest (https://workos.com/docs/authkit/session-resilience).
pub fn access_token(
    cx: &Context,
    vault: &Vault,
    name: &str,
    profile: &Profile,
    check: bool,
) -> Result<String> {
    let again = |message: String, words: [&str; 3]| {
        Failure::new(Reason::LoginRequired, message)
            .needs_person()
            .row("Profile", name)
            .row("Organization", profile.organization.label())
            .data("profile", json!(name))
            .next(Next::new("Log in again", words))
    };
    let ended = |message: &str| again(message.into(), ["login", "--profile", name]);
    if profile.expired {
        return Err(ended("Your login expired."));
    }
    let (client, user) = Client::of(profile).expect("a person's profile");
    let organization = &profile.organization;
    client.endpoints()?;
    vault.locked(&profile.credential, || {
        let Some(mut session) = vault.read(&profile.credential)? else {
            return Err(ended("This machine has no session for this profile."));
        };
        if let Some(token) = session.fresh(&organization.id).filter(|_| !check) {
            return Ok(token.into());
        }
        if !session.renewing {
            session.renewing = true;
            vault.write(&profile.credential, &session)?;
        }
        let mut renew = || -> Result<_> {
            let renewed = renew(cx, &client, &session.secret, &user.id, &organization.id);
            // Nothing uses what could not be checked, but its refresh token is the one to send next.
            if let Err(Refusal::Unchecked(_, Some(newest))) = &renewed {
                session.secret.clone_from(newest);
                vault.write(&profile.credential, &session)?;
            }
            Ok(renewed)
        };
        let mut renewed = renew()?;
        if renewed.as_ref().is_err_and(Refusal::transient) {
            sleep(cx.pause(1));
            renewed = renew()?;
        }
        match renewed {
            Ok(tokens) => {
                session.access.retain(|_, access| access.expires_at > now());
                session.access.insert(organization.id.clone(), tokens.access.clone());
                let (secret, session_id) = (tokens.refresh_token, Some(tokens.session_id));
                let session = Secret { secret, session_id, renewing: false, access: session.access };
                vault.write(&profile.credential, &session)?;
                Ok(tokens.access.token)
            }
            // It stays marked with its refresh token, and the next command sends it again.
            Err(refusal) if refusal.transient() => Err(Failure::new(
                Reason::NetworkError,
                "Couldn't renew the session with WorkOS right now. It is kept; run the command again.",
            )
            .row("Cause", refusal.to_string())
            .data("cause", json!(refusal.to_string()))
            .retryable(true)),
            // Only this organization asks for more: the session goes on in the others.
            Err(refusal) if refusal.code().is_some_and(|code| OWN_SIGN_IN.contains(&code)) => {
                vault.write(&profile.credential, &Secret { renewing: false, ..session })?;
                let message = format!("{} asks for a sign-in of its own.", organization.label());
                Err(again(message, ["login", "--organization", &organization.id]))
            }
            // WorkOS's refusal is final: of the session, or only of this organization.
            Err(refusal) => {
                let whole = refusal.code() == Some("invalid_grant");
                Config::change(cx, |config| {
                    let shares = |(other, it): &(&String, &mut Profile)| {
                        *other == name || whole && it.credential == profile.credential
                    };
                    config.profiles.iter_mut().filter(shares).for_each(|(_, profile)| profile.expired = true);
                    Ok(())
                })?;
                Err(ended("Your login expired."))
            }
        }
    })
}

// ------------------------------------------------------------------------------------------------- machines

/// Whether an authorization server may receive an application's secret.
fn is_authority(server: &str) -> bool {
    let hosted = server.strip_prefix("https://").and_then(|host| host.strip_suffix(".authkit.app"));
    let label = |name: &str| !name.is_empty() && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
    server == AUTHORITY || hosted.is_some_and(label)
}

/// Where an environment's applications exchange their secret for a token: the authorization server its API names.
pub fn token_endpoint(cx: &Context, api: &str) -> Result<String> {
    let resource = published(cx, api, RESOURCE_METADATA)?;
    let servers =
        resource["authorization_servers"].as_array().into_iter().flatten().filter_map(Value::as_str);
    let server = servers.map(|server| server.trim_end_matches('/')).find(|server| is_authority(server));
    server.map(|server| format!("{server}/oauth2/token")).ok_or_else(|| {
        Failure::new(Reason::LoginFailed, format!("{api} names no WorkOS server for applications."))
    })
}

/// An application's token and the organization it is of, by OAuth 2.0 client credentials
/// (https://workos.com/docs/authkit/connect/m2m). Its claims are only read: they come from WorkOS itself over TLS,
/// and the API is who trusts them.
pub fn machine_token(cx: &Context, endpoint: &str, id: &str, secret: &str) -> Result<(Access, String)> {
    let form = [("grant_type", "client_credentials"), ("client_id", id), ("client_secret", secret)];
    let answer = post(cx, endpoint, &form).map_err(|refusal| match refusal {
        Refusal::Answered(400 | 401 | 403, _) => {
            Failure::new(Reason::InvalidCredential, "WorkOS refused the application.")
                .needs_person()
                .row("Fix", "Check its id and its secret, and that it is of this environment.")
        }
        refusal => refusal.into(),
    })?;
    let unread = || Failure::new(Reason::LoginFailed, "WorkOS answered without a token of an organization.");
    let token = answer["access_token"].as_str().filter(|token| !token.is_empty()).ok_or_else(unread)?;
    let claims = token.split('.').nth(1).and_then(|claims| URL_SAFE_NO_PAD.decode(claims).ok());
    let claims: Value = claims.and_then(|claims| serde_json::from_slice(&claims).ok()).unwrap_or_default();
    let organization = claims["org_id"].as_str().filter(|id| is_organization(id)).ok_or_else(unread)?;
    let seconds = answer["expires_in"].as_i64().unwrap_or(300);
    Ok((Access { token: token.into(), expires_at: now() + seconds * 1000 }, organization.into()))
}
