# Aegis — Kontrat Mimarisi & MVP Kapsamı

**v0.1 spec — Arc üzerinde AI-ajan ödemeleri için teminat + doğrulama + itibar (güven) katmanı.**

Amaç: bunu grant demosuna çevirmek. Çekirdek mekanizmayı *çalışan* bir prototiple göstermek; ölçek ve süslemeleri sonraya bırakmak.

---

## 0. Tasarım ilkeleri (taşa yazılı)

1. **Circle Agent Stack'in ÜZERİNE kur, yeniden yazma.** Agent Wallets (policy + USDC custody), Nanopayments / x402 (ödeme rayı), USDC (teminat + ödeme), Paymaster (USDC-bazlı gas) hazır. Aegis = bunların üstündeki güven/sigorta katmanı.
2. **Teminat USDC'dir, asla oynak token değil.** Token (sonra) yalnızca governance + fee + teşvik içindir; mekanizmanın kalbinde durmaz.
3. **MVP yalnızca OBJEKTİF doğrulanabilir hataları kapsar:** uptime, latency SLA, yanıt şeması/bütünlüğü, veri-hash uyuşmazlığı. Öznel "kalite iyi miydi" baştan kapsam dışı.
4. **Arc = EVM (Reth) → Solidity.** Kimlik ERC-8004 ile uyumlu. Sub-second finality → claim ödemesi anında.
5. **Optimistic doğrulama:** attester sonucu beyan eder, bir itiraz penceresi açılır; anlaşmazlık arbiter'a gider. On-chain'i hafif ve ucuz tutar.

---

## 1. Akıllı kontratlar (Arc, Solidity)

