-- The heart is gone from the site: only the pin is kept. Every heart anyone gave goes with it.
DELETE FROM item_marks WHERE kind = 'love';
