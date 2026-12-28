//! Reads the web pages a user points at. The URL comes from outside, so only public addresses are reachable: a page must
//! never make the API read its own network.

use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};

use laravel::http::client::Client;
use laravel::http::client::reqwest::dns::{Addrs, Name, Resolve, Resolving};
use laravel::http::client::reqwest::redirect;
use laravel::prelude::*;
use laravel::stream::TryStreamExt;
use thiserror::Error;
use tokio::sync::{mpsc, oneshot};
use url::{Host, Url};

const MAX_REDIRECTS: usize = 5;
const MAX_BYTES: usize = 15 * 1024 * 1024;
/// Challenge pages are short; a real page may mention a captcha somewhere in its scripts.
const CHALLENGE_MAX_BYTES: usize = 60_000;

#[derive(Debug, Error)]
pub enum PageError {
    #[error("O endereço não é válido: use um link completo, começando com https://.")]
    InvalidUrl,
    #[error("Esse endereço não é público, então não pode ser lido.")]
    PrivateAddress,
    /// The site refuses automated readers. That's its call to make: the user can still bring the content themselves.
    #[error("O site {0} não permite leitura automática.")]
    Blocked(String),
    #[error("A página não existe ou saiu do ar (erro {0}).")]
    Status(u16),
    #[error("A página é grande demais para importar.")]
    TooLarge,
    #[error("Não foi possível abrir a página: {0}")]
    Unreachable(String),
}

#[derive(Debug)]
pub struct Page {
    pub url: Url,
    pub content_type: String,
    pub bytes: Vec<u8>,
}

#[derive(Clone)]
pub struct PageReader {
    http: Client,
}

impl PageReader {
    pub fn new() -> Self {
        let http = Client::new()
            .timeout(25.seconds())
            .user_agent("Mozilla/5.0 (compatible; MaterialImporter/1.0)")
            .configure_transport(|transport| {
                // Redirects are followed here, one checked URL at a time, and a proxy would resolve names by itself...
                transport
                    .redirect(redirect::Policy::none())
                    .no_proxy()
                    .dns_resolver(PublicResolver)
            });

        Self { http }
    }

    pub async fn read(&self, link: &str) -> Result<Page, PageError> {
        let mut url = parse(link)?;

        for _ in 0..=MAX_REDIRECTS {
            check(&url)?;
            let response = self
                .http
                .get(url.as_str())
                .header(
                    "accept",
                    "text/html,application/xhtml+xml,application/pdf,image/*;q=0.8",
                )
                .header("accept-language", "pt-BR,pt;q=0.9,en;q=0.5")
                .stream()
                .await
                .map_err(|error| PageError::Unreachable(describe(&error)))?;
            let status = response.status().as_u16();

            if (300..400).contains(&status) {
                let location = response.header("location").ok_or(PageError::Status(status))?;
                url = url.join(location).map_err(|_| PageError::InvalidUrl)?;
                continue;
            }

            let host = url.host_str().unwrap_or_default().to_owned();
            match status {
                200..300 => {}
                401 | 403 | 407 | 429 | 503 => return Err(PageError::Blocked(host)),
                _ => return Err(PageError::Status(status)),
            }

            let content_type = response
                .header("content-type")
                .unwrap_or("text/html")
                .to_ascii_lowercase();
            let mut chunks = response.chunks();
            let mut bytes = Vec::new();
            while let Some(chunk) = chunks
                .try_next()
                .await
                .map_err(|error| PageError::Unreachable(error.to_string()))?
            {
                if bytes.len() + chunk.len() > MAX_BYTES {
                    return Err(PageError::TooLarge);
                }
                bytes.extend_from_slice(&chunk);
            }
            if content_type.contains("html") && is_challenge(&bytes) {
                return Err(PageError::Blocked(host));
            }

            return Ok(Page {
                url,
                content_type,
                bytes,
            });
        }

        Err(PageError::Unreachable("redirecionamentos demais".to_owned()))
    }
}

/// Asks for pages from outside the application's context: Strands runs tools in tasks of its own, where the HTTP client
/// can't work. The reading happens in a task that has the context, and stops when this is dropped.
pub struct PageRequests {
    queue: mpsc::Sender<(Url, oneshot::Sender<Result<Page, PageError>>)>,
}

impl PageRequests {
    pub fn to(reader: PageReader) -> Self {
        let (queue, mut requests) = mpsc::channel::<(Url, oneshot::Sender<_>)>(1);
        laravel::task::spawn(async move {
            while let Some((url, answer)) = requests.recv().await {
                let _ = answer.send(reader.read(url.as_str()).await);
            }
        });

        Self { queue }
    }

    pub async fn read(&self, url: Url) -> Result<Page, PageError> {
        let stopped = || PageError::Unreachable("a importação foi interrompida".to_owned());
        let (answer, page) = oneshot::channel();
        self.queue.send((url, answer)).await.map_err(|_| stopped())?;

        page.await.map_err(|_| stopped())?
    }
}

impl Default for PageReader {
    fn default() -> Self {
        Self::new()
    }
}