- **AgentRegistry** *(ya da ERC-8004 üstüne)* — ajan adresi → kimlik + servis metadatası + itibar işaretçisi. Sağlayıcı bir **Service** kaydeder: tip, fiyat, SLA tanımı, doğrulama yöntemi.
- **BondVault** — sağlayıcı USDC **teminat** yatırır. Toplam / kilitli / müsait bakiyeyi tutar. **Maks aktif kapsam = teminat × k** (kaldıraç tavanı; risk modelindeki k). Çekimlerde cooldown (kapsam açıkken teminat çekilemez). `slash()` yalnızca ClaimManager'dan çağrılır → claim öder.
- **CoverageManager** — alıcı, bonded sağlayıcıyla iş yapınca bir **Coverage** açar: alıcı, sağlayıcı, kapsam tutarı `c`, SLA şartları, ödeme akışı (x402/Nanopayment) referansı. Sağlayıcının **aktif maruziyetini** artırır; `> teminat×k` ise revert. Başarıda kapatır (maruziyeti serbest bırakır, itibar +).
- **ClaimManager / Adjudicator** — alıcı (veya bir watcher) kanıtla **Claim** açar (attestation id / imzalı delil / downtime raporu). Optimistic: atanmış **Attester** verdict yazar VEYA itiraz penceresi geçer; itiraz → arbiter (MVP'de multisig). Geçerliyse `BondVault.slash` → alıcıya öde → itibar −.
- **IVerifier (modüler arayüz)** — servis tipine göre doğrulama. MVP: `UptimeSLAVerifier` + `ResponseIntegrityVerifier` (imzalı yanıt-hash'i, taahhüt edilen şemaya karşı). Off-chain attester imzalar; on-chain imza + kural doğrulanır. Yeni tipler arayüze takılır.
- **ReputationRegistry** — coverage sonuçlarından (başarı / claim / itiraz) sağlayıcı skoru. Skor → gereken teminat çarpanı / prim. ERC-8004 uyumlu okunur.
- **PremiumRouter / Treasury** — coverage açılışında primi (load) USDC olarak toplar; böler → ReinsurancePool + protokol hazinesi (+ sonra token staker'ları).
- **ReinsurancePool** *(v2 / MVP'de stub)* — stake edilmiş USDC; prim payı kazanır; sağlayıcı teminatını aşan topluca-çökmeyi yedekler. MVP'de yalnız arayüz + minimal stub.

---

## 2. Zincir-dışı bileşenler

- **Aegis SDK (TypeScript)** — Circle Agent Wallets + x402/Nanopayments'ı sarar; bir geliştirici birkaç satırda "kapsamla öde" ve "bonded gel" ekler. Coverage aç/kapat, claim açma, kanıt paketleme.
- **Attester servisi (oracle)** — sağlayıcı SLA'larını izler (uptime ping, yanıt-hash doğrulama), attestation imzalar. MVP: tek atanmış attester anahtarı → (sonra) çok-attester + staking/slashing.
- **Demo ajanları** — bonded bir veri/API sağlayıcı ajanı + bir alıcı ajan.
- **Dashboard** — teminat, açık coverage'lar, canlı claim → ödeme, itibar değişimi. (Mevcut ekonomik model buraya evrilebilir ya da ayrı kalır.)

---

## 3. Uçtan uca akış

**Mutlu yol:** sağlayıcı teminat yatırır → Service kaydeder (SLA + verifier) → alıcı Agent Marketplace'ten keşfeder → Coverage açar (prim öder) + x402/Nanopayments ile çağrı başına öder → sağlayıcı hizmet verir → attester SLA'yı onaylar (ya da itiraz penceresi geçer) → Coverage kapanır → itibar ↑.

**Claim yolu:** sağlayıcı SLA'yı çiğner (downtime / bozuk veri) → alıcı kanıtla Claim açar → attester verdict / itiraz penceresi → geçerli → BondVault `slash` → alıcı teminattan ödenir → itibar ↓ → gereken teminat/prim ↑. (Sağlayıcı teminatını aşacak şekilde komple çökerse → ReinsurancePool yedekler.)

---

## 4. Entegrasyon haritası (Circle / Arc)

- **USDC (Arc):** teminat, prim, ödeme, claim.
- **Circle Agent Wallets:** alıcı & sağlayıcı cüzdanları + harcama policy'leri (Circle'ın guardrail'leri; Aegis yanına kapsamı ekler).
- **Nanopayments / x402:** Aegis'in kapsamı bağladığı çağrı-başı ödeme rayı.
- **Paymaster:** USDC-bazlı gas (ajan native token tutmak zorunda kalmaz).
- **ERC-8004:** ajan kimliği + taşınabilir itibar birlikte-çalışırlığı.
- **Arc (Reth/EVM):** Solidity, sub-second finality (hızlı claim ödemesi).

---

## 5. MVP kesimi (grant demosu)

**v1 — İÇERİDE (testnet):**
- Kontratlar: BondVault, CoverageManager, ClaimManager, ReputationRegistry, **tek** IVerifier (UptimeSLA + ResponseIntegrity).
- Tek atanmış attester; temel prim toplama/bölme.
- Aegis SDK + 2 demo ajanı + dashboard.
- **Tek dikey:** uptime + yanıt-bütünlüğü SLA'lı bir veri/API sağlayıcısı.

**v2+ — SONRA:**
- Tam ReinsurancePool + staking; merkeziyetsiz attester'lar (staking/slashing); dispute/arbitration DAO; ek verifier tipleri; token + tokenomics; FX/çoklu-varlık; mainnet + audit.

---

## 6. Grant demosu (video)

Arc testnet'te iki ajan: bonded **"DataOracle"** sağlayıcı, bir **"Researcher"** alıcıya çağrı başına Nanopayments ile veri verir (bir coverage altında). Bir arıza enjekte ederiz (downtime / bozuk hash). Alıcı Claim açar → attester doğrular → ödeme teminattan **<1 sn'de** serbest kalır (Arc finality) → itibar düşer → gereken teminat yükselir (dashboard'da canlı). Tek, temiz, kaydedilebilir döngü — tüm güven mekanizmasını gösterir.

---

## 7. Zor kısımlar / dürüst riskler

- **Doğrulama/oracle = kalp.** MVP: objektif + optimistic + tek attester (merkeziyetsizliğe giden yolu belirt).
- **Sahte claim / griefing.** Çözüm: itiraz penceresi + küçük **claim bond** (alıcı açarken minik stake yatırır; asılsızsa yakılır).
- **Teminat custody/güvenlik.** Mainnet öncesi audit; reentrancy guard; pull-payment.
- **Cold-start.** Demo + tasarım ortakları; token teşvikleri sonra.

---

## 8. Açık kararlar (senin çağrın)

- **a) MVP dikeyi:** veri/API SLA *(varsayılanım)* mı, compute/inference mı, yoksa Kahin kitlesine bağlanan bir şey mi?
- **b) MVP'de doğrulama güveni:** tek atanmış attester (hızlı) mı, EAS tarzı attestation mı, salt-optimistic + itiraz mı?
- **c) Havuz:** MVP'de minimal stub mı, tümden v2'ye mi?
- **d) Stack:** Solidity + Foundry *(varsayılanım)* uygun mu?

---

## 9. Milestone'lar (grant'a eşlenir)

- **M1:** Çekirdek kontratlar (BondVault, CoverageManager, ClaimManager, ReputationRegistry) Arc testnet + testler.
- **M2:** SDK + attester + bir verifier; uçtan uca mutlu + claim yolu testnet'te.
- **M3:** İki demo ajanı + dashboard + kayıtlı demo; Agent Wallets + Nanopayments entegrasyonu.
- **M4 (grant sonrası):** Havuz + merkeziyetsiz attester + audit + mainnet.
