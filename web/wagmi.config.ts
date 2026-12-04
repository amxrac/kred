import { defineConfig } from "@wagmi/cli";
import { foundry } from "@wagmi/cli/plugins";

export default defineConfig({
  out: "src/generated.ts",
  plugins: [
    foundry({
      project: "../contracts",
      include: [
        "Kred.sol/**",
        "KredReactive.sol/**",
        "MockFeed.sol/**",
        "MockToken.sol/**",
      ],
    }),
  ],
});
