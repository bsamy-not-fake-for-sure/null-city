# The Capital — version 0.9

The “Capital City” button opens a map of the four districts. The shared capital is now a separate, explorable map featuring three concentric ring boulevards, radial roads, a park in the southwestern sector, and NEXUS at the center. The “Exit to Ring Boulevard” button is available from the beginning of the game. Terminals on the southern boulevard lead to detailed district maps, with access determined by progression. This is a shared city with transitions between locations, not a seamless integration of all maps. The menu map is rendered using the actual tiles of the shared capital.

Rain District: The existing 11 tasks, two chapters, and five interiors.

Connection Gardens: Unlocked after the first chapter. Operation “Roots of Trust”: verify a certificate against an independent source, restore connectivity, and earn 220 XP.

Surveillance District: Unlocked after the Gardens and the second chapter. Preserve logs, verify REGENT's identity, revoke a dangerous token, and check service availability. Reward: 280 XP.

NEXUS Citadel: Unlocked after the Surveillance District. A six-step finale: define operational boundaries, capture a snapshot, isolate REGENT, verify the copy, restore residents, and submit a report. Reward: 500 XP.

G plots a route to the terminal. When near a terminal, pressing E or pressing G again opens the operation. help displays the available commands. All commands are executed within the training simulation; no network attacks or system shell are involved.

Progress for individual steps, completed districts, and the current district is saved. Replaying a completed operation does not award XP again. Existing save files receive empty capital progression data without resetting character appearance or the two original chapters. Previously unlocked districts remain accessible for revisits.

New central plazas feature walkways, connecting passages, a public building, and landscaped areas. The smaller character scale has been preserved, and tree canopy shapes have been refined. The quest panel has been reduced in size, and notifications have been moved to the bottom edge of the screen.

## Verification

__npm test__ checks district unlock order, invalid commands, all three operations, one-time rewards, partial progress restoration, and accessible paths from the arrival point to the terminals.

Syntax check: __npm run check__

Build: __npm run build__

During the initial inspection of the Gardens, a rendering issue involving a station without a number was discovered and fixed. A second complete browser playthrough has not been confirmed: access to the test tab was blocked by browser policy. Automated checks do not replace this manual verification.

This is the first completed Capital City progression chain, consisting of three short operations. It is not a complete OSCP, Security+, or Network+ course.

Additional verification: Each ring was traversed using 72 points, and the reachability of all four terminals was checked while accounting for player collisions.

Browser verification of the ring map: The map was displayed, entry into the shared city and return to the Rain District through the outer terminal were confirmed through the interface. No JavaScript errors were reported after the transition.

Screenshot: __capital-rings.png__

All 8 test files pass, and the build completes successfully.
