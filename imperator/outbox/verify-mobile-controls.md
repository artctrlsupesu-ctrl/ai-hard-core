# Imperator report: verify-mobile-controls

Що підтверджено (код-аудит, read-only readings):
- Діялка miniapp/index.html гілки feat/void-space-miniapp (95–105, 382–415): joystick.visible (opacity:1, visibility:visible, pointer-events:auto), pointer events оглянуті в spawnDynamicJoystick/joy.addEventListener('pointerdown'), dx/dy з pointerMove пріоритетно для joystick (joystick.active) -> joystick.dx/joy.dy; дискретний прямий приціл (gc) -> touchAim.dx/touchAim.dy -> updateTouchAim; if (joystick.active) moveJoystick(e); else if (touchAim.active) updateTouchAim(e); currentAim() обирає джойстик/приціл/мишку; splitCells/ejectMass запускаються через currentAim(); loop (405+) для мобільної частини: joystick.active?joystick.dx*100:(touchAim.active?touchAim.dx*100:(mouseAimEnabled?mouse.x:0)) — віддає як move; при мультиплеєріопційно об’єднаний path: feed готовий dx/dy у WebSocket.send(move, …) якщо WebSocket.OPEN.
- game-room.js гілки feat/asterion-live-arena:

  • 1742–1805 — processWebSocketMessage (mobile path): data.dx/dy val. (clamp, finite), last_input_at throttling. sync_boosters блок: асинхронне читання з D1 (VoidPlayerBoosters/VoidPlayerBoosterEffects) і синхронізує player.speed_boost_until/…, відправляє booster_state назад.
  
  • 1805–1845 — move logic через player.input_dx/input_dy/player.input_boost/player.input_updated_at (store, serialize, startSimulationLoop()); chekc tied boost status etc.
  
  • 960–980 — movePlayerCells get values player.input_dx, player.input_dy, input_boost and URL speed_boost_until; також respawn resets input_dx/dx/dy/boost, then immediately uses those for respawn then movePlayerCells (block after respawn). Real client path then moves subject to clamp+speed factors.

Перехід ланцюжка: touch/pointer → joystick.dx/joy.dy OR touchAim.dx/touchAim.dy → player.input_dx/input_dy (WS/loop) → movePlayerCells. Код читання підтверджує механізми synh/dx/dy, serializations, WS state check, D1 qls (sync_boosters), input throttling.

На чому ще не перевірено на готельному телефоні (mobile):
- Фізична поведінка pointer (UA, нестандартні gesture, split taps, fast release).
- Порядок canvas pointerdown/pointermove/pointerup та pointer capture (особливо gc vs joy).
- Залежність від D1 (boosters, effets) без onboard check.
- Лімітуючі ub conditions (localStorage rates, server throttling).

Інші залишкові дефекти (field-of-view): при аналізі не зазначався очевидний off-by-one/логічний bug; причини прогинів (probe) мають бути верифіковані на пристрої.

## Execution metadata
- Tool execution status: `tools_executed`
- Tool calls: `7`
- Agent runs: `0`
- External actions: `false`
- Source commit: `701f29ce18ebe98010cb3322b317d5e0d75137ed`
- Processed at: `2026-12-21T11:11:37Z`
