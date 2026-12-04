export const EXPLORER = "https://sepolia.basescan.org";
export const REACTSCAN = "https://lasna.reactscan.net";
export const ETH_FAUCET = "https://faucet.quicknode.com/base";
export const REPO_URL = "https://github.com/amxrac/kred";

export const txUrl = (hash: string) => `${EXPLORER}/tx/${hash}`;
export const addressUrl = (address: string) => `${EXPLORER}/address/${address}`;
export const reactscanAddressUrl = (a: string) => `${REACTSCAN}/address/${a}`;
