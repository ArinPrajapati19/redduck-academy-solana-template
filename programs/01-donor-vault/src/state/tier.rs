use anchor_lang::prelude::*;

/// Loyalty tier of a donor. The variant order is the on-chain/return encoding —
/// don't change it.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum Tier {
    None,
    Bronze,
    Silver,
    Gold,
    Platinum,
}

const SILVER_THRESHOLD: u64 = 100_000_000; // 0.1 SOL
const GOLD_THRESHOLD: u64 = 1_000_000_000; // 1 SOL
const PLATINUM_THRESHOLD: u64 = 10_000_000_000; // 10 SOL

impl Tier {
    /// Map a cumulative total (in lamports) to a loyalty tier.
    pub fn from_total(total: u64) -> Self {
        if total == 0 {
            Tier::None
        } else if total < SILVER_THRESHOLD {
            Tier::Bronze
        } else if total < GOLD_THRESHOLD {
            Tier::Silver
        } else if total < PLATINUM_THRESHOLD {
            Tier::Gold
        } else {
            Tier::Platinum
        }
    }
}
