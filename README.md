# NEON RUMBLE Online (integration pilot)

## Honest status
This build now connects the browser client to the Socket.IO server using one event protocol. It implements a **host-spectator + two remote fighter pilot**: the host runs the existing two-fighter simulation, remote P1/P2 devices send their own inputs, and the host broadcasts the authoritative snapshot.

It is **not yet the requested four-fighter release**. The original combat engine still has exactly two fighters and hard-coded opponent targeting. To avoid silently dropping P3/P4 or producing a broken match, the pilot server currently caps rooms at two fighter clients and does not expose 2v2. The four-player engine, FFA/2v2 combat rules, dynamic four-player HUD/controls, multi-target attacks, and full disconnect/outcome handling remain to be implemented.

## Run
- Node.js 18+
- `npm install`
- `npm test`
- `npm start`
- Health check: `/health`

## Implemented in this pilot
- Host is a spectator and does not occupy a fighter slot.
- Two remote fighter slots, P1 and P2.
- Browser/server event names are aligned (`room:*`, `player:input`, `host:state`).
- Each remote client only sends its own action set.
- Host receives both input streams, runs the existing combat simulation, and publishes snapshots.
- Remote clients render host snapshots without running local simulation.
- Character selection is per remote player.
- Existing local two-player / AI modes remain on their original code path.

## Not yet implemented
- Four simultaneous fighters and multi-target combat.
- 2-4 player FFA and four-player 2v2.
- Team damage filtering and team victory conditions in the live combat engine.
- Four-player HUD and four independent touch-control layouts.
- Browser/device end-to-end testing.

## 本輪修正（2026-12-29）
- 修正線上輸入白名單與原版瀏覽器操作名稱不一致的問題。舊版白名單沒有 `light`、`taunt`、`prone`、`jumpLeft`、`jumpRight`，導致這些遠端操作會被伺服器靜默丟棄。
- 新增測試，逐一確認原版實際操作名稱能通過白名單，未知操作仍會被拒絕。
- 目前線上試玩仍限制兩位戰鬥玩家；四人戰鬥核心尚未完成，請勿將規則模組中的四人規則視為已接入遊戲。

### 4-player combat targeting groundwork

- Added slot-based hostile-target helpers for FFA and 2v2.
- FFA selects among all living opponents; 2v2 excludes same-team fighters.
- Nearest-target selection is deterministic on distance ties and safely handles eliminated/missing targets.
- Added automated coverage for these rules. The browser combat engine is still two-fighter-only; these helpers are tested groundwork, not a claim that four-player matches are playable yet.

## Combat targeting groundwork (2026-12-29)
- Added `canDamage(attacker, target, mode)` to centralize alive/self/team damage eligibility.
- Added `getHostileTargetsInRange(...)` for multi-target area attacks, excluding allies in 2v2.
- Added tests for teammate protection, dead/self targets, FFA area hits, and 2v2 area hits.
- Validation: `npm test` passes 12/12; `node --check` passes for the multiplayer core and server.
- These helpers are groundwork only; the original browser combat loop is still two-fighter-only and does not yet call these helpers. Four-player play is not enabled.

### 2026-12-29 combat-pair primitive
- Added `getHostilePairs(fighters, mode)` to enumerate every live hostile matchup exactly once.
- FFA with four fighters yields six unique pairs; 2v2 yields four cross-team pairs and never creates teammate pairs.
- Eliminated fighters are excluded. Added three regression tests; `npm test` passes 15/15.
- This is a tested core primitive only. The browser battle loop still uses the original two-fighter assumptions and has not yet been migrated to four fighters.

### Browser engine opponent lookup refactor (2026-12-29)
- Added `getHostileFighters()` and `getPrimaryOpponent()` to the browser engine as a single target-selection seam.
- Migrated character skills and projectile/effect target lookups away from scattered `fighters[1-id]` expressions, including Fox aim/barrage, Pachinko gates, Boogie Woogie, doll projectiles, and domain/projectile resolution.
- The legacy 1v1 control routing and pairwise collision loop remain unchanged. This is a refactor toward array-based combat, not four-player enablement; team filtering, multi-target damage, four input slots, HUD, and round outcome integration remain outstanding.
- Validation: browser inline JavaScript syntax check passed; existing multiplayer core tests pass 15/15.

