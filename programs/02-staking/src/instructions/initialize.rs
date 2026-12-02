use anchor_lang::prelude::*;
use anchor_spl::token::Token;
use anchor_spl::token_2022::Token2022;
use anchor_spl::token_interface::{Mint, TokenAccount};

use crate::constants::{CONFIG_SEED, VAULT_SEED};
use crate::state::Config;

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(
        init,
        payer = payer,
        space = 8 + Config::INIT_SPACE,
        seeds = [CONFIG_SEED],
        bump,
    )]
    pub config: Account<'info, Config>,

    #[account(
        init,
        payer = payer,
        token::mint = rddk_mint,
        token::authority = config,
        token::token_program = token_program,
        seeds = [VAULT_SEED],
        bump,
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,

    pub rddk_mint: InterfaceAccount<'info, Mint>,

    pub vrddk_mint: InterfaceAccount<'info, Mint>,

    #[account(mut)]
    pub payer: Signer<'info>,

    pub token_program: Program<'info, Token>,
    pub token_2022_program: Program<'info, Token2022>,
    pub system_program: Program<'info, System>,
}

pub fn initialize(ctx: Context<Initialize>) -> Result<()> {
    let config = &mut ctx.accounts.config;
    config.rddk_mint = ctx.accounts.rddk_mint.key();
    config.vrddk_mint = ctx.accounts.vrddk_mint.key();
    config.bump = ctx.bumps.config;
    Ok(())
}
