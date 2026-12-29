# NEON RUMBLE Online

## Online authoritative synchronization update
- Host runs the authoritative combat simulation.
- Guest inputs are relayed to the host.
- Host publishes combat snapshots at 20 Hz; the guest renders the received state and does not independently simulate combat.
- Snapshots include fighters, combat effects/projectiles, trails, dust, floating texts, pachinko gates, timers, round state and match state.
- Local two-player mode remains on the original local simulation path.

Deploy by replacing the five project files in the GitHub repository. Render should redeploy automatically.
