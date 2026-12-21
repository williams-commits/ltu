INSERT INTO "FaucetConfig" ("asset", "dripBase", "cooldownSec", "updatedAt")
VALUES
  ('LINK', '0', 86400, NOW()),
  ('UNI', '0', 86400, NOW()),
  ('PUMP', '0', 86400, NOW()),
  ('WLFI', '0', 86400, NOW()),
  ('PAXG', '0', 86400, NOW()),
  ('XAUT', '0', 86400, NOW()),
  ('ONDO', '0', 86400, NOW()),
  ('AAVE', '0', 86400, NOW()),
  ('MKR', '0', 86400, NOW()),
  ('COMP', '0', 86400, NOW()),
  ('CRV', '0', 86400, NOW()),
  ('ONEINCH', '0', 86400, NOW()),
  ('PEPE', '0', 86400, NOW())
ON CONFLICT ("asset") DO NOTHING;
