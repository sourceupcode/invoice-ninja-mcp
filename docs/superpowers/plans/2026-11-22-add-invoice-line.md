# add_invoice_line Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an MCP tool that appends one line item to an existing invoice without disturbing the other lines.

**Architecture:** A pure helper in `src/helpers/invoice-items.ts` does the array work and the guards; the tool in `src/tools/invoices/` does GET → helper → PUT, mirroring `update-invoice-item.tool.ts`, which is already safe because it passes the raw `line_items` objects through untouched.

**Tech Stack:** TypeScript, Zod, `node --test` (Node 24 local, Node 26 in the image; type stripping works on both, no new dependencies).

**Spec:** `docs/superpowers/specs/2026-11-22-add-invoice-line-design.md`

## Global Constraints

- Branch from `origin/master`; the local checkout is 2 commits behind and predates the deployed v0.5.1.
- No new runtime dependencies. No test framework beyond `node --test`.
- Tool names use kebab-case in `createTool()` and snake_case in the args object, as neighbours do.
- Existing line items are passed through as the raw objects the API returned. Nothing re-validates them through a narrow schema.
- Version bumps come from release-please reading Conventional Commits: a `feat(invoices):` commit produces v0.6.0. No changeset files.

## Review Focus

A person hitting these will not be told by the happy path:

1. **Stored lines carry fields the schema has never heard of.** Adding a line must leave `task_id`, `date` and `unit_code` on every other line exactly as they were. Expected: the PUT body's first 59 entries are byte-identical to what the GET returned.
2. **The invoice is not a draft.** A sent, partial or paid invoice must refuse with no write at all. Expected: `isError: true`, the message names the status and Draft, and no PUT is issued.
3. **The total moves and nobody confirmed it.** Expected: refusal that states the old and new amounts, and no PUT.
4. **The GET fails.** Expected: refusal, no PUT, so a half-known invoice is never rewritten. Task 2 Step 1 states it; the pure helpers stay unaware of the API.
5. **`append_private_notes` or `after_line` is used.** Existing private notes are kept and the new text is appended on a new line; an `after_line` outside `1..items.length` refuses instead of silently appending.

---

## Task 1: Array helper and guards

**Files:**
- Modify: `src/helpers/invoice-items.ts`
- Create: `src/helpers/invoice-items.test.ts`
- Modify: `package.json` (add a `test` script)

**Interfaces:**
- Consumes: nothing new.
- Produces: `appendLineItem(items: Array<Record<string, unknown>>, line: NewLineItem, afterLine?: number): Array<Record<string, unknown>>`, `appendPrivateNote(existing: string | undefined, added: string): string`, and `addLineGuard(statusId: unknown, confirmed: boolean | undefined, before: number, after: number): string | null` (null means proceed, otherwise the refusal text), plus `export interface NewLineItem { notes: string; quantity: number; cost: number; date?: string; unit_code?: string; task_id?: string; product_key?: string }`. Task 2 calls all three.

- [ ] **Step 1: Add the `test` script**

In `package.json` scripts: `"test": "node --test src/"`.

- [ ] **Step 2: Write the failing tests**

In `src/helpers/invoice-items.test.ts`, using `node:test` and `node:assert/strict`:

```ts
// 1. unknown fields survive on untouched rows
test("appendLineItem leaves existing rows untouched", () => {
  const items = [{ notes: "a", quantity: 1, cost: 175, task_id: "T1", date: "2026-11-20", unit_code: "HUR" }];
  const out = appendLineItem(items, { notes: "b", quantity: 2, cost: 175 });
  assert.deepEqual(out[0], items[0]);
  assert.equal(out.length, 2);
});

// 2. default is end; after_line inserts after that 1-based position
// 3. after_line 0 or items.length + 1 throws RangeError
// 4. addLineGuard("1", true, 100, 450) returns null
// 5. addLineGuard("2", true, 100, 450) returns a message naming "Draft"
// 6. addLineGuard("1", undefined, 100, 450) returns a message containing "100" and "450"
// 7. the new row omits keys that were not supplied (no undefined values in the PUT body)
// 8. appendPrivateNote("old", "new") is "old\nnew"; appendPrivateNote(undefined, "new") is "new"
```

- [ ] **Step 3: Run the tests and see them fail**

Run: `pnpm test`
Expected: FAIL, `appendLineItem` is not exported.

- [ ] **Step 4: Implement the helper**

In `src/helpers/invoice-items.ts`. `appendLineItem` returns a new array of the original row objects unmodified plus the built row. `addLineGuard` checks `String(statusId) === "1"` and `confirmed === true`, and builds its message from the two amounts passed in.

- [ ] **Step 5: Run the tests and see them pass**

Run: `pnpm test`
Expected: PASS, 8 tests.

- [ ] **Step 6: Commit**

