-- Optional, manual upgrade for site operators. Do not auto-run this file.
-- Review SHOW COLUMNS FROM merchandise_items before applying to a backed-up
-- copy of the intended database. If organization_id already exists, verify
-- type and index instead of executing the ALTER. DDL commits implicitly.
ALTER TABLE merchandise_items
  ADD COLUMN organization_id INT NULL,
  ADD INDEX idx_merchandise_organization (organization_id, isActive);
-- Unassigned legacy inventory stays hidden. Never infer ownership from an
-- enrollment or from the currently logged-in account. Reconcile IDs with each
-- school and its stock records, assign only explicitly verified IDs in a
-- separate reviewed update, and split any shared items before assignment.
-- Confirm each school's inventory using two distinct authenticated schools,
-- including negative read/write tests. Existing fulfillments remain tied to
-- their student. Global mail/SMS stock alerts must not process school items.
