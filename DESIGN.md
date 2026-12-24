# DESIGN.md — Ult Wallet

## Identity
Extracted from the user-provided Ult Wallet screenshots, including the Explore color reference dated 2026-11-19. Confident, tactile, high-contrast — a mobile-first crypto wallet with luminous cyan actions, clear asset identity, and little visual clutter.

The supplied Explore screenshot is the authoritative color and surface reference; use each subsequent page screenshot as that page's layout reference. Ult Network activity is recorded in the internal ledger and is not sent on-chain.

## Palette
| Role | Hex | Usage |
|---|---|---|
| background | `#111111` | Full-screen page canvas |
| surface | `#1C1C1E` | Asset rows, grouped settings, cards |
| surface-raised | `#252528` | Keypad, selected chips, input areas |
| text-primary | `#F7F7F8` | Headings, balances, primary content |
| text-secondary | `#92959F` | Descriptions, secondary values |
| accent | `#42D5EB` | Primary actions, focus, selected navigation |
| success | `#16C784` | Positive movement and confirmed states |
| danger | `#F04468` | Negative movement and errors |
| divider | `#303034` | Hairlines and grouped rows |

## Typography
- Geist Sans (existing Next font) for all UI; bold display and medium-weight labels.
- Numeric balances use tabular figures and strong scale contrast.
- Type scale: 12 / 14 / 16 / 20 / 24 / 32 / 42 px.
- Weights: 400, 500, 700.

## Spacing, radius, borders, shadows
- Spacing rhythm: 4 / 8 / 12 / 16 / 24 / 32 / 48.
- Inputs and primary buttons: 16–18 px radius.
- Asset rows and grouped surfaces: 20–24 px radius.
- Pills: fully rounded.
- Thin gray borders and separators; no heavy shadows except a faint cyan action glow.

