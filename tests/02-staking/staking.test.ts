import { Keypair, PublicKey } from "@solana/web3.js";
import {
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountInstruction,
  createTransferCheckedInstruction,
  getAccount,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { assert } from "chai";

import {
  DEFAULT_DECIMALS,
  expectReverted,
  findPDA,
  getTime,
  numToHex,
  oneToken,
  sendIxs,
  timeTravel,
  toBN,
} from "../helpers";
import { setupStaking, StakingFixture } from "./fixture";

const LOCK_DURATION_SECONDS = BigInt(3 * 24 * 60 * 60);

describe("02-staking", () => {
  let env: StakingFixture;

  const userState = (user: PublicKey): PublicKey =>
    findPDA(["user", user], env.program)[0];

  const stakePosition = (user: PublicKey, index: number): PublicKey =>
    findPDA(
      ["stake", user, toBN(index).toArrayLike(Buffer, "le", 8)],
      env.program,
    )[0];

  before(async () => {
    env = await setupStaking();
  });

  it("stakes one token into a new position", async () => {
    const { context, program, payer, rddkMint, userRddkAta } = env;
    const position = stakePosition(payer.publicKey, 0);

    const stakeIx = await program.methods
      .stake(oneToken())
      .accountsPartial({
        stakePosition: position,
        userRddkAta,
        rddkMint,
        user: payer.publicKey,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .instruction();
    await sendIxs(context, [payer], stakeIx);

    const pos = await program.account.stakePosition.fetch(position);
    assert.equal(pos.amount.toString(), oneToken().toString());
    assert.isAbove(pos.stakedAt.toNumber(), 0);
    assert.isFalse(pos.claimed);

    const user = await program.account.userState.fetch(
      userState(payer.publicKey),
    );
    assert.equal(user.stakeCount.toNumber(), 1);
  });

  it("rejects claiming before the 3-day lock expires", async () => {
    const { context, program, payer, vrddkMint } = env;
    const claimIx = await program.methods
      .claim(toBN(0))
      .accountsPartial({
        vrddkMint,
        user: payer.publicKey,
      })
      .instruction();

    await expectReverted(
      { revertedWith: { message: numToHex(6001) } },
      sendIxs(context, [payer], claimIx),
    );
  });

  it("allows claiming vRDDK after 3 days have elapsed", async () => {
    const { context, program, payer, vrddkMint } = env;
    const now = await getTime(context);
    await timeTravel(context, now + LOCK_DURATION_SECONDS);

    const claimIx = await program.methods
      .claim(toBN(0))
      .accountsPartial({
        vrddkMint,
        user: payer.publicKey,
      })
      .instruction();
    await sendIxs(context, [payer], claimIx);

    const userVrddkAta = getAssociatedTokenAddressSync(
      vrddkMint,
      payer.publicKey,
      false,
      TOKEN_2022_PROGRAM_ID,
    );
    const ataInfo = await getAccount(
      context.banksClient as unknown as Parameters<typeof getAccount>[0],
      userVrddkAta,
      undefined,
      TOKEN_2022_PROGRAM_ID,
    ).catch(() => null);

    // Verify via raw account data if getAccount isn't compatible with BanksClient
    if (ataInfo) {
      assert.equal(ataInfo.amount.toString(), oneToken().toString());
    } else {
      const raw = await context.banksClient.getAccount(userVrddkAta);
      assert.isNotNull(raw);
      const amount = Buffer.from(raw!.data).readBigUInt64LE(64);
      assert.equal(amount.toString(), oneToken().toString());
    }

    const pos = await program.account.stakePosition.fetch(
      stakePosition(payer.publicKey, 0),
    );
    assert.isTrue(pos.claimed);
  });

  it("rejects double-claiming the same stake position", async () => {
    const { context, program, payer, vrddkMint } = env;
    const claimIx = await program.methods
      .claim(toBN(0))
      .accountsPartial({
        vrddkMint,
        user: payer.publicKey,
      })
      .instruction();

    await expectReverted(
      { revertedWith: { message: numToHex(6002) } },
      sendIxs(context, [payer], claimIx),
    );
  });

  it("enforces non-transferability of vRDDK", async () => {
    const { context, payer, vrddkMint } = env;
    const recipient = Keypair.generate();
    const senderAta = getAssociatedTokenAddressSync(
      vrddkMint,
      payer.publicKey,
      false,
      TOKEN_2022_PROGRAM_ID,
    );
    const recipientAta = getAssociatedTokenAddressSync(
      vrddkMint,
      recipient.publicKey,
      false,
      TOKEN_2022_PROGRAM_ID,
    );

    const createAtaIx = createAssociatedTokenAccountInstruction(
      payer.publicKey,
      recipientAta,
      recipient.publicKey,
      vrddkMint,
      TOKEN_2022_PROGRAM_ID,
    );
    const transferIx = createTransferCheckedInstruction(
      senderAta,
      vrddkMint,
      recipientAta,
      payer.publicKey,
      BigInt(1),
      DEFAULT_DECIMALS,
      [],
      TOKEN_2022_PROGRAM_ID,
    );

    await expectReverted(
      { revertedWith: { message: numToHex(0x25) } },
      sendIxs(context, [payer], createAtaIx, transferIx),
    );
  });

  it("unstakes by burning vRDDK and returning RDDK", async () => {
    const { context, program, payer, rddkMint, vrddkMint, userRddkAta } = env;
    const userVrddkAta = getAssociatedTokenAddressSync(
      vrddkMint,
      payer.publicKey,
      false,
      TOKEN_2022_PROGRAM_ID,
    );

    const beforeRddk = Buffer.from(
      (await context.banksClient.getAccount(userRddkAta))!.data,
    ).readBigUInt64LE(64);

    const unstakeIx = await program.methods
      .unstake(oneToken())
      .accountsPartial({
        rddkMint,
        vrddkMint,
        userRddkAta,
        userVrddkAta,
        user: payer.publicKey,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .instruction();
    await sendIxs(context, [payer], unstakeIx);

    const afterRddk = Buffer.from(
      (await context.banksClient.getAccount(userRddkAta))!.data,
    ).readBigUInt64LE(64);
    const afterVrddk = Buffer.from(
      (await context.banksClient.getAccount(userVrddkAta))!.data,
    ).readBigUInt64LE(64);

    assert.equal(
      (afterRddk - beforeRddk).toString(),
      oneToken().toString(),
    );
    assert.equal(afterVrddk.toString(), "0");
  });

  it("supports multiple independent stakes with separate timers", async () => {
    const { context, program, payer, rddkMint, vrddkMint, userRddkAta } = env;
    const pos1 = stakePosition(payer.publicKey, 1);

    const stakeIx = await program.methods
      .stake(oneToken().muln(5))
      .accountsPartial({
        stakePosition: pos1,
        userRddkAta,
        rddkMint,
        user: payer.publicKey,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .instruction();
    await sendIxs(context, [payer], stakeIx);

    const user = await program.account.userState.fetch(
      userState(payer.publicKey),
    );
    assert.equal(user.stakeCount.toNumber(), 2);

    // Position 1 is still locked until 3 days pass.
    const claimIx = await program.methods
      .claim(toBN(1))
      .accountsPartial({
        vrddkMint,
        user: payer.publicKey,
      })
      .instruction();
    await expectReverted(
      { revertedWith: { message: numToHex(6001) } },
      sendIxs(context, [payer], claimIx),
    );
  });
});
