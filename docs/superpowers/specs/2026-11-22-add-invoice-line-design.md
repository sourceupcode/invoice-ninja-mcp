# add_invoice_line

New tool in `invoice-ninja-mcp`. Branch from `origin/master` (local checkout is behind v0.5.1).

## Why

`update_invoice.line_items` replaces the whole array, and its schema keeps only `product_key`,
`notes`, `cost`, `quantity`, tax and discount. Anything sent through it loses the `task_id`, `date`
and `unit_code` the stored lines carry. On invoice 0002 that is 59 lines stripped in order to add
one. `update_invoice_item` edits a line but cannot add one.

## Tool

`add_invoice_line`: `invoice_id`, `notes`, `quantity`, `cost`, optional `date`, `unit_code`,
`task_id`, `product_key`, optional `after_line`, optional `append_private_notes`,
`confirm_amount_change`.

GET the invoice, append one row to the raw `line_items` array, PUT the whole array back. Existing
rows pass through untouched, so their fields survive. This is exactly what
`update-invoice-item.tool.ts` already does for a single line.

Refuses unless: the invoice `status_id` is 1 (Draft), `confirm_amount_change` is true, and the
invoice read cleanly. Reports the new position, the new total, and `reconcile()` output.

`append_private_notes` exists so the day's ledger note can be written without exposing
`update_invoice`, which can rewrite the whole invoice.

## Ship

Changeset, merge, release PR tags v0.6.0, `publish.yml` builds `:v0.6.0`. Then in
`kubernetes/manifests/apps/invoiceninja/base/deployment-mcp.yml`: bump the image pin and add
`add-invoice-line` to `INVOICE_NINJA_ALLOWED_TOOLS`, which currently denies every write not named
there. `update-invoice` stays out.
