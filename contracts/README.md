# Contracts

Hardhat 3 project (based on zama-ai/fhevm-hardhat-template, BSD-3-Clause-Clear, see LICENSE-fhevm-hardhat-template).

- contracts/ConfidentialUSDMock.sol: cUSDm confidential test stablecoin (ERC-7984-style)
- contracts/DugaConfidentialMarket.sol: encrypted parimutuel prediction market
- contracts/OpenFourGraduationResolver.sol: permissionless resolver for four.meme/OpenFour graduation markets, plus MockOpenFourToken (simulated)

    npm install && npx hardhat test
