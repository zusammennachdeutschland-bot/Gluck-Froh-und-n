# Core-data SQLite plan note (Team 2, 2026-12-21) — NOT implemented

Core data (students/groups/lessons/finance in AppContext, mirrored
via storageService/localforage IndexedDB + capped localStorage
mirrors) was deliberately NOT migrated in the Dexie cache batch.
Moving it to SQLite needs a native APK change (Capacitor SQLite
plugin), a calculated migration with rollback (dual-write, read-back
verify per section, keep IndexedDB copy until device-confirmed),
and Abdo's explicit word. Until then: caches live in Dexie
(gluck-cache-db), bulky registries/backups are localforage-only
heavy keys, and localStorage keeps only small settings/flags plus
capped mirrors. Next step if approved: spike the plugin in a
separate APK, migrate one section (finance) behind a flag.
