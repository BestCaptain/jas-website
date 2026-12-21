from pathlib import Path
import sqlite3
db=sqlite3.connect(':memory:')
db.execute('PRAGMA foreign_keys=ON')
db.executescript((Path(__file__).resolve().parents[1]/'migrations/0001_orders.sql').read_text())
def insert(id,key):
    db.execute("""INSERT INTO order_requests(id,reference,idempotency_key,request_fingerprint,product_id,product_name,sku,catalog_revision,color_id,color_name,color_hex,garment_size,item_minor,currency,full_name,email,phone,country_code,address_line_1)
    VALUES(?,?,?,'example','001','Sample','TEST','fixture','chalk','Chalk','#F4F1EA','M',100,'USD','Test','example@example.invalid','+12025550145','US','Example')""",(id,'REF'+id,key))
with db:
    insert('one','key-one')
    db.execute("INSERT INTO notification_jobs(request_id) VALUES ('one')")
for duplicate in (True,False):
    try:
        with db:
            insert('two','key-one' if duplicate else 'key-two')
            if not duplicate: db.execute("INSERT INTO notification_jobs(request_id) VALUES ('missing')")
    except sqlite3.IntegrityError: pass
    else: raise AssertionError('Expected duplicate or foreign-key violation')
assert db.execute('SELECT count(*) FROM order_requests').fetchone()==(1,)
assert db.execute('SELECT count(*) FROM notification_jobs').fetchone()==(1,)
print('SQLite schema, uniqueness and transaction rollback passed')
