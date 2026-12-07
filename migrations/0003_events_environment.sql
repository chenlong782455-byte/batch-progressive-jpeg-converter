-- Studio reads shipsite_events.environment to split production visits from
-- preview. The live table already matches 0002 and is only missing this column.
-- ADD COLUMN with a constant default keeps every existing row. It does not copy
-- them into a new table and does not drop them.
ALTER TABLE shipsite_events ADD COLUMN environment TEXT NOT NULL DEFAULT 'preview';
