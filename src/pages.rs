//! The site-wide privacy and terms pages, and the contact address filled into them.

use crate::VERSION;

/// Shown where the address would be; it has to read naturally after "email".
const NO_CONTACT: &str = "whoever runs this copy (no contact address has been set up for it)";

/// An address checked to be safe to put in HTML and in a `mailto:` link.
#[derive(Debug)]
pub struct ContactEmail(String);

impl ContactEmail {
    /// Blank means none. Only a plain `name@example.com` is accepted, so nothing in it
    /// needs escaping.
    pub fn parse(value: &str) -> Result<Option<Self>, &'static str> {
        let value = value.trim();
        if value.is_empty() {
            return Ok(None);
        }
        let made_of = |text: &str, extra: &str| {
            !text.is_empty()
                && text
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || extra.contains(c))
        };
        let valid = value.len() <= 254
            && value.split_once('@').is_some_and(|(name, domain)| {
                made_of(name, "._+-")
                    && domain.contains('.')
                    && domain.split('.').all(|label| made_of(label, "-"))
            });
        if valid {
            Ok(Some(Self(value.to_owned())))
        } else {
            Err("CONTACT_EMAIL must be a plain address such as name@example.com")
        }
    }
}

/// Fills in the version and contact address of a page.
pub fn render(template: &str, contact: Option<&ContactEmail>) -> String {
    let contact = match contact {
        Some(ContactEmail(email)) => format!(r#"<a href="mailto:{email}">{email}</a>"#),
        None => NO_CONTACT.to_owned(),
    };
    template
        .replace("{{version}}", VERSION)
        .replace("{{contact}}", &contact)
}