## 本輪修正：無有效敵人時的技能安全性

- 對追蹤投射物、領域波、尾擊、喵咪小魚、火焰投射物與領域斬擊加入目標不存在時的安全處理。
- 九尾黑閃與柏青哥落門在找不到有效對手時不再讀取空目標座標。
- 這是避免淘汰／目標消失後技能更新發生 null dereference 的健全性修正，不代表四人戰鬥引擎已整合。
- 驗證：遊戲 inline JavaScript、server.js 語法檢查通過；`npm test` 15/15 通過。

## 2026-12-29 combat spacing refactor

- Replaced the hard-coded P1/P2 body-spacing block in the browser update loop with a pairwise loop over all living fighters.
- Spacing is resolved once per pair, checks dash/grounded state per pair, and clamps fighters to arena bounds.
- This is a groundwork refactor only: the active match setup, input arrays, HUD, round outcome, and skill hit resolution are still not fully four-player integrated. Do not advertise four-player combat as complete.
- Verification: inline browser JavaScript syntax check passed; `npm test` passed 15/15.

## 本輪更新（2026-12-29）
- 修正狐狸「萬矢止息」對輸入的干擾判定：不再固定讀取 `fighters[1-p]`，改為檢查該玩家目前所有存活敵方角色；未來多人局有任一敵方狐狸啟動效果時，都能正確套用輸入映射。
- 柏青哥落門的角色碰撞遍歷改為依 `fighters.length` 執行，不再寫死兩個索引。
- 驗證：內嵌 JavaScript `node --check` 通過；`npm test` 15/15 通過。
- 注意：這些是多人相容性準備，不代表四人引擎、四人輸入/HUD 或線上四人對戰已完成；目前仍未完成四人實戰整合。

## 2026-12-29 combat-loop migration milestone

- The browser combat update loop now iterates over every living fighter instead of only indices 0 and 1.
- Each fighter chooses its nearest living opponent for facing and AI decision context.
- A single active melee swing can hit each living opponent at most once via `attack.hitTargets`; it no longer globally consumes the swing on the first target.
- Existing local two-player/AI flow is retained by the same nearest-opponent lookup.

Validation performed: inline browser JavaScript `node --check` passed; `npm test` passed 15/15. This is an incremental engine migration, not a completed four-player release. The current `getHostileFighters` helper is still FFA-style and does not yet apply 2v2 team filtering. Round outcome/KO handling, four-slot input arrays and HUD, full skill/projectile multi-target behavior, online four-player room capacity, and runtime browser/server testing remain outstanding.

### 2026-12-29 round-result flow fix
- The browser game now records the actual round winner by fighter ID instead of recomputing it from only `fighters[0]` and `fighters[1]` after the KO delay.
- `finishRound(winner, forceEnd)` now distinguishes a normal FFA knockout (continue while multiple fighters remain) from a forced round end (time-up leader).
- This fixes the prior multi-fighter time-up path, which could call `finishRound` but leave the round running because multiple fighters were still alive.
- Validation: inline browser JavaScript syntax check passed; `npm test` passed 15/15. This does not mean four-player input/HUD/network integration is complete.

## 2026-12-29 input-slot groundwork
- Expanded browser-side input, pressed-edge, action-source, and direction-history buffers from two entries to four.
- Expanded the host-side browser input receiver's accepted slot range to the four-slot capacity.
- Kept local 1P/2P and AI behavior on their existing controls; unused slots remain dormant.
- Validation: inline browser JavaScript syntax, server syntax, and 15 core tests pass.
- Important limitation: `server.js` still caps rooms at two fighters and the game reset/HUD/round engine is not yet integrated for four. This change is capacity groundwork, not a playable four-player release.

## 2026-12-29 multi-fighter KO attribution fix
- Corrected the multi-fighter KO contract: direct attacks now pass the eliminated target's fighter ID to `finishRound`, while legacy two-fighter combat continues to pass the attacker/winner ID.
- Damage-over-time eliminations (doll bleed and void burn) now use the same mode-aware attribution, preventing a dead fighter from being mistaken for the winner in multi-fighter rounds while preserving 1v1 behavior.
- `finishRound` now continues an FFA round while more than one fighter remains, records the sole survivor when one remains, and records a draw when none remain. The result burst is resolved from the stored winner ID.
- Validation: inline browser JavaScript syntax check passed; `server.js` syntax check passed; `npm test` passed 15/15.
- Limitation: online room capacity is still two, and 2v2 team-aware in-engine KO resolution is not yet connected.

