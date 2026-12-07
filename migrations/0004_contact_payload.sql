-- The owner's inbox and QA's storage check read shipsite_contact_messages in
-- the platform shape: id "msg_" + 16 hex, path, payload JSON holding the
-- visitor's name, email and message, created_at. The live table is the 0001
-- shape (id, email, message, created_at) and only lacks path and payload.
-- ADD COLUMN keeps every message already stored; the Worker fills all columns
-- from the next message on and keeps email/message filled for older readers.
ALTER TABLE shipsite_contact_messages ADD COLUMN path TEXT;
ALTER TABLE shipsite_contact_messages ADD COLUMN payload TEXT;
