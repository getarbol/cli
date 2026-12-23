//! Requests over HTTPS: never redirected, bounded in time, and clear about what a failure means.

use std::{fs, io::Read, sync::Arc, time::Duration};

use ureq::{
    Agent, AsSendBody, Body, Error, Timeout,
    config::Config,
    http,
    tls::{Certificate, PemItem, RootCerts, TlsConfig, parse_pem},
};

/// Long enough for the API's slowest answer: its edge gives up on one before this.
pub const PATIENCE: Duration = Duration::from_secs(120);

pub struct Request {
    pub method: String,
    pub url: String,
    pub headers: Vec<(String, String)>,
    pub body: Option<Vec<u8>>,
    /// How long to wait for the answer to start.
    pub patience: Duration,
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

/// The network. It honors HTTPS_PROXY and NO_PROXY, and trusts Mozilla's authorities and those of the PEM
/// file SSL_CERT_FILE names, as an office's inspecting proxy needs.
pub struct Network(Agent);

impl Network {
    pub fn new(version: &str) -> Self {
        let pem = std::env::var_os("SSL_CERT_FILE").and_then(|path| fs::read(path).ok()).unwrap_or_default();
        let extra: Vec<Certificate> = parse_pem(&pem)
            .filter_map(Result::ok)
            .filter_map(|item| match item {
                PemItem::Certificate(certificate) => Some(certificate.to_owned()),
                _ => None,
            })
            .collect();
        let mozilla =
            webpki_root_certs::TLS_SERVER_ROOT_CERTS.iter().map(|der| Certificate::from_der(der).to_owned());
        let roots = RootCerts::Specific(Arc::new(mozilla.chain(extra).collect()));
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
        Self(config.into())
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
    let refused = |io: &std::io::Error| io.kind() == std::io::ErrorKind::ConnectionRefused;
    match error {
        Error::Timeout(Timeout::Resolve | Timeout::Connect) => {
            Lost::Unsent("The connection took too long".into())
        }
        Error::Timeout(_) => Lost::TimedOut,
        Error::HostNotFound => Lost::Unsent("Its address could not be found".into()),
        Error::ConnectionFailed => Lost::Unsent("The connection was refused".into()),
        Error::Io(io) if refused(&io) => Lost::Unsent("The connection was refused".into()),
        Error::ConnectProxyFailed(cause) => {
            Lost::Unsent(format!("The proxy refused the connection: {cause}"))
        }
        Error::InvalidProxyUrl => Lost::Unsent("HTTPS_PROXY is not a valid address".into()),
        Error::Tls(cause) => Lost::Unsent(format!("The secure connection failed: {cause}")),
        Error::Rustls(cause) => Lost::Unsent(format!("The secure connection failed: {cause}")),
        Error::BadUri(_) | Error::Http(_) | Error::RequireHttpsOnly(_) => Lost::Unsent(error.to_string()),
        other => Lost::Unknown(other.to_string()),
    }
}
