-- KAYARD KE auction flow completion. OWNER-RUN, REVIEW ONLY. Not applied by Claude.
-- Depends on: 20261007180000 (auction_security_holds) and 20261104120000 (hold `custody` column, wallets). Idempotent: safe to re-run.
--  1. Dealer-direct refund desk: bidder requests, dealer records the refund (two atomic functions).
--  2. auction_platform_fees: the success fee a dealer owes KAYARD KE for a sold auction.
--  3. Switch on E-MAIL for the auction events the bidder/dealer must receive (they were fail-closed OFF).

-- 1. refund bookkeeping on the hold ------------------------------------------------------------------------------------------
ALTER TABLE auction_security_holds ADD COLUMN IF NOT EXISTS refund_requested_at TIMESTAMPTZ;
ALTER TABLE auction_security_holds ADD COLUMN IF NOT EXISTS refund_method TEXT CHECK (refund_method IS NULL OR refund_method IN ('mpesa','bank','cash','other'));
ALTER TABLE auction_security_holds ADD COLUMN IF NOT EXISTS refunded_by UUID REFERENCES users(id);
ALTER TABLE auction_security_holds ADD COLUMN IF NOT EXISTS refund_marked_at TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION kayad_auction_request_refund_atomic(p_hold_id UUID, p_user_id UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_hold auction_security_holds%ROWTYPE; v_dealer UUID;
BEGIN
  SELECT * INTO v_hold FROM auction_security_holds WHERE id = p_hold_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Security hold not found'; END IF;
  IF v_hold.bidder_id <> p_user_id THEN RAISE EXCEPTION 'Hold does not belong to this bidder'; END IF;
  IF COALESCE(v_hold.custody,'kayad') <> 'dealer' THEN RAISE EXCEPTION 'This commitment is held by KAYARD KE: refund it to your wallet instead'; END IF;
  SELECT dealer_id INTO v_dealer FROM cars WHERE id = v_hold.auction_id;
  IF v_hold.status = 'refunded' OR (v_hold.status = 'refund_pending' AND v_hold.refund_requested_at IS NOT NULL) THEN
    RETURN jsonb_build_object('hold_id', v_hold.id, 'auction_id', v_hold.auction_id, 'amount', v_hold.amount, 'status', v_hold.status,
      'requested_at', v_hold.refund_requested_at, 'dealer_id', v_dealer, 'idempotent', true);
  END IF;
  IF v_hold.status <> 'refund_pending' THEN RAISE EXCEPTION 'Hold is not awaiting refund'; END IF;
  UPDATE auction_security_holds SET refund_requested_at = now(), updated_at = now() WHERE id = v_hold.id RETURNING * INTO v_hold;
  RETURN jsonb_build_object('hold_id', v_hold.id, 'auction_id', v_hold.auction_id, 'amount', v_hold.amount, 'status', v_hold.status,
    'requested_at', v_hold.refund_requested_at, 'dealer_id', v_dealer, 'idempotent', false);
END; $$;

CREATE OR REPLACE FUNCTION kayad_dealer_mark_hold_refunded_atomic(p_hold_id UUID, p_dealer_id UUID, p_method TEXT, p_reference TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_hold auction_security_holds%ROWTYPE; v_dealer UUID;
BEGIN
  IF p_method NOT IN ('mpesa','bank','cash','other') THEN RAISE EXCEPTION 'Invalid refund method'; END IF;
  IF p_reference IS NULL OR length(btrim(p_reference)) < 4 THEN RAISE EXCEPTION 'A refund reference is required'; END IF;
  SELECT * INTO v_hold FROM auction_security_holds WHERE id = p_hold_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Security hold not found'; END IF;
  IF COALESCE(v_hold.custody,'kayad') <> 'dealer' THEN RAISE EXCEPTION 'This commitment is held by KAYARD KE, not the dealer'; END IF;
  SELECT dealer_id INTO v_dealer FROM cars WHERE id = v_hold.auction_id;
  IF v_dealer IS DISTINCT FROM p_dealer_id THEN RAISE EXCEPTION 'This commitment does not belong to your auction'; END IF;
  IF v_hold.status = 'refunded' THEN
    RETURN jsonb_build_object('hold_id', v_hold.id, 'auction_id', v_hold.auction_id, 'bidder_id', v_hold.bidder_id, 'amount', v_hold.amount, 'status', 'refunded', 'idempotent', true);
  END IF;
  IF v_hold.status <> 'refund_pending' THEN RAISE EXCEPTION 'Hold is not awaiting refund'; END IF;
  UPDATE auction_security_holds
     SET status = 'refunded', external_refund_reference = btrim(p_reference), refund_method = p_method,
         refunded_by = p_dealer_id, refund_marked_at = now(), updated_at = now()
   WHERE id = v_hold.id;
  RETURN jsonb_build_object('hold_id', v_hold.id, 'auction_id', v_hold.auction_id, 'bidder_id', v_hold.bidder_id, 'amount', v_hold.amount, 'status', 'refunded', 'idempotent', false);
END; $$;

REVOKE ALL ON FUNCTION kayad_auction_request_refund_atomic(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION kayad_auction_request_refund_atomic(UUID, UUID) TO service_role;
REVOKE ALL ON FUNCTION kayad_dealer_mark_hold_refunded_atomic(UUID, UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION kayad_dealer_mark_hold_refunded_atomic(UUID, UUID, TEXT, TEXT) TO service_role;

-- 2. success fee ledger ----------------------------------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS auction_platform_fees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  outcome_id UUID NOT NULL UNIQUE REFERENCES auction_outcomes(id) ON DELETE CASCADE,
  car_id UUID NOT NULL REFERENCES cars(id) ON DELETE CASCADE,
  dealer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  winning_amount NUMERIC NOT NULL CHECK (winning_amount > 0),
  rate_percent NUMERIC NOT NULL CHECK (rate_percent >= 0),
  fee_amount NUMERIC NOT NULL CHECK (fee_amount >= 0),
  status TEXT NOT NULL DEFAULT 'accrued' CHECK (status IN ('accrued','paid','waived','void')),
  note TEXT,
  settled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_auction_fees_dealer ON auction_platform_fees(dealer_id, status);
CREATE INDEX IF NOT EXISTS idx_auction_fees_car ON auction_platform_fees(car_id);
ALTER TABLE auction_platform_fees ENABLE ROW LEVEL SECURITY; -- service role only; dealers read through the API

-- 3. e-mail for the auction events (were fail-closed OFF). Admins can switch any of them off again in Communications. -------------
INSERT INTO communication_event_controls(event_type, channel, enabled)
SELECT e.event_type, c.channel, (c.channel = 'email' AND e.event_type <> 'auction.bid_received') -- per-bid notices are in-app only (no e-mail flood)
FROM (VALUES ('auction.commitment_confirmed'), ('auction.bid_received'), ('auction.fee_accrued'), ('auction.sold'), ('auction.refund_requested'), ('auction.refund_sent')) e(event_type)
CROSS JOIN (VALUES ('email'), ('sms'), ('whatsapp')) c(channel)
ON CONFLICT (event_type, channel) DO NOTHING;

UPDATE communication_event_controls SET enabled = true
 WHERE channel = 'email'
   AND event_type IN ('auction.commitment_confirmed','auction.bid_confirmed','auction.outbid','auction.won','auction.lost','auction.sold','auction.fee_accrued','auction.refund_requested','auction.refund_sent','auction.started','auction.ending_soon');
-- SMS stays as configured by the owner (Africa's Talking is not set up yet).

NOTIFY pgrst, 'reload schema';
