// FDA publishes drug recalls in a different shape from device recalls. This gives them the device shape, so matching, lot
// checks and tickets work the same for a recalled lidocaine ampule as for a recalled catheter.
const date = d => String(d || '').replace(/^(\d{4})(\d\d)(\d\d)$/, '$1-$2-$3');

export const fromDrug = r => ({
  source: 'drug',
  product_res_number: r.recall_number, res_event_number: r.event_id,
  event_date_posted: date(r.report_date), event_date_initiated: date(r.recall_initiation_date),
  recall_status: r.status, recalling_firm: r.recalling_firm,
  product_description: r.product_description, reason_for_recall: r.reason_for_recall, product_quantity: r.product_quantity,
  code_info: [r.code_info, r.more_code_info].filter(Boolean).join(' '),
});
