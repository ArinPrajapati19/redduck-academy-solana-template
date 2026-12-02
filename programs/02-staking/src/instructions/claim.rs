use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token_2022::Token2022;
use anchor_spl::token_interface::{mint_to, Mint, MintTo, TokenAccount};

use crate::constants::{CONFIG_SEED, LOCK_DURATION_SECONDS, STAKE_SEED};
use crate::error::StakingError;
use crate::state::{Config, StakePosition};

#[derive(Accounts)]
#[instruction(index: u64)]
pub struct Claim<'info> {
    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = vrddk_mint,
    )]
    pub config: Account<'info, Config>,

    #[account(
        mut,
        seeds = [
            STAKE_SEED,
            user.key().as_ref(),
            &index.to_le_bytes(),
        ],
        bump,
    )]
    pub stake_position: Account<'info, StakePosition>,

    #[account(mut)]
    pub vrddk_mint: InterfaceAccount<'info, Mint>,

    #[account(
        init_if_needed,
        payer = user,
        associated_token::mint = vrddk_mint,
        associated_token::authority = user,
        associated_token::token_program = token_2022_program,
    )]
    pub user_vrddk_ata: InterfaceAccount<'info, TokenAccount>,

    #[account(mut)]
    pub user: Signer<'info>,

    pub token_2022_program: Program<'info, Token2022>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

pub fn claim(ctx: Context<Claim>, _index: u64) -> Result<()> {
    let pos = &mut ctx.accounts.stake_position;
    require!(!pos.claimed, StakingError::AlreadyClaimed);

    let now = Clock::get()?.unix_timestamp;
    let unlock_time = pos
        .staked_at
        .checked_add(LOCK_DURATION_SECONDS)
        .ok_or(StakingError::Overflow)?;
    require!(now >= unlock_time, StakingError::StillLocked);

    pos.claimed = true;

    let signer_seeds: &[&[&[u8]]] = &[&[CONFIG_SEED, &[ctx.accounts.config.bump]]];
    let cpi_ctx = CpiContext::new_with_signer(
        ctx.accounts.token_2022_program.to_account_info(),
        MintTo {
            mint: ctx.accounts.vrddk_mint.to_account_info(),
            to: ctx.accounts.user_vrddk_ata.to_account_info(),
            authority: ctx.accounts.config.to_account_info(),
        },
        signer_seeds,
    );
    mint_to(cpi_ctx, pos.amount)?;

    Ok(())
}
