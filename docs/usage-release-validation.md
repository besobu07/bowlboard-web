# Release validation: privacy receipt and bounded usage ingestion

Analytics remains OFF in app config and database permissions. Database hardening deployed: separate hashed deletion receipt, private trigger with atomic 5000 accepted rows/day budget, fixed event types, daily uniqueness, no public reads, no public updates/deletes. Hosted rollback-only test verified restricted guest insert with temporary column grants, duplicate rejection, invalid event rejection, read/delete denial, daily cap, wrong/correct receipt deletion and 90-day retention boundary using the actual scheduled cleanup SQL. All test records and grants rolled back; scheduled execution not yet observed. The cap limits storage growth but public clients can still fabricate signals or exhaust quota; additional bot/traffic monitoring is needed before launch. No public grants enabled.

Client generates independent random UUIDs for browser and deletion receipt. Only a SHA-256 hash of the receipt goes to the database; users can view the private receipt(s) in More even after opt-out. Opt-out removes tracking ID, preserves deletion receipts locally, stops future requests, and may not retract in-flight requests. Receipt can be emailed to hello@bowlboard.app for manual deletion; verify receipt shape and hash server-side, do not require account identity. Do not log receipts or paste them in public GitHub issues. Admin operation:
```sql
-- Substitute only a validated UUID receipt from the request; run as authorized administrator.
delete from public.bowlboard_usage_daily
where deletion_hash=encode(extensions.digest('RECEIPT_UUID_HERE','sha256'),'hex');
```
Data collection remains disabled pending privacy publication, actual authenticated browser validation, consent browser tests and release approval. No real user accounts or data modified.