## 2026-12-29：多人出生點與角色標記準備

- `resetRound()` 改為依目前 `fighters.length` 重建角色並配置出生點：2 人沿用原本位置，3 人採三點配置，4 人採四點配置；角色朝向依出生側設定。
- 角色頭頂標記改為依 ID 顯示 P1～P4，AI 模式的第二名仍顯示 AI，並為四個槽位提供不同識別色。
- 驗證：遊戲內嵌 JavaScript `node --check` 通過；核心測試 15/15 通過。
- 限制：目前 `fighters` 建立流程與線上伺服器仍未開放四名戰鬥玩家；這是四人配置相容性，不代表四人模式已可實戰。

## 2026-12-29 HUD integration milestone
- Added dynamic P3/P4 HUD cards while preserving the existing P1/P2 markup and two-player layout.
- HUD update now iterates over up to four fighters, updates per-fighter HP/delay/energy/character counters, and hides unused extra cards.
- Added a compact four-fighter HUD layout with a centered timer and responsive two-column player cards.
- Validation: inline browser JavaScript `node --check` passed; server syntax passed; `npm test` passed 15/15; ZIP integrity passed.
- Scope note: this is a HUD rendering milestone only. The active fighter creation, full four-player controls, team-aware combat integration, and server room cap are not yet completed.


## 2026-12-29：依房間名單建立角色與同步快照擴充

- `resetRound()` 不再只對既有 fighters 陣列做 map；現在會依線上房間名單建立 2–4 個 fighter instance，並為每位角色分配出生位置與面向。
- 線上快照接收端允許 2–4 名角色，並依存活角色顯示結果，不再把結果畫面寫死為 P1/P2。
- 房間開始事件會先同步完整玩家名單與角色選擇，再建立本局角色。
- 驗證：內嵌 JavaScript `node --check` 通過；`npm test` 15/15 通過。
- 限制：伺服器 `MAX_PLAYERS` 仍為 2，線上房間目前仍只能加入兩名戰鬥玩家；本次改造讓瀏覽器端建立與快照結構能承接 2–4 名角色，但不代表四人線上模式已開放。四人觸控操作、2V2 隊伍傷害與勝負仍需完成整合。


## 2026-12-29：四人房間與 2V2 整合進度

- 房間玩家上限由 2 提升至 4（房主仍為觀戰／權威模擬端，不佔戰鬥名額）。
- FFA 開始條件改為 2 至 4 名戰鬥玩家。
- 房主大廳加入 FFA / 2V2 模式選擇；伺服器強制 2V2 必須剛好四人。
- 線上戰鬥依房間設定辨識模式；2V2 的近戰目標與角色身體推擠排除隊友。
- 2V2 淘汰流程改為整隊兩名玩家都出局才判定該隊落敗；時間到比較兩隊剩餘 HP 總和；回合勝場分別記在 RED / BLUE 隊伍索引。
- 玩家斷線時，房主端會將對應戰鬥角色淘汰並重新檢查回合結果。

### 本次驗證
- `node --check server.js`：通過。
- 遊戲內嵌 JavaScript `node --check`：通過。
- `node --test multiplayer-core.test.js`：15/15 通過。

### 尚未完成／注意
- 這是四人房間與主要戰鬥流程整合，不代表六名角色的每一種特殊投射物／領域效果都已完成 2V2 隊友過濾。仍需逐項實戰驗證。
- 尚未在此執行環境完成 Socket.IO 實際連線測試；執行環境缺少已安裝的 Express 依賴。部署前需 `npm install`。

## 2026-12-29：離房槽位與斷線勝負修正

- 等待中的房間有人離開時，伺服器會重新整理 P1-P4 槽位，避免開局名單出現空號，造成角色選擇與控制槽位錯位。
- 戰鬥開始後不重新編號，避免在局中離線時改變其他玩家的控制對應。
- 線上 1v1 玩家中途離線時，房主端現在會把勝者判給仍存活的另一位玩家；多人局則沿用淘汰玩家的槽位交由多人勝負流程判定。
- 驗證：`node --check server.js`、HTML 內嵌 JavaScript `node --check`、`npm test`（15/15）通過。
- 尚未在此執行環境完成 Socket.IO 實際多裝置連線測試；不可視為線上實戰驗收。