## Component recipes
- Headers use a shared AppHeader/PageHeader foundation: shell headers keep branded left actions and right actions; focused headers use one 72px 44px/back-title/action grid. Branded and non-branded headers share spacing and alignment rather than page-specific offsets.
- Primary button: full-width on mobile, cyan fill with near-black bold text, 16 px radius, 56–64 px height.
- Secondary action: dark surface or transparent with 1 px gray border; cyan for icon/label.
- Card: charcoal background, thin border, 20 px radius; rows separated by hairlines.
- Inputs: charcoal surface, 1 px border, cyan focus border; large, readable labels.
- Asset row: circular token color mark, name/symbol left, amount and USD value right.
- App shell: mobile-first wallet in a 430 px phone-width frame, centered on desktop, with its bottom navigation centered to the same frame.
- Onboarding welcome carousel uses the five supplied portrait images from `/public/row/`, with the active image centered and neighboring slides previewed. Overlay the matching supplied coin artwork from `/public/row/smalls/` and cyan sparks from `/public/row/smalls/sparks/`; keep these decorations outside the clipped cards so they can overlap the artwork. When a saved wallet is present, show a cyan `< ULT` return action that leads back to passcode unlock.
- Loading splash follows the supplied reference: cyan inset panel aligned to the 430 px wallet frame with the same 16 px mobile side insets, a monochrome Ult lockup centered horizontally and raised to 44% of viewport height, and no separate spinner.
- Passcode creation and wallet lock use a full-height near-black screen with a compact Ult/Reset header, large left-aligned title, six cyan hexagon progress marks, and a bottom-aligned 3×4 numeric keypad. Creation confirms the six-digit code on a second entry; locking submits after six digits. Wallet switching, renaming, and deletion are accessed from the authenticated wallet sheet opened by the brand logo; show a saved wallet even when it is the only one and keep recovery available without listing wallets on the locked screen.
- Mnemonic creation and verification use the same full-height Ult header, concise step progress, left-aligned headings, and safe-area-aware bottom action. Present all 12 words as clearly indexed, readable cards with explicit show/hide and copy controls; disclose the encrypted server recovery copy and keep the local passcode protection clear.
- Wallet import starts with that same keypad to set and confirm a new passcode, then uses a full-height phrase-entry screen with a large rounded multiline field, concise spacing guidance, and a safe-area-aware bottom Continue button. Normalize and validate the recovery phrase before encrypting and saving the imported wallet locally.
- Explore follows the supplied hierarchy: For you and total value, horizontally browsable top movers, Hot & new asset pills, paired gainers/least-movers cards, and a floating search above four primary tabs with a separate Assets action. Market figures come from the supported-asset APIs; unavailable changes are never invented.
- Markets follows the supplied category order: Stocks, Crypto, Commodities, Foreign Exchange, Hot & new, and Perps. Each category uses a Trending heading, horizontally browsable blue/magenta quote cards, text filter chips, and compact asset rows. Foreign Exchange features EUR/USD and other major pairs in the same quote-card treatment, with a circular badge split diagonally between base and quote flags, daily provider-derived change, and a searchable rate list. Never add a continuous ticker.
- The Assets page leads with total wallet value and a balance-visibility control, then renders a default selection of ten supported assets as individually rounded rows with provider-backed 24-hour changes, token quantity, and USD value. Manage Crypto lets users add more assets. Any asset with a nonzero balance is always included, cannot be hidden while held, and the list is sorted by descending USD value. Keep Manage Crypto centered below the list and follow with the Earn entry. Show the 27 supported wallet assets across Bitcoin, Ethereum, Cronos, Solana, BNB Chain, Tron, Dogecoin, Litecoin, and XRP Ledger. Newly supported token balances begin at zero; do not imply that external deposits are detected or credited.
- Token management follows the supplied full-screen pattern: centered title with back action, prominent search, short guidance, and one rounded, divided token list with real logos and cyan visibility switches. Hide global navigation on this focused screen. Show the crypto/RWA catalog for discoverability, allow switches and ledger balances for the 27 supported wallet assets, and identify other rows as market-only with disabled switches. Keep each network-specific token distinct.
- Past Activity uses a focused full-screen header with a centered title/back action, rounded dark filter pills, and the same restrained empty-state typography as the reference. The Spot filter covers actual ledger activity, with supported-asset filters retained; do not imply Perps or account activity that is not recorded.
- Settings is a focused screen: hide the branded wallet toolbar and retain only the Settings title with back navigation at the top.
- Support follows the supplied full-screen chat reference: branded Ult header with close action, centered intro, compact date dividers, left-aligned team bubbles, right-aligned user bubbles, and a bottom-safe-area composer. Hide wallet navigation while chatting. Render only persisted conversation messages and real timestamps; show a welcome prompt only before a conversation exists. Keep attachments visibly unavailable and preserve the existing admin-operated live chat behavior.
- Earn follows the supplied page hierarchy with a focused header, balance-visibility control, availability banner, horizontally scrolling asset recommendations, search, and category chips. Pool positions use rounded charcoal cards with circular token marks, a compact APY pill, separately aligned principal/reward figures, and paired actions. Selecting a supported pool opens a full-screen amount sheet with a two-row balance card, visibly labeled demo APY, centered amount entry, remaining pool capacity, estimated annual rewards, and a bottom-aligned keypad/action. Keep token marks square and clipped to circles, keep amounts legible without horizontal collisions, and disclose that all APYs and rewards are simulated, reserve-limited, and not guaranteed or public-chain staking.
- Receive follows the supplied full-screen address layout: centered title with back/close controls, branded QR code, address copy row, and bottom Share action. Keep the token logo badge on the QR tappable to select a different supported wallet asset. The receive QR and displayed address must always match the selected asset; share text clearly states that only internal transfers are credited.
- Token detail is a shared, full-screen landing page for every supported wallet asset and market listing. Match the supplied hierarchy: compact back/token header, live quote and 24-hour change, inline wallet balance and Swap/Send/Receive actions, timeframe controls, chart, Vibe/About tabs, metrics, Activity, and a fixed Buy CTA. The token chevron opens a searchable slide-up selector for all market listings. Show actual ledger balances only for supported assets; disable transfer actions for market-only listings. Historical series and market-cap/volume/supply/rank are not configured, so the chart must be identified as illustrative and unsupported metrics remain unavailable rather than fabricated. Buy routes to Support and does not change balances.
- Receive, Swap, Earn deposit, and token-detail selection use the shared searchable slide-up picker backed by the central market-asset catalog and its real logo URLs. Wallet actions expose supported wallet assets; Earn choices additionally require an enabled pool with remaining capacity. Market-only assets remain visible but disabled for wallet actions, while market detail can select any listing. Perps remains a trading-pair picker whose quote data comes from the same market catalog.
- Explore Top gainers and Top decliners/Least movers headings sit outside their cards and open Perps; individual asset rows remain direct links to token details.
- Stock and commodity quotes use the market-instruments provider route and display only when a valid USD quote is available; crypto/RWA quotes use CoinGecko and FX reference rates use Frankfurter. All market-only details remain read-only; only the 27 supported wallet assets have wallet balances and internal-ledger transfer actions. Perps has a dedicated BTC-USD trading-preview layout and searchable slide-up pair picker; the chart path is explicitly illustrative while displayed marks and pair quotes use current provider data. Direction, timeframe, order type, and amount controls are presentation-only; execution and positions stay disabled, and Top up routes to Support without changing balances.
- Swap uses the supplied full-screen layout and shared slide-up token selection. Request a short-lived quote from fresh provider prices, show exact output and funded treasury availability, then require local passcode signing before atomically exchanging internal-ledger balances against ADMIN_TREASURY inventory. Do not mint reserves or imply public-chain execution; clearly disclose that no public-chain broadcast or network fee occurs. Cross-chain public bridges remain unavailable.
- Send follows the supplied full-screen stages: a Sending header, selected asset balance, asset-matched network chip, recipient address field, and bottom Next action; a Send-asset amount screen with balance, large amount/USD preview, Clear/Max, keypad, and bottom Send action; and a review screen with a clear fee summary and passcode confirmation. Keep amount controls and review passcode/confirmation in safe-area-aware bottom groups, following the Earn deposit sheet layout. Map each asset to its configured network and apply chain-specific address-format validation, keeping the USDT variants distinct. Keep the recipient field neutral until focused, use a network-specific placeholder, show inline invalid-address feedback, and use a Learn more disclosure to explain recipient eligibility. Keep concise empty/invalid/valid guidance and place the compact, safe-area-aware address-step action in the lower viewport zone shown in the supplied reference. Transfers remain limited to compatible recipients registered on the Ult internal ledger; external network sends are not supported. The review discloses the fee and that no blockchain transaction or real funds are involved; once submission succeeds, a later balance-refresh problem must not be presented as a failed transfer.
- Navigation tabs follow the screenshot's floating capsule treatment; only configured routes are exposed.