```bash
git add src/helpers/invoice-items.ts src/helpers/invoice-items.test.ts package.json
git commit -m "feat(invoices): add line-append helper and add-line guards"
```

---

## Task 2: The tool

**Files:**
- Create: `src/tools/invoices/add-invoice-line.tool.ts`
- Modify: `src/tools/invoices/index.ts`
- Modify: `specs/invoices.md`
- Modify: `specs/invoice-listing.md` if it exists (it does not; only `specs/invoices.md` is in scope)

**Interfaces:**
- Consumes: `appendLineItem`, `addLineGuard`, `NewLineItem` from Task 1; `reconcile` from `src/helpers/invoice-items.ts`; `apiGet`, `apiPut` from `src/client/api-client.ts`.
- Produces: tool `add-invoice-line`, registered in `InvoiceTools`. Args: `invoice_id`, `notes`, `quantity`, `cost`, `date?`, `unit_code?`, `task_id?`, `product_key?`, `after_line?` (integer), `append_private_notes?`, `confirm_amount_change?` (boolean).

- [ ] **Step 1: Write the tool**

Model it on `update-invoice-item.tool.ts`: GET `/invoices/{invoice_id}`, read `invoice.line_items` and `private_notes` as raw values, call `addLineGuard(invoice.status_id, args.confirm_amount_change, invoice.amount, invoice.amount + quantity * cost)`, refuse on a non-null reason, then `appendLineItem` and `apiPut(\`/invoices/${invoice_id}\`, { line_items, private_notes })`. When `append_private_notes` is present, send `existing + "\\n" + new text`, or the text alone when there is no existing note. Report the row position, `reconcile(items, newAmount)`, and the invoice number. Register the tool in `src/tools/invoices/index.ts`. Build the new row from only the supplied keys, and route the notes through `appendPrivateNote`.

- [ ] **Step 2: Build**

Run: `pnpm build`
Expected: no TypeScript errors.

- [ ] **Step 3: Confirm the tool is registered**

Run: `node --input-type=module -e "import('./dist/tools/invoices/index.js').then(m => console.log(m.InvoiceTools.map(t => t.name)))"`
Expected: the printed list contains `add-invoice-line`, 10 tools.

- [ ] **Step 4: Integration check against the live instance, only with the operator's go-ahead**

Build and run the server locally against the live API. Ask the operator which draft invoice may receive a test line, or ask permission to create a scratch draft and soft-delete it afterwards. Add one line with `unit_code: "HUR"`, `quantity: 0.25`, `cost: 175`, a `date`, and `task_id` set to a real task. Then:

Run: `pnpm --silent build && node dist/index.js` with the local MCP client, call `list-invoice-items` on that invoice.
Expected: the new line appears with its date, unit and task link, and every pre-existing line still prints its own date, `task <id>` and unit.

- [ ] **Step 5: Update the spec page and add the changeset**

Add an `add-invoice-line` section to `specs/invoices.md` in that file's existing table style, including the Draft-only rule. No changeset: this repo releases through release-please (`.github/workflows/release.yml`), which derives the minor bump from the `feat(invoices):` Conventional Commit.

- [ ] **Step 6: Commit**

```bash
git add src/tools/invoices specs/invoices.md
git commit -m "feat(invoices): add add-invoice-line for safe line appends"
```

---

## Task 3: Rollout

Not committable until the merged release PR publishes `:v0.6.0`; read the version from the tag rather than assuming it.

**Files:**
- Modify: `~/workspace/sourceup/kubernetes/manifests/apps/invoiceninja/base/deployment-mcp.yml`

- [ ] **Step 1: Bump the image pin**

Change `image: ghcr.io/sourceupcode/invoice-ninja-mcp:v0.5.1` to the new tag, and rewrite the version-pin comment's paragraph that describes what the pinned release adds.

- [ ] **Step 2: Add the tool to the write allowlist**

Change `INVOICE_NINJA_ALLOWED_TOOLS` to `register-time-entries,update-invoice-item,create-task,update-task,delete-task,add-invoice-line`. `update-invoice` stays out; the comment beside it already explains why.

- [ ] **Step 3: Verify the pinned image exists before committing**

Run: `docker manifest inspect ghcr.io/sourceupcode/invoice-ninja-mcp:v0.6.0` (or `podman`)
Expected: manifest resolves. If it does not, stop; the release has not published yet.

- [ ] **Step 4: Commit and let ArgoCD sync**

```bash
git add manifests/apps/invoiceninja/base/deployment-mcp.yml
git commit -m "invoiceninja: bump MCP to v0.6.0 and allow add-invoice-line"
```

- [ ] **Step 5: Confirm the running pod reports the new tool**

After sync, call `tools/list` against the deployed MCP endpoint.
Expected: `add-invoice-line` present.
