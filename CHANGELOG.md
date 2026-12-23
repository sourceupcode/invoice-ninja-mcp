# Changelog

## [0.8.0](https://github.com/sourceupcode/invoice-ninja-mcp/compare/v0.7.0...v0.8.0) (2026-12-23)


### Features

* **guard:** default-deny update-time-entry alongside the other task mutations ([8c19403](https://github.com/sourceupcode/invoice-ninja-mcp/commit/8c1940331f748bdaaf52a11d0ed7a2dc7b935242))
* **tasks:** add byte-preserving time-log entry patch core ([833693a](https://github.com/sourceupcode/invoice-ninja-mcp/commit/833693ad2680548825f0d17767e45daa0a72d998))
* **tasks:** add update-time-entry for surgical time-log edits ([b2f29ed](https://github.com/sourceupcode/invoice-ninja-mcp/commit/b2f29ed3d4bc71879c78eeaaa6111ebe3805ff90))
* **tasks:** return stored time-log entries verbatim from get-task ([8f0b71d](https://github.com/sourceupcode/invoice-ninja-mcp/commit/8f0b71dc2c25ac5e98284cbedd80d46db74e6de2))


### Bug Fixes

* **tasks:** prove the edit landed, never bless an unverified write ([85c989f](https://github.com/sourceupcode/invoice-ninja-mcp/commit/85c989fc472ac428206edff5cc783559e38f4221))

## [0.7.0](https://github.com/sourceupcode/invoice-ninja-mcp/compare/v0.6.2...v0.7.0) (2026-11-24)


### Features

* **invoices:** let add-invoice-line set the row's item type ([cdf4f53](https://github.com/sourceupcode/invoice-ninja-mcp/commit/cdf4f53b3402f2930735b2413e4d4b8335ecd398))

## [0.6.2](https://github.com/sourceupcode/invoice-ninja-mcp/compare/v0.6.1...v0.6.2) (2026-11-24)


### Bug Fixes

* **ci:** let packageManager pick the pnpm, not the action ([73ce9a1](https://github.com/sourceupcode/invoice-ninja-mcp/commit/73ce9a19ddc3bafb31d6a13f30a08f3a44b0d872))
* **invoices:** show what backs a line, and stop a stale cent failing every edit ([85ad0bd](https://github.com/sourceupcode/invoice-ninja-mcp/commit/85ad0bd6b53c24e8eabc30be717a29ee9fc03878))
* **repo:** pin the package manager so a local pnpm cannot rewrite the lockfile ([c2574e3](https://github.com/sourceupcode/invoice-ninja-mcp/commit/c2574e3a5b9ca584a67fcd5b982b5001e68b6fd9))

## [0.6.1](https://github.com/sourceupcode/invoice-ninja-mcp/compare/v0.6.0...v0.6.1) (2026-11-24)


### Bug Fixes

* **containerfile:** fetch Node from the versioned dist path ([7c617a8](https://github.com/sourceupcode/invoice-ninja-mcp/commit/7c617a8f027ae8fe2712689d0c255198f981df8f))
* **release:** one unbuildable historical tag must not block the newest image ([a88402a](https://github.com/sourceupcode/invoice-ninja-mcp/commit/a88402ad0410941f2058df114147b9b698721052))

## [0.6.0](https://github.com/sourceupcode/invoice-ninja-mcp/compare/v0.5.1...v0.6.0) (2026-11-24)


### Features

* **invoices:** add add-invoice-line for safe line appends ([dd09ec1](https://github.com/sourceupcode/invoice-ninja-mcp/commit/dd09ec1f5a215e85f905cf33185d716213cc6a8e))
* **invoices:** add line-append helper and add-line guards ([a501224](https://github.com/sourceupcode/invoice-ninja-mcp/commit/a5012245b050381531052d4139bfa4f742ef0494))
* **tools:** add list-projects, list-users and server-status ([48aa92a](https://github.com/sourceupcode/invoice-ninja-mcp/commit/48aa92a23f2b40bb41bc99279f258e2ac24fed88))


### Bug Fixes

* **ci:** test the newest release image in the backfill path, and word one report precisely ([c5f26df](https://github.com/sourceupcode/invoice-ninja-mcp/commit/c5f26df79bdb0736b84c7f960332ade786d69511))
* **guard:** default-deny add-invoice-line alongside the other invoice mutations ([61a2b6c](https://github.com/sourceupcode/invoice-ninja-mcp/commit/61a2b6c298a7c076fb8912661608ec076f67c170))
* **guard:** route a refused write to the operator instead of ending the request ([1938508](https://github.com/sourceupcode/invoice-ninja-mcp/commit/19385084d5d24cf3e91fe09203d8d60211bd694f))
* **tasks:** stop rewriting a supplied time_log and borrow client_id for invoice_id ([8268572](https://github.com/sourceupcode/invoice-ninja-mcp/commit/8268572a8eaeab72612c30a81c4bc8998a4104b7))

## [0.5.1](https://github.com/sourceupcode/invoice-ninja-mcp/compare/v0.5.0...v0.5.1) (2026-11-11)


### Bug Fixes

* **tasks:** always send the existing time_log when updating a task ([3139cb5](https://github.com/sourceupcode/invoice-ninja-mcp/commit/3139cb517374c897d6654ed11f209ba8560c3a84))
* **tasks:** carry the task description into time_log entry notes ([#11](https://github.com/sourceupcode/invoice-ninja-mcp/issues/11)) ([459a355](https://github.com/sourceupcode/invoice-ninja-mcp/commit/459a355969590c5bac0fb6a40b1896ed38e88c8d))

## [0.5.0](https://github.com/sourceupcode/invoice-ninja-mcp/compare/v0.4.1...v0.5.0) (2026-11-05)


### Features

* **invoices:** add update-invoice-item for safe single-line edits ([a5feae3](https://github.com/sourceupcode/invoice-ninja-mcp/commit/a5feae383b4affa9a32ea229bed7f1673889210b))

## [0.4.1](https://github.com/sourceupcode/invoice-ninja-mcp/compare/v0.4.0...v0.4.1) (2026-11-05)


### Bug Fixes

* **guard:** make INVOICE_NINJA_ALLOWED_TOOLS additive, not a replacement list ([e7790a0](https://github.com/sourceupcode/invoice-ninja-mcp/commit/e7790a0230c1359614c0974dee45ed5e781b31bf))
* **tasks:** write the per-entry note into the time_log note slot ([64af881](https://github.com/sourceupcode/invoice-ninja-mcp/commit/64af881af5f016a035b52820c11c62bb13f6e6a2))

## [0.4.0](https://github.com/sourceupcode/invoice-ninja-mcp/compare/v0.3.0...v0.4.0) (2026-11-05)


### Features

* **tasks:** show the invoice's itemized line items, and fix four display defects ([ed51b97](https://github.com/sourceupcode/invoice-ninja-mcp/commit/ed51b97dd4c3949d5d9a0bc31065f54cdd81ed7f))

## [0.3.0](https://github.com/sourceupcode/invoice-ninja-mcp/compare/v0.2.0...v0.3.0) (2026-11-05)


### Features

* **tasks:** register time entries as individual tasks, keeping their notes ([7a91193](https://github.com/sourceupcode/invoice-ninja-mcp/commit/7a911930a26e6b5a9249ba4069c286955c76b641))

## [0.2.0](https://github.com/sourceupcode/invoice-ninja-mcp/compare/v0.1.2...v0.2.0) (2026-11-05)


### Features

* **tasks:** add task tools, including tasks-for-an-invoice ([9dcc510](https://github.com/sourceupcode/invoice-ninja-mcp/commit/9dcc510b58cd6b424a38f2c4cc2c6c274d0e12ed))

## [0.1.2](https://github.com/sourceupcode/invoice-ninja-mcp/compare/v0.1.1...v0.1.2) (2026-11-04)


### Bug Fixes

* **ci:** detect the release tag from the merge push, not the release event ([d74fece](https://github.com/sourceupcode/invoice-ninja-mcp/commit/d74fece4ff72cbf1ab92d4738930b3e3a5d457b3))
* **ci:** prevent release-PR approval runs at the trigger, not the job ([d71393a](https://github.com/sourceupcode/invoice-ninja-mcp/commit/d71393a7a180855a4e96e41d0fe65f048be943d4))
* **ci:** publish release images in the release run, reconciling every tag ([1a7e146](https://github.com/sourceupcode/invoice-ninja-mcp/commit/1a7e146fb8a0258c98d0546a3a682a3dcf5945c0))
* **ci:** stop release-PR runs piling up as action_required ([1092a39](https://github.com/sourceupcode/invoice-ninja-mcp/commit/1092a391a3c678f3d50545dd3a02f058ae9affc2))
* **deps:** upgrade every dependency to its current release ([692eedb](https://github.com/sourceupcode/invoice-ninja-mcp/commit/692eedb568c51b3c7424d9c0b7bfe066cd2b3ecb))

## [0.1.1](https://github.com/sourceupcode/invoice-ninja-mcp/compare/v0.1.0...v0.1.1) (2026-11-04)


### Bug Fixes

* **ci:** publish semver image tags from the release event, not the tag push ([dbd38b3](https://github.com/sourceupcode/invoice-ninja-mcp/commit/dbd38b36bfb9cf9e1a25003cfeac5332b989c2aa))

## [0.1.0](https://github.com/sourceupcode/invoice-ninja-mcp/compare/v0.0.0...v0.1.0) (2026-11-04)


### ⚠ BREAKING CHANGES

* the server no longer speaks stdio. The entrypoint now listens on MCP_PORT (default 8000) at MCP_PATH (default /mcp) and speaks MCP streamable-HTTP, so launching it as a stdio subprocess — how upstream is meant to be used from a local MCP client config — no longer works. Use the HTTP endpoint instead.

### Features

* serve MCP over streamable-HTTP and block mutating tools by default ([e8c3e24](https://github.com/sourceupcode/invoice-ninja-mcp/commit/e8c3e24a3431d2bd0727a9c8bc2772ee0659c571))

## Changelog
