//! Requests over HTTPS: never redirected, bounded in time, and clear about what a failure means.

use std::{
    fs,
    io::{Cursor, ErrorKind, Read},
    sync::Arc,
    time::Duration,
};

use ureq::{
    Agent, AsSendBody, Body, Error,
    config::Config,
    http,
    tls::{Certificate, PemItem, RootCerts, TlsConfig, parse_pem},
    unversioned::{
        resolver::{DefaultResolver, ResolvedSocketAddrs, Resolver},
        transport::{ConnectionDetails, Connector, DefaultConnector, NextTimeout, Transport},
    },
};

use crate::failure::cause;

/// Long enough for the API's slowest answer: its edge gives up on one before this.
pub const PATIENCE: Duration = Duration::from_secs(120);

pub struct Request {
    pub method: String,
    pub url: String,
    pub headers: Vec<(String, String)>,
    pub body: Option<Vec<u8>>,
    /// How long to wait for the answer to start.
    pub patience: Duration,
    /// Whether its answer is a file, which is read as it is saved. Any other has not arrived until it is whole.
    pub download: bool,
}

pub struct Response {
    pub status: u16,
    pub headers: Vec<(String, String)>,
    pub body: Box<dyn Read>,
}

impl Response {
    pub fn header(&self, name: &str) -> Option<&str> {
        self.headers.iter().find(|(key, _)| key.eq_ignore_ascii_case(name)).map(|(_, value)| value.as_str())
    }

    pub fn ok(&self) -> bool {
        (200..300).contains(&self.status)
    }

    /// Itself once all of it arrived. One that stops halfway is as lost as one that never came, unless its status
    /// already says that it was refused.
    pub fn whole(mut self) -> Result<Self, Lost> {
        let mut bytes = Vec::new();
        match self.body.read_to_end(&mut bytes) {
            Err(error) if self.ok() => Err(lost(error.into())),
            _ => Ok(Self { body: Box::new(Cursor::new(bytes)), ..self }),
        }
    }

    pub fn bytes(mut self) -> std::io::Result<Vec<u8>> {
        let mut bytes = Vec::new();
        self.body.read_to_end(&mut bytes)?;
        Ok(bytes)
    }
}

/// A request with no answer.
#[derive(Debug, Clone)]
pub enum Lost {
    /// It never left, so the server did nothing.
    Unsent(String),
    /// It may have arrived: the server may have acted on it.
    Unknown(String),
    TimedOut,
}

impl std::fmt::Display for Lost {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Unsent(cause) | Self::Unknown(cause) => f.write_str(cause),
            Self::TimedOut => f.write_str("It took too long to answer"),
        }
    }
}

pub trait Http {
    fn send(&self, request: &Request) -> Result<Response, Lost>;
}

/// Finds the server or connects to it. Whatever stops that is an `Error::Other`, which `ureq` itself never
/// gives: no request leaves before the secure connection stands, so nothing was sent.
#[derive(Debug)]
struct Reaching<T>(T);

impl Resolver for Reaching<DefaultResolver> {
    fn resolve(
        &self,
        uri: &http::Uri,
        config: &Config,
        timeout: NextTimeout,
    ) -> Result<ResolvedSocketAddrs, Error> {
        self.0.resolve(uri, config, timeout).map_err(|error| match error {
            // The server's name, or that of the proxy.
            Error::Io(_) | Error::HostNotFound => {
                let host = uri.host().unwrap_or_default();
                Error::Other(format!("The address of {host} could not be found").into())
            }
            error => unsent(error),
        })
    }
}

impl Connector for Reaching<DefaultConnector> {
    type Out = Box<dyn Transport>;

    fn connect(&self, details: &ConnectionDetails, chained: Option<()>) -> Result<Option<Self::Out>, Error> {
        self.0.connect(details, chained).map_err(unsent)
    }
}

/// What stopped a connection, for a person.
fn unsent(error: Error) -> Error {
    let said = match error {
        // The proxy's address could not be found, or the connection to it failed.
        Error::Other(_) => return error,
        Error::Timeout(_) => "The connection took too long".into(),
        Error::ConnectProxyFailed(cause) => format!("The proxy refused the connection: {cause}"),
        Error::Io(io) if io.kind() == ErrorKind::ConnectionRefused => "The connection was refused".into(),
        Error::Io(io) if io.to_string().ends_with("certificate: UnknownIssuer") => {
            "Its certificate is not trusted. If your network inspects HTTPS, name the PEM file of its \
             authority in SSL_CERT_FILE"
                .into()
        }
        Error::Io(io) => format!("The connection failed: {}", cause(&io)),
        error => format!("The connection failed: {error}"),
    };
    Error::Other(said.into())
}

/// Where `ureq` looks for a proxy, in its order.
const PROXIES: [&str; 6] =
    ["ALL_PROXY", "all_proxy", "HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy"];

