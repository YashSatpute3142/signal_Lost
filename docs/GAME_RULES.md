# Signal Lost: Game Rules (v1, approved)

Numbers are starting values and can be tuned after playtesting.

## Explorer
- Health: 100, no healing
- Speed: 4 tiles/s; 6 tiles/s sprinting (no stamina)
- Vision radius: 5 tiles with flashlight, 2 without
- Flashlight battery: 10 minutes of use; 2 spares on the map (+50% each)
- Electrical hazard: 25 damage, then 2 s of protection

## Mission flow
1. 20-minute timer starts; Explorer is in the entry corridor.
2. Explorer finds the access card.
3. Operator can unlock the security door only after the card is collected.
4. Passing through the door triggers the power failure: lights and cameras off, alarm on.
5. Explorer holds E for 5 s to restart the generator.
6. Research data can be collected (optional).
7. Explorer reaches extraction.

## Outcomes
- Success: escaped with research data
- Partial success: escaped without it
- Failure: health reaches 0 or time runs out
- Abandoned: a disconnected player does not return within 60 s (timer is paused meanwhile)

## Radio signal
| Condition | When | Text | Voice |
|---|---|---|---|
| Normal | Power on | Instant | Clear |
| Weak | Power failure | 2 s delay | Static effect |
| Critical | Near damaged equipment | 5 s delay | Off |

Emergency signals always arrive instantly.

## Decisions made in Chat 8 (owner approved, 18 December 2026)
- Power failure starts when the Explorer passes the security door. All 5 cameras go off, the alarm is on, the radio is Weak, the Operator cannot unlock doors. Restarting the generator reverses all of it. Only the Explorer can restart the generator.
- Critical radio means within 3 tiles of a hazard (checked on the server).
- Inventory holds only the access card and the research data. A spare battery is used the moment it is picked up: +50%, never above 100%.
- Generator: hold E for 5 seconds; letting go or walking away cancels it. Research data and extraction: one E press. Extraction only after the generator runs.
- A failed mission keeps the points for what was done (generator, logs, samples), with no escape, time or health bonus.

## Decisions made in Chat 8, second round (owner approved, 19 December 2026)
- Lockdown: from the power failure the Explorer has 4 minutes (`MISSION.LOCKDOWN_MS`) to restart the generator. Both players see the countdown. At zero the facility locks down and the mission fails.
- Terminals (two): work only once the power is back. The Explorer asks, the Operator approves, then the Explorer holds E for 4 seconds. Both logs are needed before extraction opens.
- Research samples: three, in three rooms, optional. SUCCESS needs all three; fewer is PARTIAL_SUCCESS.
- Second keycard: in the Server room. The extraction bay door is locked and electronic and needs that card; the Operator unlocks it (power needed).
- After a mission both players see the score, then choose Play again (a new lobby with the same two players, roles chosen there as before) or Leave game.

## Score
500 generator + 150 per terminal log (300) + 100 per research sample (300) + 500 escape + 1 per second left + 3 per health point. The most a mission can score is 3100.
