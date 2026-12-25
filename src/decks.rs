/// Built-in word lists from `public/onmyhead/decks.json`, compiled into the binary and served
/// as they are. The tests below check them, so a malformed file never gets released.
pub const JSON: &str = include_str!("../public/onmyhead/decks.json");

#[cfg(test)]
mod tests {
    use super::JSON;
    use serde::Deserialize;
    use std::collections::HashSet;

    #[derive(Deserialize)]
    struct Deck {
        id: String,
        name: String,
        words: Vec<String>,
    }

    #[test]
    fn builtin_decks_are_well_formed() {
        let decks: Vec<Deck> =
            serde_json::from_str(JSON).expect("public/onmyhead/decks.json must be valid");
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
