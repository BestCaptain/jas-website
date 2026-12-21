// Port of the kit's starter/tests/schema.py to Node's built-in SQLite, so the
// suite needs no Python. Checks uniqueness and transaction rollback in 0001.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const schema = readFileSync(new URL('../migrations/0001_orders.sql', import.meta.url), 'utf8');

test('SQLite schema, uniqueness and transaction rollback', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys=ON');
  db.exec(schema);
  const insert = db.prepare(`INSERT INTO order_requests(id,reference,idempotency_key,request_fingerprint,product_id,product_name,sku,catalog_revision,color_id,color_name,color_hex,garment_size,item_minor,currency,full_name,email,phone,country_code,address_line_1)
    VALUES(?,?,?,'example','001','Sample','TEST','fixture','chalk','Chalk','#F4F1EA','M',100,'USD','Test','example@example.invalid','+12025550145','US','Example')`);
  const transaction = (work) => {
    db.exec('BEGIN');
    try {
      work();
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  };

  transaction(() => {
    insert.run('one', 'REFone', 'key-one');
    db.exec("INSERT INTO notification_jobs(request_id) VALUES ('one')");
  });

  for (const duplicate of [true, false]) {
    assert.throws(
      () =>
        transaction(() => {
          insert.run('two', 'REFtwo', duplicate ? 'key-one' : 'key-two');
          if (!duplicate) db.exec("INSERT INTO notification_jobs(request_id) VALUES ('missing')");
        }),
      /constraint/i,
      'Expected duplicate or foreign-key violation',
    );
  }

  assert.equal(db.prepare('SELECT count(*) AS n FROM order_requests').get().n, 1);
  assert.equal(db.prepare('SELECT count(*) AS n FROM notification_jobs').get().n, 1);
  db.close();
});
