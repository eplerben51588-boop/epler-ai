-- Store OAuth verifier and provider tokens as AES-256-GCM ciphertext only.
ALTER TABLE connected_accounts ADD COLUMN token_ciphertext TEXT;
ALTER TABLE connected_accounts ADD COLUMN token_expires_at TEXT;
ALTER TABLE oauth_connection_states ADD COLUMN pkce_verifier_ciphertext TEXT;
