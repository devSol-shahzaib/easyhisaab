-- Runs once, when the Postgres volume is first created. The e2e tests use this database so they never touch dev data.
CREATE DATABASE easyhisaab_test OWNER easyhisaab;