fn describe(error: &laravel::http::client::Error) -> String {
    let mut source: Option<&(dyn std::error::Error + 'static)> = Some(error);
    while let Some(cause) = source {
        if cause.is::<PrivateHost>() {
            return PrivateHost.to_string();
        }
        source = cause.source();
    }

    if error.to_string().contains("timed out") {
        "o site demorou demais para responder".to_owned()
    } else {
        "o site não respondeu".to_owned()
    }
}

/// A link as people paste it: `www.loja.com/produto` works too.
pub fn parse(link: &str) -> Result<Url, PageError> {
    let link = link.trim();
    let url = if link.contains("://") {
        Url::parse(link)
    } else {
        Url::parse(&format!("https://{link}"))
    };

    url.map_err(|_| PageError::InvalidUrl)
}

fn check(url: &Url) -> Result<(), PageError> {
    if !matches!(url.scheme(), "http" | "https") || !url.username().is_empty() || url.password().is_some() {
        return Err(PageError::InvalidUrl);
    }
    // Names are checked when they resolve; addresses never reach the resolver, so they're checked here...
    let public = match url.host() {
        Some(Host::Ipv4(ip)) => is_public(ip.into()),
        Some(Host::Ipv6(ip)) => is_public(ip.into()),
        Some(Host::Domain(name)) => name.contains('.') && !name.ends_with(".localhost") && !name.ends_with(".local"),
        None => false,
    };
    if !public || url.port().is_some() {
        return Err(PageError::PrivateAddress);
    }

    Ok(())
}

/// Whether two hosts are the same site, `www.` aside.
pub fn same_host(a: &Url, b: &Url) -> bool {
    let bare = |url: &Url| {
        url.host_str()
            .map(|host| host.trim_start_matches("www.").to_ascii_lowercase())
    };

    bare(a).is_some() && bare(a) == bare(b)
}

fn is_challenge(bytes: &[u8]) -> bool {
    if bytes.len() > CHALLENGE_MAX_BYTES {
        return false;
    }
    let text = String::from_utf8_lossy(bytes).to_ascii_lowercase();

    [
        "captcha-delivery.com",
        "cf-challenge",
        "challenge-platform",
        "_incapsula_resource",
        "px-captcha",
        "please enable js",
    ]
    .iter()
    .any(|mark| text.contains(mark))
}

fn is_public(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(ip) => is_public_v4(ip),
        IpAddr::V6(ip) => ip.to_ipv4_mapped().map_or_else(|| is_public_v6(ip), is_public_v4),
    }
}

fn is_public_v4(ip: Ipv4Addr) -> bool {
    let [a, b, c, _] = ip.octets();

    !(ip.is_private()
        || ip.is_loopback()
        || ip.is_link_local()
        || ip.is_documentation()
        || a == 0
        || a >= 224
        || (a == 100 && (64..128).contains(&b))
        || (a == 192 && b == 0 && c == 0)
        || (a == 198 && (b == 18 || b == 19)))
}

/// Only global unicast, without the ranges that wrap an IPv4 address (Teredo, 6to4) or documentation.
fn is_public_v6(ip: Ipv6Addr) -> bool {
    let [first, second, ..] = ip.segments();

    (0x2000..0x4000).contains(&first) && first != 0x2002 && !(first == 0x2001 && (second == 0 || second == 0xdb8))
}

#[derive(Debug, Error)]
#[error("esse endereço não é público")]
struct PrivateHost;

/// Resolves names to public addresses only. The connection uses the very addresses checked here, so a name can't
/// answer with a public address first and a private one later.
struct PublicResolver;

impl Resolve for PublicResolver {
    fn resolve(&self, name: Name) -> Resolving {
        Box::pin(async move {
            let found: Vec<SocketAddr> = tokio::net::lookup_host((name.as_str(), 0)).await?.collect();
            if found.is_empty() || !found.iter().all(|address| is_public(address.ip())) {
                return Err(PrivateHost.into());
            }

            Ok(Box::new(found.into_iter()) as Addrs)
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_public_addresses_are_read() {
        for link in [
            "http://127.0.0.1/",
            "http://10.0.0.4/",
            "http://192.168.0.1/",
            "http://169.254.169.254/latest/meta-data",
            "http://100.64.0.1/",
            "http://0.0.0.0/",
            "http://2130706433/",
            "http://[::1]/",
            "http://[::ffff:127.0.0.1]/",
            "http://[fd00::1]/",
            "http://[2002:7f00:1::]/",
            "http://localhost/",
            "http://impressora.local/",
            "https://loja.com:8443/",
        ] {
            let url = parse(link).unwrap_or_else(|_| panic!("{link} parses"));
            assert!(matches!(check(&url), Err(PageError::PrivateAddress)), "{link}");
        }
        for link in [
            "https://www.loja.com.br/mdf",
            "http://8.8.8.8/",
            "loja.com/produto?id=1",
        ] {
            let url = parse(link).unwrap_or_else(|_| panic!("{link} parses"));
            assert!(check(&url).is_ok(), "{link}");
        }
        for link in ["ftp://loja.com/", "file:///etc/passwd", "https://user:pw@loja.com/"] {
            let url = parse(link).unwrap_or_else(|_| panic!("{link} parses"));
            assert!(check(&url).is_err(), "{link}");
        }
    }
}
