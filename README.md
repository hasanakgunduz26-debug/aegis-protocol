# Aegis

**The trust &amp; insurance layer for AI-agent payments — on Arc.**

Circle's Agent Stack lets agents *pay* each other — wallets, spending policies, nanopayments, x402. Aegis answers the next question: **what happens when a paid agent underdelivers?**

A service provider posts a USDC **bond**. A buyer agent attaches a low-cost SLA **coverage** to a job. If the provider breaches its SLA (downtime, bad data, missed latency), the claim is verified and **paid out automatically from the bond**, and the provider's on-chain **reputation** adjusts. Collateral is always USDC. Aegis is **complementary to Circle's stack, not competitive** — it is the recourse and risk-pricing primitive the agent economy is missing.

> **Status — Milestone 1 complete.** Smart contracts written and **tested (8/8 passing)**, an interactive economic model, and a working prototype. Live on Arc testnet is next.

---

## How it works

1. **Bond** — a provider deposits USDC into `BondVault`. Max live coverage = `bond × leverage` (10× in this build), so every commitment is collateral-backed.
2. **Coverage** — a buyer opens a coverage on a job and pays a small premium. The service payment itself rides Circle's rail (x402 / Nanopayments); the premium flows to the protocol pool/treasury.
3. **Verify** — objective SLA outcomes (uptime, response-integrity, latency) are attested. MVP uses a single designated attester + an **optimistic challenge window** (an arbiter can veto a bad verdict). v2 decentralizes this.
4. **Claim** — on a verified breach, after the window, the claim is **paid out of the provider's bond** to the buyer, automatically.
5. **Reputation** — a running on-chain score (successes vs. weighted claims) lets buyers price-discriminate and lets the protocol tune leverage/premiums per provider.
6. **Reinsurance pool (v2)** — premiums capitalize a shared pool that backstops correlated tail risk, sized with a single-factor Vasicek model.

## Contracts (`/contracts`)

| Contract | Role |
|---|---|
| `BondVault.sol` | USDC bonds; coverage capped at `bond × leverage`; lock/release; `slash`; cooldown withdrawals |
| `CoverageManager.sol` | open/close coverage; lock bond; collect premium; record success |
| `ClaimManager.sol` | optimistic, attester-verified claims; challenge window; finalize → slash → payout |
| `ReputationRegistry.sol` | success/claim counters; basis-point score |
| `AttesterVerifier.sol` | verifies the designated attester's signed breach attestation |
| `Common.sol`, `Interfaces.sol` | shared primitives (IERC20, Ownable, ReentrancyGuard, SafeTransfer) and interfaces |

Solidity `^0.8.24`, compiled with solc 0.8.26 (`evmVersion: shanghai`), **0 errors / 0 warnings**.

## Run the tests

```bash
npm install
npm test
```

This compiles the contracts and runs the full suite against a real in-process EVM (ganache + ethers). Expected output: **`8 passed, 0 failed`**, covering: bond deposit + capacity, happy-path settlement, claim → challenge window → payout + reputation, invalid-evidence rejection, leverage-cap enforcement, arbiter veto, unauthorized-claim rejection, and withdrawal cooldown.

> Compiled targeting `shanghai` because solc 0.8.26 defaults to `cancun` and emits the `MCOPY` opcode, which many local EVMs don't yet support. Shanghai bytecode runs forward-compatibly on Arc.

## Deploy &amp; wiring order

1. `ReputationRegistry(owner)`
2. `BondVault(owner, usdc, leverageK, withdrawCooldown)`
3. `CoverageManager(owner, usdc)`
4. `ClaimManager(owner, challengeWindow)`
5. `AttesterVerifier(owner, attester)`
6. Wire:
   - `bondVault.setManagers(coverageManager, claimManager)`
   - `coverageManager.configure(bondVault, reputation, treasury, claimManager)`
   - `claimManager.configure(attesterVerifier, bondVault, reputation, coverageManager, arbiter)`
   - `reputation.setWriter(coverageManager, true)` and `reputation.setWriter(claimManager, true)`

Attester signature (off-chain): EIP-191 digest of `keccak256(coverageId, provider, breach, nonce, verifier, chainid)`.

## Repository layout

```
contracts/   core protocol (7 Solidity files)
test/        full test suite (test.js) + MockUSDC.sol
demo/        interactive prototype (React component)
model/       interactive economic model (React component)
docs/        architecture spec
```

## Roadmap

- **M1 ✅** Core protocol — contracts + 8/8 tests + economic model + prototype
- **M2** Live on Arc testnet — deploy + verify, Aegis SDK (TypeScript), attester service, two demo agents
- **M3** Pilot &amp; dashboard — onboard 3–5 bonded providers, public dashboard, EAS/ERC-8004-readable reputation
- **M4** Audit &amp; mainnet — third-party security audit, OpenZeppelin hardening, reinsurance pool v2

## Team

- **Hasan Akgündüz** — Founder · [@kahincryptocu](https://x.com/kahincryptocu)
- **Miguel "Mike" Palancia** — Advisor · Qtum Co-Founder, former VeChain CTO
- **Remzi Binar** — Lead Engineer · Co-Founder, Norbi

## Security &amp; status

This is an early-stage protocol. The MVP uses minimal, self-contained primitives for clarity; **before any mainnet deployment** the contracts will be migrated to audited OpenZeppelin libraries (Ownable2Step, ReentrancyGuard, SafeERC20) and pass a third-party security audit (M4). **Not for production use until audited.**

## License

MIT — see [LICENSE](LICENSE).
