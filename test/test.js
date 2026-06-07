const fs = require("fs");
const path = require("path");
const solc = require("solc");
const ganache = require("ganache");
const { ethers } = require("ethers");

// ---------- compile (src + mocks) ----------
const sources = {};
for (const dir of [path.join(__dirname, "..", "contracts"), __dirname]) {
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".sol"))) {
    sources[f] = { content: fs.readFileSync(path.join(dir, f), "utf8") };
  }
}
const input = {
  language: "Solidity",
  sources,
  settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: "shanghai", outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } } },
};
function findImports(p) {
  const k = p.replace(/^\.\//, "");
  return sources[k] ? { contents: sources[k].content } : { error: "not found " + p };
}
const out = JSON.parse(solc.compile(JSON.stringify(input), { import: findImports }));
if (out.errors) {
  const errs = out.errors.filter((e) => e.severity === "error");
  if (errs.length) {
    errs.forEach((e) => console.log(e.formattedMessage));
    process.exit(1);
  }
}
const art = (file, name) => {
  const c = out.contracts[file][name];
  return { abi: c.abi, bytecode: "0x" + c.evm.bytecode.object };
};

(async () => {
  const pks = [1, 2, 3, 4, 5, 6].map((i) => "0x" + i.toString(16).padStart(64, "0"));
  const bal = "0x" + (1000n * 10n ** 18n).toString(16);
  const server = ganache.server({
    logging: { quiet: true },
    chain: { chainId: 1337 },
    wallet: { accounts: pks.map((secretKey) => ({ secretKey, balance: bal })) },
  });
  await new Promise((res, rej) => server.listen(8545, (e) => (e ? rej(e) : res())));
  // cacheTimeout:-1 (no getTransactionCount caching) + batchMaxCount:1 -> correct nonces on rapid txs
  const provider = new ethers.JsonRpcProvider("http://127.0.0.1:8545", { chainId: 1337, name: "ganache" }, { cacheTimeout: -1, batchMaxCount: 1, staticNetwork: true });
  const [owner, seller, buyer, attester, arbiter, treasury] = pks.map((pk) => new ethers.Wallet(pk, provider));
  const chainId = 1337;
  const usd = (n) => BigInt(n) * 10n ** 6n;

  let pass = 0, fail = 0;
  async function test(name, fn) {
    try { await fn(); console.log("  \u2713 " + name); pass++; }
    catch (e) { console.log("  \u2717 " + name + "  ::  " + (e.message || e)); fail++; }
  }
  const assert = (c, m) => { if (!c) throw new Error(m || "assertion failed"); };
  async function reverts(promise) {
    try { const tx = await promise; if (tx && tx.wait) await tx.wait(); return false; }
    catch { return true; }
  }
  async function deploy(a, signer, ...args) {
    const f = new ethers.ContractFactory(a.abi, a.bytecode, signer);
    const c = await f.deploy(...args);
    await c.waitForDeployment();
    return c;
  }
  async function timeTravel(s) {
    await provider.send("evm_increaseTime", [s]);
    await provider.send("evm_mine", []);
  }

  // ---------- deploy + wire ----------
  const usdc = await deploy(art("MockUSDC.sol", "MockUSDC"), owner);
  const rep = await deploy(art("ReputationRegistry.sol", "ReputationRegistry"), owner, owner.address);
  const vault = await deploy(art("BondVault.sol", "BondVault"), owner, owner.address, await usdc.getAddress(), 10, 3600);
  const cm = await deploy(art("CoverageManager.sol", "CoverageManager"), owner, owner.address, await usdc.getAddress());
  const claim = await deploy(art("ClaimManager.sol", "ClaimManager"), owner, owner.address, 100);
  const verifier = await deploy(art("AttesterVerifier.sol", "AttesterVerifier"), owner, owner.address, attester.address);

  const vaultAddr = await vault.getAddress();
  const cmAddr = await cm.getAddress();
  const claimAddr = await claim.getAddress();
  const repAddr = await rep.getAddress();
  const verAddr = await verifier.getAddress();

  await (await vault.connect(owner).setManagers(cmAddr, claimAddr)).wait();
  await (await cm.connect(owner).configure(vaultAddr, repAddr, treasury.address, claimAddr)).wait();
  await (await claim.connect(owner).configure(verAddr, vaultAddr, repAddr, cmAddr, arbiter.address)).wait();
  await (await rep.connect(owner).setWriter(cmAddr, true)).wait();
  await (await rep.connect(owner).setWriter(claimAddr, true)).wait();

  await (await usdc.connect(owner).mint(seller.address, usd(100000))).wait();
  await (await usdc.connect(owner).mint(buyer.address, usd(100000))).wait();

  async function evidence(coverageId, providerAddr, nonce) {
    const inner = ethers.solidityPackedKeccak256(
      ["uint256", "address", "bool", "uint256", "address", "uint256"],
      [coverageId, providerAddr, true, nonce, verAddr, chainId]
    );
    const sig = await attester.signMessage(ethers.getBytes(inner));
    return ethers.AbiCoder.defaultAbiCoder().encode(["bool", "uint256", "bytes"], [true, nonce, sig]);
  }

  console.log("\nAegis M1 — contract tests (in-process EVM)\n");

  await test("seller bonds USDC; capacity = bond * k", async () => {
    await (await usdc.connect(seller).approve(vaultAddr, usd(1000))).wait();
    await (await vault.connect(seller).deposit(usd(1000))).wait();
    assert((await vault.bondOf(seller.address)) === usd(1000), "bond != 1000");
    assert((await vault.availableCoverage(seller.address)) === usd(10000), "capacity != 10000");
  });

  await test("happy path: open + close -> success, lock released, premium to treasury", async () => {
    await (await usdc.connect(buyer).approve(cmAddr, usd(1))).wait();
    const id = await cm.nextId();
    await (await cm.connect(buyer).openCoverage(seller.address, usd(100), usd(1), 1000)).wait();
    let p = await vault.providers(seller.address);
    assert(p.locked === usd(100), "locked != 100 after open");
    assert((await usdc.balanceOf(treasury.address)) === usd(1), "premium not received");
    await (await cm.connect(buyer).closeCoverage(id)).wait();
    p = await vault.providers(seller.address);
    assert(p.locked === 0n, "lock not released");
    assert((await rep.successes(seller.address)) === 1n, "success not recorded");
  });

  await test("claim: file -> window -> finalize -> payout from bond + reputation--", async () => {
    await (await usdc.connect(buyer).approve(cmAddr, usd(1))).wait();
    const id = await cm.nextId();
    await (await cm.connect(buyer).openCoverage(seller.address, usd(200), usd(1), 1000)).wait();
    const ev = await evidence(id, seller.address, 1);
    const claimId = await claim.nextClaimId();
    await (await claim.connect(buyer).fileClaim(id, ev)).wait();
    assert(await reverts(claim.connect(buyer).finalizeClaim(claimId)), "finalize before window should revert");
    const balBefore = await usdc.balanceOf(buyer.address);
    const bondBefore = await vault.bondOf(seller.address);
    await timeTravel(101);
    await (await claim.connect(buyer).finalizeClaim(claimId)).wait();
    assert((await usdc.balanceOf(buyer.address)) - balBefore === usd(200), "buyer not paid 200");
    assert(bondBefore - (await vault.bondOf(seller.address)) === usd(200), "bond not slashed 200");
    assert((await rep.claims(seller.address)) === 1n, "claim not recorded");
    const cov = await cm.getCoverage(id);
    assert(cov[3] === 3n, "coverage not marked Claimed");
  });

  await test("invalid evidence (no attester sig) is rejected", async () => {
    const id = await cm.nextId();
    await (await cm.connect(buyer).openCoverage(seller.address, usd(10), 0, 1000)).wait();
    const bad = ethers.AbiCoder.defaultAbiCoder().encode(["bool", "uint256", "bytes"], [true, 99, "0x"]);
    assert(await reverts(claim.connect(buyer).fileClaim(id, bad)), "bad evidence should revert");
    await (await cm.connect(buyer).closeCoverage(id)).wait(); // cleanup
  });

  await test("leverage cap: coverage beyond bond * k reverts", async () => {
    // bond 800 -> max 8000, locked 0 -> available 8000; request 9000
    assert(await reverts(cm.connect(buyer).openCoverage(seller.address, usd(9000), 0, 1000)), "over-capacity should revert");
  });

  await test("arbiter veto: reject within window blocks payout; bond intact", async () => {
    const id = await cm.nextId();
    await (await cm.connect(buyer).openCoverage(seller.address, usd(50), 0, 1000)).wait();
    const ev = await evidence(id, seller.address, 2);
    const claimId = await claim.nextClaimId();
    await (await claim.connect(buyer).fileClaim(id, ev)).wait();
    const bondBefore = await vault.bondOf(seller.address);
    await (await claim.connect(arbiter).rejectClaim(claimId)).wait();
    assert(await reverts(claim.connect(buyer).finalizeClaim(claimId)), "finalize after veto should revert");
    assert((await vault.bondOf(seller.address)) === bondBefore, "bond changed despite veto");
    const cov = await cm.getCoverage(id);
    assert(cov[3] === 1n, "coverage should remain Active after veto");
  });

  await test("non-buyer cannot file a claim", async () => {
    const id = await cm.nextId();
    await (await cm.connect(buyer).openCoverage(seller.address, usd(10), 0, 1000)).wait();
    const ev = await evidence(id, seller.address, 7);
    assert(await reverts(claim.connect(seller).fileClaim(id, ev)), "non-buyer file should revert");
    await (await cm.connect(buyer).closeCoverage(id)).wait();
  });

  await test("withdraw cooldown enforced, then succeeds", async () => {
    await (await vault.connect(seller).requestWithdraw(usd(100))).wait();
    assert(await reverts(vault.connect(seller).executeWithdraw()), "execute before cooldown should revert");
    const balBefore = await usdc.balanceOf(seller.address);
    await timeTravel(3601);
    await (await vault.connect(seller).executeWithdraw()).wait();
    assert((await usdc.balanceOf(seller.address)) - balBefore === usd(100), "withdraw not paid out");
  });

  console.log(`\n=== ${pass} passed, ${fail} failed ===`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
