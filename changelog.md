# Changelog
## 1.3.3
- Adapted code to be compatible with Firefox.

## 1.3.2
- Fixed bug that prevented extension from working on certain https-only websites.


## 1.3
- Added Data tab to Options Page, allowing users to view, edit, & delete their profile data.
- Fixed email button
- Updated About tab on Options page

## 1.2
- Resolved failure to load cookie profile for certain url formats
- Added Options page with Changelog information

## 1.1
- Fixed edit button

## 1.0
- Initial Release
## 1.5.1 (2026)
- Reworked popup: clear profile list with account name, cookie count and save/switch/rename/delete actions
- Profiles are keyed by exact hostname (no more subdomain mixing)
- Save-now marks the new profile as active, so switching cannot overwrite other profiles
- Cookie replacement awaits every remove/set and rolls back on failure
- Added "clear local cookies without notifying the site" for safe account switching
- Added real-time account detection: current/unsaved state is derived from the live session
- Fixed duplicated event bindings and initialization race conditions
