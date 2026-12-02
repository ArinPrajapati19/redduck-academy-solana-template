import {
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
} from "@solana/web3.js";
import {
  ExtensionType,
  TOKEN_2022_PROGRAM_ID,
  createInitializeMintInstruction,
  createInitializeNonTransferableMintInstruction,
  getMintLen,
} from "@solana/spl-token";
import { ProgramTestContext } from "solana-bankrun";
import { sendIxs } from "../helpers";

/**
 * Create the vRDDK Token-2022 mint with the NonTransferable extension
 * and mint authority set to `mintAuthority` (the config PDA).
 */
export const createVrddkMint = async (
  context: ProgramTestContext,
  payer: Keypair,
  mintAuthority: PublicKey,
  decimals: number,
): Promise<PublicKey> => {
  const mint = Keypair.generate();
  const mintLen = getMintLen([ExtensionType.NonTransferable]);
  const rent = await context.banksClient.getRent();
  const lamports = Number(rent.minimumBalance(BigInt(mintLen)));

  const tx = new Transaction().add(
    SystemProgram.createAccount({
      fromPubkey: payer.publicKey,
      newAccountPubkey: mint.publicKey,
      space: mintLen,
      lamports,
      programId: TOKEN_2022_PROGRAM_ID,
    }),
    createInitializeNonTransferableMintInstruction(
      mint.publicKey,
      TOKEN_2022_PROGRAM_ID,
    ),
    createInitializeMintInstruction(
      mint.publicKey,
      decimals,
      mintAuthority,
      null,
      TOKEN_2022_PROGRAM_ID,
    ),
  );

  await sendIxs(context, [payer, mint], ...tx.instructions);
  return mint.publicKey;
};
