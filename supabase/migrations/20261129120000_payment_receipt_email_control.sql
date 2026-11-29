-- KAYARD KE R13: payment receipt e-mail control. OWNER-RUN, REVIEW ONLY. Not applied by Claude. Idempotent.
-- E-mail for verified-settlement receipts (buyer, if verified address; dealer registered address). SMS/WhatsApp stay OFF: M-Pesa sends the customer SMS.
INSERT INTO communication_event_controls(event_type, channel, enabled)
SELECT e.event_type, c.channel, (c.channel = 'email')
FROM (VALUES ('payment.receipt_issued'), ('payment.success')) e(event_type)
CROSS JOIN (VALUES ('email'), ('sms'), ('whatsapp')) c(channel)
ON CONFLICT (event_type, channel) DO NOTHING;

UPDATE communication_event_controls SET enabled = true
 WHERE channel = 'email' AND event_type IN ('payment.receipt_issued','payment.success');
UPDATE communication_event_controls SET enabled = false
 WHERE channel IN ('sms','whatsapp') AND event_type = 'payment.receipt_issued';

NOTIFY pgrst, 'reload schema';