/// The variable that names a proxy when `ureq` can read none of them, and so connects without one.
pub fn unread_proxy<'a>(variable: impl Fn(&str) -> Option<&'a str>) -> Option<&'static str> {
    let named = || PROXIES.into_iter().filter_map(|name| Some((name, variable(name)?)));
    match named().any(|(_, address)| ureq::Proxy::new(address).is_ok()) {
        true => None,
        false => named().next().map(|(name, _)| name),
    }
}

/// The authorities of a PEM file, which may be none.
fn authorities(pem: &[u8]) -> Vec<Certificate<'static>> {
    let read = parse_pem(pem).filter_map(Result::ok).filter_map(|item| match item {
        PemItem::Certificate(certificate) => Some(certificate.to_owned()),
        _ => None,
    });
    read.collect()
}

/// Why the PEM file that SSL_CERT_FILE names gives no authority.
pub fn unread_authorities(path: &str) -> Option<String> {
    match fs::read(path) {
        Err(error) => Some(format!("Couldn't read {path}: {}.", cause(&error))),
        Ok(pem) => authorities(&pem).is_empty().then(|| format!("{path} holds no certificate in PEM.")),
    }
}

/// The network. It honors HTTPS_PROXY and NO_PROXY, and trusts Mozilla's authorities and those of the PEM
/// file SSL_CERT_FILE names, as an office's inspecting proxy needs.
pub struct Network(Agent);

impl Network {
    pub fn new(version: &str) -> Self {
        let pem = std::env::var_os("SSL_CERT_FILE").and_then(|path| fs::read(path).ok()).unwrap_or_default();
        let mozilla =
            webpki_root_certs::TLS_SERVER_ROOT_CERTS.iter().map(|der| Certificate::from_der(der).to_owned());
        let roots = RootCerts::Specific(Arc::new(mozilla.chain(authorities(&pem)).collect()));
        let seconds = |count| Some(Duration::from_secs(count));
        let config = Config::builder()
            .https_only(true)
            .http_status_as_error(false)
            .max_redirects(0)
            .max_redirects_will_error(false)
            .user_agent(format!("arbol-cli/{version}"))
            .timeout_resolve(seconds(10))
            .timeout_connect(seconds(10))
            .timeout_per_write(seconds(60))
            .tls_config(TlsConfig::builder().root_certs(roots).build())
            .build();
        Self(Agent::with_parts(
            config,
            Reaching(DefaultConnector::default()),
            Reaching(DefaultResolver::default()),
        ))
    }

    fn exchange(
        &self,
        request: http::request::Builder,
        body: impl AsSendBody,
        patience: Duration,
    ) -> Result<http::Response<Body>, Lost> {
        let request = request.body(body).map_err(|error| Lost::Unsent(error.to_string()))?;
        let request = self.0.configure_request(request).timeout_recv_response(Some(patience));
        self.0.run(request.timeout_per_read(Some(patience)).build()).map_err(lost)
    }
}

impl Http for Network {
    fn send(&self, request: &Request) -> Result<Response, Lost> {
        let base = http::Request::builder().method(request.method.as_str()).uri(&request.url);
        let base = request.headers.iter().fold(base, |base, (name, value)| base.header(name, value));
        let response = match &request.body {
            Some(bytes) => self.exchange(base, bytes.as_slice(), request.patience),
            None => self.exchange(base, (), request.patience),
        }?;
        let (parts, body) = response.into_parts();
        let headers = parts.headers.iter().map(|(name, value)| {
            (name.as_str().to_string(), String::from_utf8_lossy(value.as_bytes()).into_owned())
        });
        Ok(Response {
            status: parts.status.as_u16(),
            headers: headers.collect(),
            body: Box::new(body.into_reader()),
        })
    }
}

fn lost(error: Error) -> Lost {
    match error {
        // Only `Reaching` gives one.
        Error::Other(cause) => Lost::Unsent(cause.to_string()),
        Error::Timeout(_) => Lost::TimedOut,
        Error::BadUri(_) | Error::Http(_) | Error::RequireHttpsOnly(_) => Lost::Unsent(error.to_string()),
        Error::Io(io) => Lost::Unknown(cause(&io)),
        other => Lost::Unknown(other.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use std::net::TcpListener;

    use super::*;

    #[test]
    fn what_fails_before_the_secure_connection_stands_was_not_sent() {
        let listener = || {
            let listener = TcpListener::bind("127.0.0.1:0").unwrap();
            let address = listener.local_addr().unwrap().to_string();
            (listener, address)
        };
        let (_silent, never_answers) = listener();
        let (server, hangs_up) = listener();
        std::thread::spawn(move || server.incoming().for_each(drop));
        let refuses = listener().1;
        for address in [never_answers, hangs_up, refuses, "nowhere.invalid".into()] {
            let request = Request {
                method: "DELETE".into(),
                url: format!("https://{address}/"),
                headers: vec![],
                body: None,
                patience: Duration::from_secs(1),
                download: false,
            };
            let answer = Network::new("dev").send(&request).map(|response| response.status);
            assert!(matches!(answer, Err(Lost::Unsent(_))), "{address}: {answer:?}");
        }
    }
}
