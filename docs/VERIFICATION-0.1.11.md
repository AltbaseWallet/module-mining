# Mining 0.1.11 verification

## Fixed behavior

Mining 0.1.9 and 0.1.10 checked for a module update once when their view opened.
The notification was only inside Advanced mining tools > Module. A view left
open did not discover a later release. The manual check also incorrectly
displayed "Mining module is up to date" when the host returned an error.

Mining 0.1.11 displays an available update on the Mining dashboard and in the
coin's Quick Start dialog. Review update opens the existing module settings.
An update is installed only when its installation button is pressed.
An unsuccessful check reports that update availability is unknown; a host
connection failure is also displayed. No error is presented as "up to date".

An open, visible Mining view checks again after 15 minutes. Failed checks
retry after 5 minutes, bypassing the host's cached error. Hidden views wait
until visible again. Concurrent checks share one request. The dashboard's
Refresh and the settings' Check for updates buttons explicitly request a
fresh check.

## Verification

- All 23 existing runtime and adapter tests passed.
- Five browser scenarios passed using the real module HTML and JavaScript
  with an isolated mocked wallet bridge: dashboard and Quick Start visibility,
  explicit installation, HTTP/bridge errors, retry and request coalescing,
  discovery in an already open view, and hidden-view handling. The test runner
  reports six passing tests including the parent test.
- The browser scenarios use a synthetic public address and mocked update
  versions. They do not launch miners or access user wallets.
- The Nonsense adapter, worker manager, catalog, wallet host and gateway are
  unchanged from 0.1.10. Its prior two-worker Linux checks remain applicable.
- Packaging is pinned to one CPU and retains the existing signed module
  format for Windows x64, Linux x64, macOS x64 and macOS arm64.

Browser regression checks are separate from the runtime tests:

```sh
node --test tests/update-ui.test.cjs
```

They require `playwright-core` and a Chromium installation. Optionally set
`ALTBASE_PLAYWRIGHT_PATH` and `ALTBASE_CHROME_PATH` to existing installations.
`ALTBASE_UI_EVIDENCE_DIR` enables synthetic-data screenshots.

## Existing installations and external limits

An already installed 0.1.9 or 0.1.10 module still has its previous interface
until updated. Open Mining > Advanced mining tools (sliders icon) > Module >
Check for updates, then use the displayed Update button. No wallet release
upgrade is required.

The wallet host checks GitHub's API without authentication. GitHub returned
HTTP 403 with an exhausted anonymous quota during this investigation.
This module update reports that failure accurately and retries later; it
does not bypass GitHub's quota or modify the wallet's HTTP implementation.
The older module caches check results for 15 minutes. Its manual Check for
updates button bypasses that cache, but cannot bypass a server-side limit.

The Windows SSH relay closed before an SSH banner on this pass, so native
Windows GUI verification was unavailable. macOS runtime verification was
not performed. Platform-independent UI checks do not imply native tests.

Public release download and old-to-new signed installation checks are
recorded separately in the release notes after publication.