## 2026-12-29 KO attribution fix

- Added a single `finishRoundForKO(defeatedId)` entry point in the browser game.
- Normalized knockout call sites from melee, doll counter-damage, projectiles/domain effects, damage-over-time, and player disconnects.
- This fixes the previous mixed convention where some multiplayer KO call sites passed the defeated fighter while projectile/counter call sites passed the attacker. The latter could place the KO burst on the wrong fighter and misidentify the eliminated slot.
- In legacy 1v1, the helper translates the defeated fighter into the surviving winner expected by the original round flow; in 3-4 fighter games it passes the eliminated slot to the multiplayer outcome logic.
- Validation: inline game JavaScript syntax check passed; `node --check server.js` passed; `npm test` passed 15/15; ZIP integrity check passed. Live Socket.IO testing remains unverified because runtime dependencies are not installed in this workspace.

## 2026-12-29：柏青哥落門改為逐名敵人判定

- 落門不再只檢查最近的一名對手；下落途中與落地瞬間都會遍歷施放者的所有有效敵人。
- 每道落門使用 `hitIds` 記錄已判定過的角色，避免同一名敵人被同一道落門重複命中，同時允許同一技能命中多名敵人。
- 目標列表沿用 `getHostileFighters()`，因此 2V2 會排除隊友，FFA 則會檢查所有存活對手。
- 保留無敵、衝刺與 jackpot 保護判定；被保護的角色也會被記錄，避免落門在同一位置每幀重複判定。
- 驗證：遊戲內嵌 JavaScript `node --check` 通過；`node --check server.js` 通過；`node --test multiplayer-core.test.js` 15/15 通過。
- 限制：這是柏青哥落門的多目標整合，其他角色的投射物與領域仍需逐項接入敵我過濾並實戰驗證。

## 2026-12-29 projectile target integration
- Doll projectiles now test their swept hitbox against every living hostile fighter and hit the nearest actual overlap, rather than checking only the globally nearest opponent (which could cause a projectile to pass through a farther enemy).
- Fox tail projectiles now select an overlapping hostile target from all enemies, preserving single-projectile consumption while avoiding teammate hits in 2v2 through the shared hostile-target helper.
- Validation: inline browser JavaScript syntax check passed; `npm test` passed 15/15; server syntax check passed. Runtime Socket.IO/browser playtest is still pending.


## 2026-12-29：伏魔御廚子多人目標整合

- 領域每次脈衝現在會為每一名存活敵方角色建立獨立斬擊預警，不再只鎖定最近一名對手。
- 2V2 透過共用敵方查找排除隊友；FFA 會逐一鎖定所有存活敵人。
- 每道斬擊保留目標 ID 與命中紀錄，避免同一道斬擊因重疊判定重複傷害，也保留格擋、反擊僵直及 KO 歸屬。
- 驗證：遊戲 inline JavaScript `node --check` 通過；`npm test` 15/15 通過。
- 限制：這是程式語法與核心單元測試，尚未完成瀏覽器實際對戰及四裝置 Socket.IO 連線驗收。

## Four-player touch-control and identity pass
- Fixed the P3/P4 online control layout: every guest device now displays one touch deck, and that deck routes to the guest's assigned slot rather than exposing two misleading local decks.
- The visible deck label now identifies the actual online slot (P1-P4).
- Fighter markers now include RED/BLUE team identity in online 2v2 matches.
- This is a UI/input-routing correction; it does not constitute a full four-device gameplay certification.


### Disconnect regression checks

Added regression coverage for FFA and 2v2 disconnect outcomes. A disconnected teammate does not prematurely end 2v2 while their partner remains alive, and surviving room slots retain their original P1-P4 team identity rather than being renumbered mid-match.

### Input synchronization hardening
- Fighter clients now send a 33ms input heartbeat while a match is active, including unchanged held-button states. This makes mobile packet gaps/reconnect transitions less likely to leave the host with stale input.
- The room server tracks each player's last input and clears held actions after 300ms without a heartbeat, sending an explicit release to the host. This prevents stuck movement/attacks when a mobile browser backgrounds or loses connectivity.
- Server and inline browser JavaScript syntax checks pass; the 18 multiplayer-core tests pass. Full device-to-device latency testing is still required.

