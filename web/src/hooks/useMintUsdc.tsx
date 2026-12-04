import { parseUnits } from "viem";
import { useConnection } from "wagmi";
import { baseSepolia } from "wagmi/chains";
import { simulateContract, writeContract } from "wagmi/actions";
import { addresses } from "../config/addresses";
import { txUrl } from "../config/links";
import { mockTokenAbi } from "../generated";
import { USDC_DECIMALS } from "../lib/format";
import { config } from "../wagmi";
import { useToast } from "./useToast";
import { useTx } from "./useTx";

const MINT_AMOUNT = parseUnits("1000", USDC_DECIMALS);

export function useMintUsdc() {
  const { address } = useConnection();
  const tx = useTx();
  const toast = useToast();

  async function mint() {
    if (!address) {
      toast("Connect a wallet first.");
      return;
    }
    const result = await tx.run(async () => {
      const { request } = await simulateContract(config, {
        address: addresses.usdc,
        abi: mockTokenAbi,
        functionName: "mint",
        args: [address, MINT_AMOUNT],
        chainId: baseSepolia.id,
      });
      return writeContract(config, request);
    });

    if (result.ok) {
      toast(
        <>
          Minted 1,000 USDC.{" "}
          <a href={txUrl(result.hash)} target="_blank" rel="noreferrer">
            View on BaseScan
          </a>
        </>,
        5000,
      );
    } else {
      toast(result.message, result.rejected ? 2200 : 5000);
    }
  }

  return { mint, status: tx.status, isBusy: tx.isBusy };
}
