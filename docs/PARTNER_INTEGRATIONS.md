# Hackathon integrations

## Hedera Smartest DeFi Agent

The $7,000 track requires an AI agent deciding on and executing a DeFi action on Hedera, a public setup and architecture README, and a demo video of five minutes or less. The intended action is partial repayment of the borrower's test kUSDC loan. The testnet relay returned 296 and the Foundry deployment simulation completed on a fork of that network. A live receipt and model-selected action on Hedera are still required. HCS logging is deferred until that flow is confirmed. [ETHGlobal prize requirements](https://ethglobal.com/events/agenticmarkets/prizes)

## ParticleCS / Bloxchain

The prize requires the current public SDK and contracts, an officially supported deployment, a governed Account, and evidence of both a permitted and a rejected transaction. It also asks entrants for a 2–4 minute demo, repository feedback and the sponsor feedback form. [ETHGlobal prize requirements](https://ethglobal.com/events/agenticmarkets/prizes)

The SDK resolves its official factory from the chain ID. The official catalog reviewed for this implementation lists Sepolia and other networks and has no Hedera testnet entry for chain 296. Deploying a private copy would not meet the published official-address requirement. A second-chain demonstration would need its own loan, governed Account and two verifiable outcomes. Sentinel therefore targets Hedera alone. [Official address catalog](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/official-deployed-addresses.json) · [Particle CS developer guide](https://particlecs.com/developers/)

The allowed and over-limit paths exercised locally are enforced by Sentinel.sol. They provide evidence for Karma's application-level grants. No Bloxchain account-level integration or qualification is claimed.