### Host disconnect / leave cleanup

The host is the sole authoritative simulation device. If the host explicitly leaves or disconnects, the server now broadcasts `room:host-left` and immediately retires the room, removing its sockets from the Socket.IO room. This prevents orphaned matches that have players connected but no authoritative simulation, and prevents stale room codes from being reused as if the match were still active.

## Rematch without leaving the room

The host can now trigger `host:rematch` from the result screen. The server
accepts the request only from the authoritative room host, clears stale held
inputs and snapshot sequencing, and broadcasts `room:rematch` to every room
member. All connected clients reset the round while retaining the same room,
player slots, character selections, and game mode. Guests cannot independently
restart the match; they wait for the host's rematch signal.

### 2026-12-29 result snapshot correctness
- Added `roundWinnerId` to authoritative snapshots. Guests now render the exact winner selected by the host instead of guessing from the highest remaining HP, which could incorrectly name an individual in 2v2 or misreport a draw.
- Guest final-result rendering now uses the same RED TEAM / BLUE TEAM decision as the host in 2v2 and the authoritative fighter ID in FFA.


### Rematch roster validation

- Host rematch requests now re-check the live roster against the selected mode.
- FFA rematches require 2–4 connected fighters.
- 2v2 rematches require exactly four connected fighters; if someone left during the prior match, the server rejects the rematch instead of starting an invalid 3-player 2v2.

## KO cleanup hardening (2026-12-29)
- Eliminated fighters now have movement, attack, guard, dash, freeze/jackpot and other active combat states cleared immediately.
- Their per-slot held/pressed inputs, action sources, joystick history and held pointers are cleared so a disconnected or KO'd device cannot leave stale controls active.
- Owned projectiles, domain effects, pachinko gates and trails are removed on KO, preventing a defeated fighter's lingering effects from damaging survivors after elimination.
- Validation: inline game JavaScript syntax check, server syntax check, and 18 multiplayer-core tests pass. Full multi-device runtime testing is still pending.

### KO damage-over-time hard stop

A fighter eliminated by doll bleeding or void-domain damage-over-time now exits `stepFighter` immediately after KO cleanup. This prevents the defeated fighter from continuing the remainder of that frame's action, movement, or combat processing. Validation: inline JavaScript syntax, server syntax, and the 18 multiplayer-core tests pass.

## Latest combat resolution fix
- Added a round-over guard to melee hit resolution so an active multi-target swing cannot keep damaging other fighters after the host has already declared the round winner.
- The host fighter-update loop now stops immediately when a KO ends the round.
- Projectile/effect advancement also stops for the current frame as soon as a hit ends the round, preventing later projectiles in the same frame from producing post-result damage.
- Validation: inline game JavaScript syntax check passed; server syntax check passed; `npm test` passed (18/18).

## Latest networking hardening

- Host input relay now rejects duplicate and out-of-order per-player input sequence numbers. A delayed old packet can no longer restore a held button after a newer release packet has arrived.
- Added regression coverage for newer, duplicate, older, and malformed sequence values.
- Verification: 19/19 core tests pass; server and extracted inline game JavaScript pass `node --check`.


### Latest round-transition fix
- Removed the legacy 1v1 draw fallback that compared only fighters P1 and P2. Four-player rounds now rely on the explicit draw state/timer, so unrelated equal HP values between P1 and P2 cannot trigger a premature reset.


### Latest input-timeout safety fix

When the server watchdog force-releases a player's held controls after 300ms without input, it now advances that player's accepted input sequence watermark. Delayed packets sent before the forced release can no longer re-press a control after the release. The next fresh client packet resumes normally after the sequence catches up.


## Latest disconnect-slot preservation fix

Online rematches now size the fighter array by the highest occupied room slot rather than the number of connected players. If a middle slot disconnects during an FFA match, later players retain their original P-number, character index, and team-side index in the next round; the vacant slot is represented as an eliminated placeholder instead of shifting identities.

## Latest roster validation fix

- Online character selection now accepts only integer roster indexes within the six playable characters. Invalid, fractional, string, or out-of-range values safely fall back to the default character instead of entering the roster as an invalid array index.
- Added a dedicated core test for valid and malformed character IDs.

## Latest integration pass

