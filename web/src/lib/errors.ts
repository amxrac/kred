import {
  BaseError,
  ContractFunctionRevertedError,
  UserRejectedRequestError,
  toFunctionSelector,
  WaitForTransactionReceiptTimeoutError,
  UnauthorizedProviderError,
} from "viem";

const CONTRACT_ERRORS: Record<string, string> = {
  StakeTooLow: "Minimum stake is 1 USDC.",
  MarketFull:
    "This market has 20 open wagers. Finalize expired ones or pick another market.",
  InvalidTarget: "Enter a target above 0.",
  InvalidSide: "Pick a side: Yes or No.",
  InvalidInvitee: "You can't invite yourself.",
  UnknownMarket: "Unknown market.",
  AfterLock: "Joining is closed. This wager has locked.",
  AlreadyJoined: "You've already joined this wager.",
  SeatTaken: "Someone already took the other seat.",
  NotInvited: "Only the invited address can join.",
  StakeMismatch: "1v1 stakes must match the creator's.",
  WrongSide: "In 1v1 you must take the opposite side.",
  NotGroup: "Only group wagers allow adding stake.",
  NotJoined: "You're not in this wager.",
  NotOpen: "This wager is already finished.",
  BeforeLock: "Not locked yet.",
  BeforeDeadline: "The deadline hasn't passed yet.",
  NotSettled: "Not settled yet.",
  NotWinner: "Your side didn't win.",
  AlreadyClaimed: "Already claimed.",
  NotRefundable: "This wager isn't refundable.",
  ZeroAddress: "Address can't be empty.",
  CooldownActive:
    "The price was changed less than 30 seconds ago. Try again shortly.",
  InvalidPrice: "Enter a price above 0.",
};

const ERC20_ERRORS: Record<string, string> = {
  [toFunctionSelector("ERC20InsufficientAllowance(address,uint256,uint256)")]:
    "Not enough USDC approved.",
  [toFunctionSelector("ERC20InsufficientBalance(address,uint256,uint256)")]:
    "Not enough USDC.",
};

export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.name === "ProviderNotFoundError") {
    return "No EVM browser wallet found. Use MetaMask on Chrome.";
  }

  if (error instanceof TypeError && error.message.includes("getChainId")) {
    return "Wallet connection went stale. Disconnect and reconnect your wallet.";
  }

  if (error instanceof BaseError) {
    if (error.walk((e) => e instanceof UnauthorizedProviderError)) {
      return "Your wallet hasn't authorized this site. Reconnect your wallet and try again.";
    }

    if (error.walk((e) => e instanceof UserRejectedRequestError)) {
      return "You rejected the request in your wallet.";
    }

    if (error.walk((e) => e instanceof WaitForTransactionReceiptTimeoutError)) {
      return "Not confirmed after 2 minutes. Check BaseScan for the final result.";
    }

    const reverted = error.walk(
      (e) => e instanceof ContractFunctionRevertedError,
    );
    if (reverted instanceof ContractFunctionRevertedError) {
      const name = reverted.data?.errorName;
      if (name && name in CONTRACT_ERRORS) return CONTRACT_ERRORS[name];

      const selector = reverted.raw?.slice(0, 10).toLowerCase();
      if (selector && selector in ERC20_ERRORS) return ERC20_ERRORS[selector];
    }

    return error.shortMessage;
  }
  if (error instanceof Error) return error.message;
  return "Something went wrong.";
}
