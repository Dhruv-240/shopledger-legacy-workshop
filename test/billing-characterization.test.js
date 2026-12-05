// Characterization tests: pin the current billing and invoice calculations.
// The cases that previously diverged must now match the billing calculation.
var test = require('node:test');
var assert = require('node:assert/strict');

var pricing = require('../lib/pricing');
var invoice = require('../lib/invoice');
var reports = require('../lib/reports');

test('billing and invoice agree for a no-coupon item with an explicit GST rate', function () {
  var items = [
    { id: 1, name: 'Tax-rated item', sku: 'TAX-1', hsn: '9999', gstRate: 12, price: 100, qty: 1 }
  ];
  var billed = pricing.computeTotals(items, '');
  var invoiced = invoice.computeInvoiceFigures({ items: items, coupon: '' });

  assert.equal(billed.subtotal, 100);
  assert.equal(billed.tax, 12);
  assert.equal(billed.cgst, 6);
  assert.equal(billed.sgst, 6);
  assert.equal(billed.total, 112);
  assert.equal(invoiced.tax, 12);
  assert.equal(invoiced.cgst, 6);
  assert.equal(invoiced.sgst, 6);
  assert.equal(invoiced.total, billed.total);
});

test('invoice matches billed HSN tax and post-discount total', function () {
  var items = [{ id: 1, name: 'Rice', sku: 'RICE', hsn: '1006', price: 640, qty: 1 }];
  var billed = pricing.computeTotals(items, 'SAVE10');
  var invoiced = invoice.computeInvoiceFigures({ items: items, coupon: 'SAVE10' });

  assert.equal(invoiced.tax, billed.tax);
  assert.equal(invoiced.discount, billed.discount);
  assert.equal(invoiced.total, billed.total);
  assert.equal(invoiced.rows[0].gstPercent, 5);
  assert.equal(invoiced.rows[0].lineTax, 28.8);
});

test('invoice matches item HSN GST slabs and coupon applied to the subtotal', function () {
  var items = [
    { id: 1, name: 'Rice', sku: 'RICE', hsn: '1006', price: 100, qty: 1 },
    { id: 2, name: 'Tea', sku: 'TEA', hsn: '0902', price: 100, qty: 1 }
  ];
  var billed = pricing.computeTotals(items, 'WELCOME');
  var invoiced = invoice.computeInvoiceFigures({ items: items, coupon: 'WELCOME' });

  assert.deepEqual({
    subtotal: billed.subtotal,
    discount: billed.discount,
    tax: billed.tax,
    cgst: billed.cgst,
    sgst: billed.sgst,
    total: billed.total
  }, { subtotal: 200, discount: 10, tax: 21.85, cgst: 10.93, sgst: 10.92, total: 211.85 });
  assert.deepEqual({
    subtotal: invoiced.subtotal,
    discount: invoiced.discount,
    tax: invoiced.tax,
    cgst: invoiced.cgst,
    sgst: invoiced.sgst,
    total: invoiced.total
  }, {
    subtotal: billed.subtotal,
    discount: billed.discount,
    tax: billed.tax,
    cgst: billed.cgst,
    sgst: billed.sgst,
    total: billed.total
  });
  assert.deepEqual(invoiced.rows.map(function (row) { return row.lineTax; }), [4.75, 17.1]);
});

test('invoice coupon calculation honors configured max discount', function () {
  var items = [{ id: 1, name: 'Goods', hsn: '0902', price: 2000, qty: 1 }];
  var billed = pricing.computeTotals(items, 'SAVE10');
  var invoiced = invoice.computeInvoiceFigures({ items: items, coupon: 'SAVE10' });

  assert.equal(billed.discount, 150);
  assert.equal(billed.tax, 333);
  assert.equal(billed.total, 2183);
  assert.equal(invoiced.discount, billed.discount);
  assert.equal(invoiced.tax, billed.tax);
  assert.equal(invoiced.total, billed.total);
});

test('invoice follows active coupon validation for unknown and inactive codes', function () {
  var items = [{ id: 1, name: 'Goods', hsn: '0902', price: 100, qty: 1 }];
  var unknown = invoice.computeInvoiceFigures({ items: items, coupon: 'UNLISTED25' });
  var expired = invoice.computeInvoiceFigures({ items: items, coupon: 'DIWALI20' });

  assert.equal(unknown.discount, 0);
  assert.equal(unknown.total, 118);
  assert.equal(expired.discount, 0);
  assert.equal(expired.total, 118);
});

test('reconciliation reports matching totals when invoice uses the billing calculation', function () {
  var db = {
    orders: [{
      id: 77,
      date: '05/12/2026',
      customer: 'In-memory customer',
      coupon: 'WELCOME',
      items: [{ id: 1, name: 'Rice', hsn: '1006', price: 100, qty: 1 }],
      subtotal: 100,
      discount: 5,
      tax: 4.75,
      total: 99.75
    }]
  };
  var result = reports.getGstReconciliation(db);

  assert.equal(result.totalChecked, 1);
  assert.equal(result.mismatchCount, 0);
  assert.equal(result.totalDelta, 0);
  assert.deepEqual(result.rows[0], {
    orderId: 77,
    date: '05/12/2026',
    customer: 'In-memory customer',
    coupon: 'WELCOME',
    ledgerSubtotal: 100,
    ledgerDiscount: 5,
    ledgerTax: 4.75,
    ledgerTotal: 99.75,
    invoiceDiscount: 5,
    invoiceTax: 4.75,
    invoiceTotal: 99.75,
    delta: 0,
    matched: true
  });
});