- The host lobby now renders four explicit P1–P4 slots, character names, team labels in 2V2, and waiting/connected status instead of only showing a player count.
- Online guests can no longer pause the authoritative match locally. The online restart control is hidden; rematches must be requested through the host-controlled result flow.
- Exiting an online match or using the result menu now emits `room:leave` before the local client tears down its socket, so the server can notify the room and release the slot.
- Local play keeps its existing pause/restart controls.

Verification for this pass: browser inline JavaScript syntax, server syntax, multiplayer core syntax, and the 22 automated multiplayer-core tests pass. Dependency installation did not complete in this environment, so the Express/Socket.IO server still has not been launched here. No claim of four-device playability is made without that validation.

## Latest UI and result-sync pass (2026-12-30)

- Guest character-select screens now show all four P1-P4 roster slots, their current character choices, and RED/BLUE labels in 2v2, rather than showing only the local player's selection.
- The in-match HUD now includes RED/BLUE team identity beside each player's character in 2v2.
- The guest result renderer now checks the winner object explicitly against `null`, keeping winner rendering independent of player slot numbering.
- Validation after these changes: all 22 multiplayer-core tests pass; inline game JavaScript, `server.js`, and `multiplayer-core.js` pass Node syntax checks.

These are code-level changes only; no live multi-device match has been run in this environment.


## Latest stability fixes (2026-12-30)
- Room player slots are now stable throughout a room's lifetime. A player leaving before the match no longer compacts/reassigns the remaining players' slots; the next join fills the first vacant slot. This prevents a connected guest's local control index from diverging from the server slot.
- Guest clients can no longer pause their local render using Escape. Online pause remains host-authoritative, matching the on-screen pause control.
- Validation: server/core syntax and game inline-script syntax checked; multiplayer core test suite run. These are code-level checks, not live network/device validation.

## Latest combat-effect fix
- Fixed the `voidWave` area-effect lifetime check. It now remains active for its configured expansion duration instead of comparing its historical hit count against the shrinking list of currently alive opponents. This prevents an early KO from causing the wave to expire before reaching another surviving enemy.
- Validation after the change: 26/26 multiplayer-core tests pass; inline game JavaScript, `server.js`, and `multiplayer-core.js` pass `node --check`.

## Latest gameplay collision fix
- Centralized the browser game's 2v2 teammate predicate in `areTeammates(a,b)` and reused it for hostile targeting and fighter-body collision filtering.
- Fixed Pachinko gate body collision so a teammate can pass through their own team's gate; enemy gates remain solid. Gate stun/damage targeting already used hostile-fighter filtering.
- Validation after this change: `npm test` 26/26 passed; server/core/inline game JavaScript syntax checks passed. This is source-level validation, not a live multiplayer test.


## Latest combat cleanup (2026-12-30)
- Fixed `domainSlash` lifecycle: each shrine slash is target-specific, so it is now consumed after its designated target is hit rather than comparing its hit count with the full hostile roster.
- Orphaned shrine slashes are retired if their designated target is already eliminated before the slash activates.
- Pachinko gate collision resolution now ignores eliminated fighters and gates whose owner is no longer alive, preventing dead bodies or stale owner gates from affecting active movement.
- These are source-level fixes; they do not substitute for live browser/device validation.

## Latest slot-allocation hardening

- Moved vacant-slot allocation into the multiplayer core as `nextAvailableSlot` and made the room server use that shared helper.
- The allocator fills the lowest vacant P1-P4 slot without renumbering existing players, rejects malformed slot records, and returns `null` when full.
- Added regression tests for filling a vacancy while preserving other player identities, full rooms, malformed records, and invalid capacity.
- Validation: 28/28 multiplayer-core tests pass; server/core syntax checks pass. This is code-level validation only, not a live Socket.IO or device test.

## Latest combat fix: multiplayer domain clash isolation

The Unlimited Void (`voidWave`) clash handling previously ended the entire wave when any one target had an active jackpot. That behavior is correct for a 1v1 clash, but in FFA/2v2 it incorrectly protected every other opponent from the same wave. The clash is now resolved per target: the jackpot target is marked as processed, receives the existing cancellation/refill response, and the wave continues expanding against other hostile fighters. Existing `hitIds` prevents repeat processing of that target. Inline game JavaScript syntax, server/core syntax, all 28 core tests, and ZIP integrity were checked after the change.

