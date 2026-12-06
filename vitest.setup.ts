process.env.JWT_SECRET = 'test-secret-key-at-least-32-characters-long!';
// Route tests send X-Forwarded-For as one proxy in front of the app would.
process.env.TRUSTED_PROXY_HOPS = '1';
