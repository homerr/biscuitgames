use serde::{Deserialize, Serialize};

/// Built-in word lists live in `data/decks.json` and are compiled into the
/// binary, so there is nothing to locate at runtime.
const BUILTIN_DECKS_JSON: &str = include_str!("../data/decks.json");

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Deck {
    pub id: String,
    pub name: String,
    pub words: Vec<String>,
}

/// Parse the embedded decks. Panics only if `data/decks.json` is malformed;
/// the unit tests catch that during `cargo test`.
pub fn builtin() -> Vec<Deck> {
    serde_json::from_str(BUILTIN_DECKS_JSON).expect("data/decks.json must be valid")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn builtin_decks_are_well_formed() {
        let decks = builtin();
        assert!(!decks.is_empty());

        let mut ids = HashSet::new();
        let mut seen_words = HashSet::new();
        for deck in &decks {
            assert!(ids.insert(&deck.id), "duplicate deck id {}", deck.id);
            assert!(!deck.name.trim().is_empty());
            assert!(deck.words.len() >= 90, "{} needs enough words", deck.id);

            for word in &deck.words {
                assert!(!word.is_empty(), "{} has an empty word", deck.id);
                assert_eq!(word, word.trim(), "untrimmed word in {}", deck.id);
                assert!(
                    word.split_whitespace().count() <= 5,
                    "{word:?} in {} is longer than 5 words",
                    deck.id
                );
                assert!(
                    word.starts_with(char::is_uppercase)
                        && word
                            .chars()
                            .all(|c| c.is_alphabetic() || matches!(c, ' ' | '-' | '\'')),
                    "{word:?} in {} breaks the formatting rules",
                    deck.id
                );
                assert!(
                    seen_words.insert(word.to_lowercase()),
                    "duplicate word {word:?} (in or across decks; saw in {})",
                    deck.id
                );
            }
        }
    }
}