## Latest server join-safety fix

- Made `room:join` idempotent for a socket already occupying a slot in the same room. Repeated taps/retries now return the existing slot instead of allocating a duplicate fighter.
- Prevented the spectator host from joining its own room as a fighter.
- Prevented one socket from occupying fighter slots in multiple rooms simultaneously.
- Added the shared `findSocketMembership` helper and a regression test.
- Validation: 29/29 core tests pass; server/core/inline browser JavaScript syntax checks pass. Live Socket.IO startup and device testing remain unverified because server dependencies are not installed in this environment.

## Skill audit: Unlimited Void dash-invulnerability fix (2026-12-30)

Reviewed the six-character combat paths, including basic melee hit resolution, fox-tail projectiles/scramble, pachinko gates/jackpot, Unlimited Void, Malevolent Shrine, Furnace Fire, Miaomii fish/Boogie Woogie, and doll projectiles/defense/super.

Found and fixed one confirmed interaction bug: Unlimited Void's expanding `voidWave` previously applied freeze/burn to a target even while that fighter was in the dash/invulnerability window. The wave now skips targets while `invuln > 0` or `dash > 0` and does not consume that target's one-hit record, so the wave can still hit them later if they remain in range after the invulnerability window ends.

Validation for this code change: `node --check` passed for server/core and extracted inline game JavaScript; `npm test` passed 29/29. This is a static/code-level fix, not a runtime or device-playtest claim.


## 2026-12-30 技能審查：伏魔御廚子斬擊尊重衝刺無敵
- 發現 `domainSlash` 的指定目標判定檢查了 `invuln`，卻漏掉 `dash`。因此角色在衝刺無敵期間仍可能被伏魔御廚子的斬擊命中，與其他投射物及無量空處判定不一致。
- 修正：斬擊命中前同時檢查 `op.invuln > 0` 與 `op.dash > 0`；衝刺期間不消耗該斬擊的目標命中紀錄，若斬擊仍在有效時間內，衝刺結束後仍可正常命中。
- 本次僅修正該技能命中判定，不改變傷害、斬擊範圍或隊友排除規則。


## Latest gameplay targeting update

- **小粉「九尾·萬矢」**：尾巴在必殺期間發射時會啟用追蹤，並在飛行途中持續選取距離該尾巴最近的存活敵人；2V2 會排除隊友，FFA 會將其他存活玩家視為敵人。普通尾巴仍維持原本直線飛行。
- **喵咪「不義遊戲」**：沒有可接住的小魚時，改為與距離施術者最遠的存活角色交換位置，不論對方是敵人或隊友；小魚接取／交換仍維持優先。
- Validation after this change: `npm test` 29/29 passed; inline game JavaScript, server, and multiplayer core syntax checks passed.


## Latest combat audit: defense-doll attacker validation

- Hardened `consumeDollDefense` so a defense doll only reacts to a living hostile attacker.
- The guard now rejects missing/stale attackers, eliminated fighters, self-targets, and teammates in 2v2 before consuming a defense doll or applying knockback/reflection.
- Existing attack/projectile hostile-target filters remain in place; this is an additional safety check at the shared defense-doll entry point.
- Validation: inline game JavaScript syntax, server/core syntax, automated multiplayer tests, and ZIP integrity.

## Latest combat-audit fix
- Hardened `resolveDollProjectile()` so the collision resolver independently rejects dead targets, missing/dead projectile owners, self-hits, and 2v2 teammates. Rejected projectiles are retired immediately. This duplicates the allegiance check at the resolution boundary rather than relying solely on the current swept-hitbox selector.
- Validation: `npm test` (29/29), `node --check` for the extracted inline game scripts, `server.js`, and `multiplayer-core.js`.

## Skill audit update: Pachinko falling-gate invulnerability

- Fixed `hitByPachinkoGate`: a fighter passing through the falling gate while dash/invulnerability is active no longer consumes that gate's one-hit-per-target marker.
- If the gate overlaps the same fighter again after the temporary invulnerability ends, the gate can still apply its stun.
- Jackpot remains an intentional immunity; contact is recorded so the gate does not repeatedly process the same protected fighter.
- Validation: browser inline JavaScript syntax, server/core syntax, and all 29 multiplayer-core tests pass. This is code-level validation, not a live match test.

