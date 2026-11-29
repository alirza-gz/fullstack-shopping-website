import { redactDatabaseUrl, redactUrlQuery } from './redact.util.js';

describe('redactUrlQuery', () => {
  it('masks values of sensitive query keys', () => {
    expect(redactUrlQuery('/api/v1/products?token=abc123&page=2')).toBe(
      '/api/v1/products?token=***&page=2',
    );
  });

  it('masks case-insensitive and underscore variants', () => {
    expect(redactUrlQuery('/api/v1/x?Access_Token=xyz&apiKey=1&passWord=p')).toBe(
      '/api/v1/x?Access_Token=***&apiKey=***&passWord=***',
    );
  });

  it('leaves non-sensitive parameters untouched', () => {
    expect(redactUrlQuery('/api/v1/products?page=3&sortBy=name&limit=20')).toBe(
      '/api/v1/products?page=3&sortBy=name&limit=20',
    );
  });

  it('returns the input unchanged when there is no query string', () => {
    expect(redactUrlQuery('/api/v1/health')).toBe('/api/v1/health');
  });
});

describe('redactDatabaseUrl', () => {
  it('masks the password in a PostgreSQL connection string', () => {
    expect(redactDatabaseUrl('postgresql://shopping:s3cret@localhost:5432/shopping_db')).toBe(
      'postgresql://shopping:***@localhost:5432/shopping_db',
    );
  });

  it('masks the password for postgres:// scheme too', () => {
    expect(redactDatabaseUrl('postgres://user:hunter2@db.internal:5432/app')).toBe(
      'postgres://user:***@db.internal:5432/app',
    );
  });

  it('leaves strings without credentials untouched', () => {
    expect(redactDatabaseUrl('connection refused')).toBe('connection refused');
  });
});