## Component library
- Use shadcn/ui-style, source-owned components under `src/components/ui`, with Radix UI primitives for accessible interaction.
- Use shared `Input` and `Textarea` fields, and Radix-backed `Select` and `Switch` controls for every app form; do not add page-level native form controls.
- Compose new pages from the shared Button, Card, Input, Textarea, Select, Switch, Badge, and Tabs components rather than introducing page-specific replacements.
- Keep shared components aligned to the palette and type/spacing rules above; use `src/lib/utils.ts` `cn()` for class composition.
- Preserve the screenshot palette in the existing CSS tokens; keep interactive primitives Radix-backed and source-owned under `src/components/ui`.
- The admin workspace is the first consumer of this foundation; use the same primitives for subsequent screenshot-led page polish.
- Admin wallet details group network addresses, server recovery, and asset balances into clearly labeled sections. Use compact bordered address tiles, keep recovery actions and security guidance adjacent, and render balances as responsive cards with funded assets first and a full-width treasury-return action. Preserve the existing dark/cyan surfaces and keep secondary explanatory text subdued.
- The admin panel uses an editorial operations-desk layout: a quiet identity header, a persistent icon-led section rail on wide screens, and an open content column with strong section headlines, concise context, and restrained data cards. Use Lucide line icons as navigation/action cues, not decoration. Collapse the rail above the content on mobile while retaining the vertical tab semantics, URL-backed selection, and all existing access boundaries and workflows.
- The Explorer leads with read-only Bitcoin mainnet, Ethereum mainnet, and Solana mainnet-beta data: current block height/slot, recent blocks, and source freshness. Use TxID for Bitcoin and signature for Solana; keep source status visible and isolate provider outages by network. Merge public-chain and Ult wallet records into one searchable activity list, with an explicit Public chain or Ult internal marker on every row. Public transaction rows open an in-app transaction detail page populated from live provider data, never an external explorer transaction page; existing Ult transaction rows keep their internal detail route. Ult transfers are not broadcast to public chains. Preserve compact dark cards, chain-specific marks, monospace identifiers, and the cyan-focused responsive layout; never substitute generated records for unavailable public-chain data.

## Motion
Use restrained 160–220 ms opacity/transform transitions; no spring-heavy or decorative animation.

## Imagery
The browser favicon and phone home-screen icon use the existing cyan Ult flame on a near-black square; provide standard 192px/512px install icons and a 180px Apple touch icon, with ample mark padding for adaptive masking.
Token marks use validated CoinGecko logo URLs with styled symbol fallbacks. Network-specific USDT marks retain the Tether logo and show the corresponding Ethereum, Solana, BNB Chain, or Tron logo as a small overlapping badge. Currency pairs use a white-rimmed circular emblem with base and quote emoji flags clipped across a diagonal split, plus provider-backed rates; follow the supplied bright blue/magenta quote-card treatment and compact dark asset rows.
The signed-out welcome screen uses the centered 430px wallet frame, an accessible carousel of the five supplied market scenes, their matching floating coin artwork and cyan sparks, and familiar asset marks; keep onboarding actions local to wallet creation and recovery.

## Do / Don't
- Do preserve the near-black monochrome canvas and cyan primary actions.
- Do make balances, asset names, and action hierarchies prominent.
- Do keep mobile layouts close to the provided 768 px-wide screenshots while centering the same phone-width frame on desktop.
- Do clearly label Ult Network and distinguish its activity from public-chain activity.
- Don't include Google login, external bank links, enabled trading/perps execution, public-chain swaps/bridges, staking, or RPC/network selectors.
- Don't present internal-ledger swap quotes as public-chain rates or claim that a public-chain fee is paid.
- Don't imply market-only listings are wallet-supported; only the configured 27 assets have internal-ledger balances and transfer flows. ADA, SUI, ZEC, and FUL remain market-only until their chain or contract metadata is verified and supported.
- Don't use blue accent from the provisional prototype.
- Don't make secondary content brighter than primary balance/action content.

## Dark mode
The supplied Ult interface is dark-only. No light palette is defined.

## Migration map
| Provisional token/pattern | Screenshot-derived replacement |
|---|---|
| `#0A0C10` canvas | `#111111` |
| `#12151C` card | `#1C1C1E` |
| `#2E6BFF` blue accent | `#42D5EB` cyan |
| Desktop fixed sidebar | Floating mobile bottom nav; desktop top/centered navigation |
| Generic balance rows | Token-led high-contrast asset rows |
| Form-based send panel | Focused, staged send flow with keypad and visible fee |