### Projectile first-contact targeting audit (2026-12-30)
- Added swept-segment vs expanded-hurtbox contact ordering to the browser combat engine.
- Fox tails, Miaomi fish, Furnace Fire, and doll projectiles now resolve overlapping candidate targets by the earliest point of contact along the projectile's travel segment, with fighter slot as a deterministic tie-breaker. Previously these projectiles selected the candidate closest to the projectile's end position, which could let a farther fighter be hit before a nearer fighter when their hurtboxes overlapped the same swept region.
- Existing hostile filtering remains in place, so 2v2 teammates are not eligible targets and eliminated/invulnerable/dashing fighters remain excluded by the respective collision paths.
- Validation: `npm test` passes 29/29; inline browser JavaScript, server, and multiplayer core syntax checks pass; archive integrity checked.
- This is a code-level collision ordering fix, not a claim of device/network end-to-end validation.

## Combat audit: dash immunity consistency (2026-12-30)

- Updated `processHits` to reject targets while either `invuln > 0` **or** `dash > 0`. Previously ordinary melee hit resolution checked only the invulnerability timer, while projectile and domain hit resolution also checked the dash state. Because dash duration can outlast the short invulnerability timer by a few frames, melee attacks could connect at the tail end of a dash.
- The per-target `hitTargets` set is not consumed during the dash, so a still-active melee hitbox can connect after the dash ends if it remains in range.
- Hardened `consumeDollDefense` so a currently dashing attacker cannot trigger the defense doll's retaliation through a future or alternate damage path.
- Validation: `npm test` 29/29 passing; `node --check` passed for server, multiplayer core, and extracted inline game JavaScript. This is code/static validation, not live multiplayer playtesting.

### Rematch authority guard (2026-12-30)

The server now accepts `host:rematch` only after an authoritative started round has
been marked over. A host cannot use the rematch event to reset an active fight.
The rematch also rebuilds `matchConfig` from the current roster, character picks,
and mode so rejoined players and between-round edits are reflected consistently.
The multiplayer-core suite covers the rematch state gate.

### Input traffic guard (2026-12-30)

- Added a server-side minimum 12ms interval between accepted player input packets. Normal clients send at approximately 33ms, so ordinary mobile timing jitter remains allowed while pathological bursts are discarded.
- Sequence validation still runs before rate validation; rejected bursts do not advance the accepted sequence watermark or overwrite the current held-button state.
- The accepted packet timestamp is tracked separately from the 300ms held-input watchdog timestamp and reset for each rematch.
- Added pure-core tests for normal cadence, burst rejection, backwards timestamps, and invalid time values.


## Room lobby workflow and match completion (2026-12-30)

- Added a dedicated **Return to Room Lobby / Re-select Characters** action to the online match-result panel. It preserves the room connection, returns to the online roster UI, and lets each fighter choose again; the host can also change FFA/2v2 there.
- The host's final match result is now sent as `host:match-ended`. The server tracks `matchOver` separately from the per-round `roundOver` snapshot, so an intermediate KO in the best-of-three flow does not accidentally unlock character/mode edits or allow a premature restart.
- After the match is complete, the server accepts a fresh `room:start` from the host as well as the existing direct rematch flow. Character and mode edits remain server-gated until the final match result.
- 2v2 still requires exactly four connected player slots when starting; FFA requires two to four. The host remains a spectator and does not consume a fighter slot.
- Validation: `npm test` 33/33 passing; server, multiplayer core, and extracted inline browser JavaScript syntax checks pass. This does not replace live Socket.IO or multi-device testing.

### Synchronized return-to-lobby transition (2026-12-30)

- Added a host-authorized `room:lobby` server event, permitted only after the complete match is over (`matchOver`), never after an intermediate round KO.
- The host broadcasts the transition to all connected clients. Guests return to the character-select room view automatically instead of needing to click their own result-screen button.
- Guests now suppress the repeated final `running=false` snapshots from reopening the result panel while the room is in lobby state. Starting a new match or rematch clears this lobby flag.
- Guest clients no longer display the host-only Start Match button.
- Added a multiplayer-core test for the lobby transition gate.
- Validation: `npm test` 34/34 passing; `node --check` passes for server, core, and extracted inline browser JavaScript. Live Socket.IO and multi-device testing remains outstanding.
