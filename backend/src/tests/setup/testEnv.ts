// Must be imported before anything that reads config: forces the isolated *_test database.
process.env.NODE_ENV = 'test';
process.env.BCRYPT_ROUNDS = '4';
