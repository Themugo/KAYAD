-- KAYARD KE R13: dealer balance payment methods (Paybill, Till, Bank, Cash). OWNER-RUN, REVIEW ONLY. Not applied by Claude. Idempotent.
-- These are the dealer's OWN receiving methods for the auction/vehicle balance a buyer pays the dealer directly. They are NOT KAYARD M-Pesa (STK) and never touch KAYARD wallets.
CREATE TABLE IF NOT EXISTS dealer_balance_payment_methods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dealer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  method_type TEXT NOT NULL CHECK (method_type IN ('paybill','till','bank','cash')),
  enabled BOOLEAN NOT NULL DEFAULT false,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  instructions TEXT,
  updated_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (dealer_id, method_type)
);
CREATE INDEX IF NOT EXISTS idx_dealer_balance_methods_dealer ON dealer_balance_payment_methods(dealer_id);
ALTER TABLE dealer_balance_payment_methods ENABLE ROW LEVEL SECURITY; -- service role only; every read/write goes through the API, which enforces tenant + permission
NOTIFY pgrst, 'reload schema';
