-- Stage 83a: NPC and companion bots move from the old default temperature 0.85
-- to 0.6, the calmer sampling measured for Qwen4-35B-A3B on Basalt (fewer English
-- words, right grammatical gender). A temperature the GM set by hand stays.
UPDATE "BotProfile"
SET "data" = json_set("data", '$.generation.temperature', 0.6)
WHERE json_valid("data")
  AND IFNULL(json_extract("data", '$.type'), 'npc') IN ('npc', 'companion')
  AND json_extract("data", '$.generation.temperature') = 0.85;
