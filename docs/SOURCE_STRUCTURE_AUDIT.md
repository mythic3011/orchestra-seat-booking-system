# Source structure audit

Run from the repository root:

```sh
rtk proxy node backend/scripts/audit-source-structure.mjs
```

Snapshot: working tree based on `926f8acb6a334d2d9b45f5b197fe2c6ac09601ff`. File hashes in [the inventory](SOURCE_STRUCTURE_AUDIT.json) identify the actual source scanned.

Parsed 558/558 JavaScript/JSX/CJS/MJS files; 6980 functions; 75 duplicate-body groups above the size threshold.

Structural parsing only. Branch score includes decisions, logical operators, loops and catch clauses, excluding nested functions. It is not an asymptotic complexity proof or semantic review. Exact AST body hashes preserve identifiers and literals; small bodies are excluded. HTML, CSS, SQL, shell, dependencies and ignored untracked files are outside this inventory.

## Candidates requiring direct source review

| Source | Function | Branch score | Nested loops |
| --- | --- | ---: | ---: |
| backend/src/db/data/bookings.js:783 | generateBookings | 40 | 1 |
| backend/src/services/bookingService.js:488 | <anonymous> | 34 | 1 |
| frontend/src/services/validationService.js:272 | getValidationErrors | 33 | 1 |
| frontend/src/pages/admin/performanceDetails/interaction.js:46 | <anonymous> | 33 | 0 |
| backend/src/utils/seatIdHelper.js:149 | validateSeatTicketStructure | 30 | 1 |
| frontend/src/pages/user/ProfilePage.js:52 | render | 29 | 0 |
| backend/src/services/venueService.js:179 | <anonymous> | 28 | 2 |
| frontend/src/pages/admin/seatsManagement/editing.js:443 | apply | 27 | 1 |
| frontend/src/utils/booking/seatMapGenerator.js:22 | layoutSeatMarkup | 27 | 0 |
| e2e-role-tests/scripts/monitorProduction.js:322 | runMonitoring | 26 | 0 |
| backend/src/services/performanceService.js:392 | <anonymous> | 26 | 1 |
| frontend/src/components/VenueLayoutEditorSVG.js:93 | renderSVGPreview | 25 | 2 |
| frontend/src/components/booking/BookingCard.js:90 | renderGrid | 25 | 0 |
| frontend/src/pages/admin/performanceDetails/showtimeBookings.js:337 | loadBookingData | 25 | 0 |
| frontend/src/pages/user/booking/submission.js:35 | submitBooking | 25 | 0 |
| frontend/src/pages/admin/performanceDetails/renderChrome.js:523 | <anonymous> | 25 | 0 |
| frontend/src/services/storageService.js:204 | set | 25 | 0 |
| frontend/src/utils/seatStatusCalculator.js:26 | buildSeatStatusMap | 25 | 2 |
| backend/src/db/data/bookings.js:417 | generateSoldOutPerformance | 24 | 1 |
| frontend/src/pages/admin/seatsManagement/data.js:25 | handleURLParamsChange | 24 | 0 |
| frontend/src/components/venueLayout/preview.js:71 | updatePreview | 23 | 2 |
| backend/src/db/data/bookings.js:226 | selectSeatsForBooking | 23 | 0 |
| frontend/src/utils/ui/seatMapTooltip.js:71 | <anonymous> | 23 | 0 |
| frontend/src/utils/reports/ticketGenerator.js:43 | generatePDFDefinition | 22 | 0 |
| backend/src/services/bookingService.js:159 | <anonymous> | 22 | 1 |
| frontend/src/components/admin/PerformanceWizardHandler.js:812 | saveCurrentStep | 22 | 0 |
| backend/src/utils/seatIdHelper.js:262 | <anonymous> | 22 | 0 |
| backend/src/models/Booking.js:101 | <anonymous> | 22 | 0 |
| backend/src/db/data/mockDataValidator.js:180 | handleEdgeCases | 22 | 0 |
| frontend/src/pages/admin/SettingsPage.js:678 | showTicketTypeModal | 21 | 0 |

## Exact body duplication candidates

- backend/src/middleware/validators/performanceValidators.js:163 (<anonymous>); backend/src/middleware/validators/performanceValidators.js:254 (<anonymous>)
- backend/src/middleware/validators/performanceValidators.js:177 (<anonymous>); backend/src/middleware/validators/performanceValidators.js:267 (<anonymous>)
- backend/src/utils/SeatNumberingSystem.js:15 (getSectionMeta); frontend/src/utils/SeatNumberingSystem.js:13 (getSectionMeta)
- backend/src/utils/SeatNumberingSystem.js:65 (getRowOverride); frontend/src/utils/SeatNumberingSystem.js:53 (getRowOverride)
- backend/src/utils/SeatNumberingSystem.js:142 (shouldSkipIndex); frontend/src/utils/SeatNumberingSystem.js:165 (shouldSkipIndex)
- backend/src/utils/SeatNumberingSystem.js:155 (isSeatEmpty); frontend/src/utils/SeatNumberingSystem.js:178 (isSeatEmpty)
- backend/src/utils/SeatNumberingSystem.js:341 (computeEffectiveCapacity); frontend/src/utils/SeatNumberingSystem.js:118 (computeEffectiveCapacity)
- backend/src/utils/SeatNumberingSystem.js:372 (<anonymous>); frontend/src/utils/SeatNumberingSystem.js:198 (<anonymous>)
- backend/src/utils/SeatNumberingSystem.js:393 (<anonymous>); frontend/src/utils/SeatNumberingSystem.js:219 (<anonymous>)
- backend/src/utils/SeatNumberingSystem.js:402 (<anonymous>); frontend/src/utils/SeatNumberingSystem.js:228 (<anonymous>)
- backend/src/utils/SeatNumberingSystem.js:421 (<anonymous>); frontend/src/utils/SeatNumberingSystem.js:251 (<anonymous>)
- backend/src/utils/imageUploadLogger.js:90 (formatFileSize); e2e-role-tests/scripts/monitorProduction.js:58 (formatBytes)
- backend/src/utils/stringUtils.js:13 (slugify); e2e-role-tests/utils/seatIdHelper.js:1 (slugify); frontend/src/utils/seatIdHelper.js:3 (slugify)
- backend/src/utils/venueUtils.js:54 (toLetters); frontend/src/components/VenueLayoutEditorSVG.js:353 (toLetters); frontend/src/components/admin/venueEdit/numbering.js:574 (toLetters); frontend/src/components/venueLayout/markup.js:488 (toLetters)
- e2e-role-tests/e2e/admin-performance-full.spec.js:328 (<anonymous>); e2e-role-tests/e2e/admin-performance-full.spec.js:953 (<anonymous>)
- e2e-role-tests/kiro-test-runner.js:81 (printSummary); e2e-role-tests/run-tests.js:131 (printSummary)
- e2e-role-tests/utils/seatIdHelper.js:17 (extractSection); frontend/src/utils/seatIdHelper.js:35 (extractSection)
- e2e-role-tests/utils/seatIdHelper.js:35 (extractRow); frontend/src/utils/seatIdHelper.js:69 (extractRow)
- e2e-role-tests/utils/seatIdHelper.js:60 (parseSeatId); frontend/src/utils/seatIdHelper.js:107 (parseSeatId)
- frontend/src/components/DataTable.js:20 (safeUrl); frontend/src/components/data/DataTable.js:14 (safeUrl)

## Parse failures

None.

Per-file semantic review remains unproven by this artifact. Findings and runtime qualification belong in the dated review follow-up report.
